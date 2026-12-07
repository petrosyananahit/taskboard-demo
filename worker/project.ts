import { Hono } from "hono";
import { addDays } from "../shared/dates";
import { asDay, asObject, asOneOf, asText, parseChat, parseFilters, parseNewTask, parsePatch, parseTime } from "../shared/parse";
import { canEdit, RuleError } from "../shared/rules";
import { LABEL_COLORS, LIMITS, type Change, type Role, type TaskDetail } from "../shared/types";
import { DAILY, fail, insertRows, readBody, signedIn, takeFromLimit, type App, type Ctx } from "./app";
import { answerText, MODEL, readAnswer, systemPrompt } from "./assistant";
import { loadProject, loadTask, notifications, saveEdits, tell, type Edit } from "./store";

const editorsOnly = (c: Ctx) => {
  if (!canEdit(c.get("access").role)) throw fail(403, "Clients can view and comment. Ask a team member to change this.");
};
const projectId = (c: Ctx) => c.get("access").project.id;
/** The fresh task after a small change, also sent to everyone else. */
const freshTask = async (c: Ctx, id: string) => {
  const task = await loadTask(c, id);
  tell(c, { type: "tasks", tasks: [task] });
  return task;
};

async function addNamed(c: Ctx, table: "labels" | "sprints" | "saved_views", row: Record<string, unknown>, max: number) {
  const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id = ?`).bind(projectId(c)).first<{ n: number }>();
  if ((count?.n ?? 0) >= max) throw fail(409, `You can have up to ${max} of these in a project.`);
  const id = crypto.randomUUID();
  await insertRows(c.env.DB, table, [{ id, project_id: projectId(c), ...row }]).run();
  return id;
}

export const project = new Hono<App>()
  .use("/:project/*", async (c, next) => {
    const user = signedIn(c);
    const row = await c.env.DB.prepare(
      "SELECT p.id, p.key, p.name, p.goal, p.team_id, m.role FROM projects p JOIN members m ON m.team_id = p.team_id AND m.user_id = ? WHERE p.id = ?",
    )
      .bind(user.id, c.req.param("project"))
      .first<{ id: string; key: string; name: string; goal: string; team_id: string; role: Role }>();
    // The same answer for "does not exist" and "not yours", so ids cannot be tested.
    if (!row) throw fail(404, "This project does not exist, or you are not in its team.");
    c.set("access", { user, role: row.role, teamId: row.team_id, project: { id: row.id, key: row.key, name: row.name, goal: row.goal } });
    await next();
  })

  .get("/:project/data", async (c) => c.json(await loadProject(c)))
  .get("/:project/live", (c) => {
    if (c.req.header("upgrade") !== "websocket") throw fail(400, "Open this address as a WebSocket.");
    // Browsers send cookies with WebSockets from any site, so the origin has to be checked here.
    if (c.req.header("origin") !== new URL(c.req.url).origin) throw fail(403, "Not allowed.");
    const request = new Request(c.req.raw);
    request.headers.set("x-user", c.get("access").user.id);
    return c.env.ROOMS.getByName(projectId(c)).fetch(request);
  })
  .patch("/:project/settings", async (c) => {
    if (c.get("access").role !== "owner") throw fail(403, "Only the owner of the team can do this.");
    const input = asObject(await readBody(c));
    await c.env.DB.prepare("UPDATE projects SET name = ?, goal = ? WHERE id = ?").bind(asText(input.name, "project name", LIMITS.name), asText(input.goal, "goal", 200, false), projectId(c)).run();
    tell(c, { type: "reload" });
    return c.body(null, 204);
  })

  // Tasks
  .post("/:project/tasks", async (c) => {
    editorsOnly(c);
    const [task] = await saveEdits(c, [{ kind: "create", input: parseNewTask(await readBody(c)) }]);
    return c.json(task, 201);
  })
  .patch("/:project/tasks/:task", async (c) => {
    editorsOnly(c);
    const [task] = await saveEdits(c, [{ kind: "update", taskId: c.req.param("task"), patch: parsePatch(await readBody(c)) }]);
    return c.json(task);
  })
  .put("/:project/tasks/:task/dates", async (c) => {
    editorsOnly(c);
    const input = asObject(await readBody(c));
    const startDate = asDay(input.startDate, "start date");
    const dueDate = asDay(input.dueDate, "due date");
    if (startDate > dueDate) throw new RuleError("The start date is after the due date.");
    return c.json(await saveEdits(c, [{ kind: "move", taskId: c.req.param("task"), startDate, dueDate }]));
  })
  .delete("/:project/tasks/:task", async (c) => {
    editorsOnly(c);
    const id = c.req.param("task");
    const waiting = await c.env.DB.prepare("SELECT 1 FROM blockers WHERE blocked_by = ?").bind(id).first();
    const result = await c.env.DB.prepare("DELETE FROM tasks WHERE id = ? AND project_id = ?").bind(id, projectId(c)).run();
    if (!result.meta.changes) throw new RuleError("This task does not exist any more.");
    tell(c, { type: "removed", id });
    // The tasks that waited for it changed too.
    if (waiting) tell(c, { type: "reload" });
    return c.body(null, 204);
  })
  .get("/:project/tasks/:task/detail", async (c) => {
    const { id } = await loadTask(c, c.req.param("task"));
    const db = c.env.DB;
    const [comments, time, history] = await db.batch([
      db.prepare("SELECT id, user_id AS userId, text, created_at AS at FROM comments WHERE task_id = ? ORDER BY created_at").bind(id),
      db.prepare("SELECT id, user_id AS userId, minutes, day, note FROM time_entries WHERE task_id = ? ORDER BY day DESC").bind(id),
      db.prepare("SELECT id, user_id AS userId, by_ai, detail, created_at AS at FROM history WHERE task_id = ? ORDER BY created_at DESC LIMIT 60").bind(id),
    ]);
    return c.json<TaskDetail>({
      comments: comments!.results as TaskDetail["comments"],
      time: time!.results as TaskDetail["time"],
      history: (history!.results as { id: string; userId: string | null; by_ai: number; detail: string; at: number }[]).map((h) => ({
        id: h.id, userId: h.userId, byAi: h.by_ai === 1, change: JSON.parse(h.detail) as Change, at: h.at,
      })),
    });
  })

  // Subtasks
  .post("/:project/tasks/:task/subtasks", async (c) => {
    editorsOnly(c);
    const task = await loadTask(c, c.req.param("task"));
    if (task.subtasks.length >= LIMITS.subtasks) throw fail(409, `A task can have up to ${LIMITS.subtasks} subtasks.`);
    const title = asText(asObject(await readBody(c)).title, "subtask", LIMITS.title);
    await c.env.DB.prepare("INSERT INTO subtasks (id, task_id, title, position) SELECT ?1, ?2, ?3, COALESCE(MAX(position), 0) + 1 FROM subtasks WHERE task_id = ?2").bind(crypto.randomUUID(), task.id, title).run();
    return c.json(await freshTask(c, task.id), 201);
  })
  .patch("/:project/tasks/:task/subtasks/:subtask", async (c) => {
    editorsOnly(c);
    const task = await loadTask(c, c.req.param("task"));
    const done = asObject(await readBody(c)).done === true ? 1 : 0;
    await c.env.DB.prepare("UPDATE subtasks SET done = ? WHERE id = ? AND task_id = ?").bind(done, c.req.param("subtask"), task.id).run();
    return c.json(await freshTask(c, task.id));
  })
  .delete("/:project/tasks/:task/subtasks/:subtask", async (c) => {
    editorsOnly(c);
    const task = await loadTask(c, c.req.param("task"));
    await c.env.DB.prepare("DELETE FROM subtasks WHERE id = ? AND task_id = ?").bind(c.req.param("subtask"), task.id).run();
    return c.json(await freshTask(c, task.id));
  })

  // Comments: clients can write them too.
  .post("/:project/tasks/:task/comments", async (c) => {
    const { user, teamId } = c.get("access");
    const task = await loadTask(c, c.req.param("task"));
    const text = asText(asObject(await readBody(c)).text, "comment", LIMITS.comment);
    if (task.comments >= 500) throw fail(409, "This task has too many comments.");
    const db = c.env.DB;
    const { results: people } = await db.prepare("SELECT u.id, u.name FROM members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? AND u.id <> ?").bind(teamId, user.id).all<{ id: string; name: string }>();
    const lower = text.toLowerCase();
    const mentioned = people.filter((p) => lower.includes(`@${p.name.toLowerCase()}`)).map((p) => p.id);
    const list = mentioned.map((userId) => ({ userId, taskId: task.id, kind: "mentioned" }));
    if (task.assigneeId && task.assigneeId !== user.id && !mentioned.includes(task.assigneeId)) list.push({ userId: task.assigneeId, taskId: task.id, kind: "commented" });
    await db.batch([
      insertRows(db, "comments", [{ id: crypto.randomUUID(), task_id: task.id, user_id: user.id, text, created_at: Date.now() }]),
      ...(list.length ? [notifications(db, list, user.id)] : []),
    ]);
    if (list.length) tell(c, { type: "notifications" }, list.map((n) => n.userId));
    return c.json(await freshTask(c, task.id), 201);
  })
  .delete("/:project/tasks/:task/comments/:comment", async (c) => {
    const task = await loadTask(c, c.req.param("task"));
    const result = await c.env.DB.prepare("DELETE FROM comments WHERE id = ? AND task_id = ? AND user_id = ?").bind(c.req.param("comment"), task.id, c.get("access").user.id).run();
    if (!result.meta.changes) throw fail(403, "You can only delete your own comments.");
    return c.json(await freshTask(c, task.id));
  })

  // Time
  .post("/:project/tasks/:task/time", async (c) => {
    editorsOnly(c);
    const task = await loadTask(c, c.req.param("task"));
    const entry = parseTime(await readBody(c));
    if (entry.day > addDays(c.get("today"), 1)) throw new RuleError("You cannot log time for a future day.");
    await insertRows(c.env.DB, "time_entries", [{ id: crypto.randomUUID(), task_id: task.id, user_id: c.get("access").user.id, ...entry }]).run();
    return c.json(await freshTask(c, task.id), 201);
  })
  .delete("/:project/tasks/:task/time/:entry", async (c) => {
    editorsOnly(c);
    const task = await loadTask(c, c.req.param("task"));
    const result = await c.env.DB.prepare("DELETE FROM time_entries WHERE id = ? AND task_id = ? AND user_id = ?").bind(c.req.param("entry"), task.id, c.get("access").user.id).run();
    if (!result.meta.changes) throw fail(403, "You can only delete your own time.");
    return c.json(await freshTask(c, task.id));
  })

  // Labels, sprints and saved views
  .post("/:project/labels", async (c) => {
    editorsOnly(c);
    const input = asObject(await readBody(c));
    const id = await addNamed(c, "labels", { name: asText(input.name, "label name", 30), color: asOneOf(LABEL_COLORS, input.color, "colour") }, LIMITS.labels);
    tell(c, { type: "reload" });
    return c.json({ id }, 201);
  })
  .post("/:project/sprints", async (c) => {
    editorsOnly(c);
    const input = asObject(await readBody(c));
    const startDate = asDay(input.startDate, "start date");
    const id = await addNamed(c, "sprints", { name: asText(input.name, "sprint name", LIMITS.name), start_date: startDate, end_date: addDays(startDate, 13) }, 50);
    tell(c, { type: "reload" });
    return c.json({ id }, 201);
  })
  .delete("/:project/:kind{labels|sprints}/:id", async (c) => {
    editorsOnly(c);
    await c.env.DB.prepare(`DELETE FROM ${c.req.param("kind") === "labels" ? "labels" : "sprints"} WHERE id = ? AND project_id = ?`).bind(c.req.param("id"), projectId(c)).run();
    tell(c, { type: "reload" });
    return c.body(null, 204);
  })
  .post("/:project/views", async (c) => {
    const input = asObject(await readBody(c));
    const id = await addNamed(c, "saved_views", { user_id: c.get("access").user.id, name: asText(input.name, "view name", 40), filters: JSON.stringify(parseFilters(input.filters)) }, 200);
    return c.json({ id }, 201);
  })
  .delete("/:project/views/:id", async (c) => {
    await c.env.DB.prepare("DELETE FROM saved_views WHERE id = ? AND user_id = ?").bind(c.req.param("id"), c.get("access").user.id).run();
    return c.body(null, 204);
  })

  // Assistant
  .post("/:project/ai", async (c) => {
    const { DB, AI } = c.env;
    const { user, role } = c.get("access");
    const today = c.get("today");
    const messages = parseChat(await readBody(c));
    if (!(await takeFromLimit(DB, today, `ai:${c.get("visitor")}`, DAILY.questionsPerVisitor))) throw fail(429, `You can ask ${DAILY.questionsPerVisitor} questions a day. Come back tomorrow.`);
    if (!(await takeFromLimit(DB, today, "ai", DAILY.questions))) throw fail(429, "The assistant has reached its limit for today. Everything else still works.");
    const data = await loadProject(c);
    try {
      const result = await AI.run(MODEL, {
        messages: [{ role: "system", content: systemPrompt(data, canEdit(role), user.name) }, ...messages],
        max_tokens: 1800,
        temperature: 0.3,
        response_format: { type: "json_object" },
        chat_template_kwargs: { enable_thinking: false },
      } as never);
      return c.json(readAnswer(answerText(result), data, canEdit(role)));
    } catch (error) {
      console.error("assistant", error);
      throw fail(503, "The assistant is not available right now. Everything else still works.");
    }
  })
  /** The suggestions come back from the browser, so they are checked again like any other change. */
  .post("/:project/ai/apply", async (c) => {
    editorsOnly(c);
    const { proposals } = asObject(await readBody(c));
    if (!Array.isArray(proposals) || !proposals.length || proposals.length > LIMITS.aiActions) throw new RuleError("Choose at least one change.");
    const edits = proposals.map((p): Edit => {
      const item = asObject(p);
      return item.kind === "create" ? { kind: "create", input: parseNewTask(item.input) } : { kind: "update", taskId: asText(item.taskId, "task", 40), patch: parsePatch(item.patch) };
    });
    return c.json(await saveEdits(c, edits, true));
  });
