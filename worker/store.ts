import { byPosition, changeTask, describeChanges, reschedule, RuleError, type ProjectState } from "../shared/rules";
import { LIMITS, type Change, type LiveMessage, type NewTask, type ProjectData, type SavedView, type Task, type TaskPatch } from "../shared/types";
import { insertRows, type Ctx } from "./app";

const TASKS = `
  SELECT t.*,
    (SELECT json_group_array(label_id) FROM task_labels WHERE task_id = t.id) AS label_ids,
    (SELECT json_group_array(blocked_by) FROM blockers WHERE task_id = t.id) AS blocked_by,
    (SELECT json_group_array(json_object('id', id, 'title', title, 'done', done)) FROM (SELECT * FROM subtasks WHERE task_id = t.id ORDER BY position)) AS subtasks,
    (SELECT COUNT(*) FROM comments WHERE task_id = t.id) AS comments,
    (SELECT COALESCE(SUM(minutes), 0) FROM time_entries WHERE task_id = t.id) AS logged
  FROM tasks t WHERE t.project_id = ?`;

type Row = Record<string, string | number | null>;
const toTask = (r: Row): Task => ({
  id: r.id as string,
  number: r.number as number,
  title: r.title as string,
  description: r.description as string,
  status: r.status as Task["status"],
  priority: r.priority as Task["priority"],
  assigneeId: r.assignee_id as string | null,
  sprintId: r.sprint_id as string | null,
  startDate: r.start_date as string | null,
  dueDate: r.due_date as string | null,
  completedOn: r.completed_on as string | null,
  estimate: r.estimate as number | null,
  position: r.position as number,
  labelIds: JSON.parse(r.label_ids as string) as string[],
  blockedBy: JSON.parse(r.blocked_by as string) as string[],
  subtasks: (JSON.parse(r.subtasks as string) as { id: string; title: string; done: number }[]).map((s) => ({ ...s, done: s.done === 1 })),
  comments: r.comments as number,
  logged: r.logged as number,
});
const toRow = (t: Task, projectId: string) => ({
  id: t.id, project_id: projectId, number: t.number, title: t.title, description: t.description, status: t.status, priority: t.priority, assignee_id: t.assigneeId,
  sprint_id: t.sprintId, start_date: t.startDate, due_date: t.dueDate, completed_on: t.completedOn, estimate: t.estimate, position: t.position,
});

export async function loadProject(c: Ctx): Promise<ProjectData> {
  const { project, teamId, role, user } = c.get("access");
  const db = c.env.DB;
  const of = (sql: string, ...values: string[]) => db.prepare(sql).bind(...values);
  const [members, labels, sprints, views, tasks] = await db.batch([
    of("SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? ORDER BY u.name", teamId),
    of("SELECT id, name, color FROM labels WHERE project_id = ? ORDER BY name", project.id),
    of("SELECT id, name, start_date AS startDate, end_date AS endDate FROM sprints WHERE project_id = ? ORDER BY start_date", project.id),
    of("SELECT id, name, filters FROM saved_views WHERE project_id = ? AND user_id = ? ORDER BY name", project.id, user.id),
    of(TASKS, project.id),
  ]);
  return {
    today: c.get("today"),
    project,
    teamId,
    role,
    members: members!.results as ProjectData["members"],
    labels: labels!.results as ProjectData["labels"],
    sprints: sprints!.results as ProjectData["sprints"],
    views: (views!.results as { id: string; name: string; filters: string }[]).map((v): SavedView => ({ ...v, filters: JSON.parse(v.filters) as SavedView["filters"] })),
    tasks: (tasks!.results as Row[]).map(toTask).sort(byPosition),
  };
}

export async function loadTask(c: Ctx, id: string): Promise<Task> {
  const row = await c.env.DB.prepare(`${TASKS} AND t.id = ?`).bind(c.get("access").project.id, id).first<Row>();
  if (!row) throw new RuleError("This task does not exist any more.");
  return toTask(row);
}

const stateOf = (data: ProjectData): ProjectState => ({ ...data, people: data.members });

/** Sends a change to everyone who has the project open. A problem here must never undo a saved change. */
export function tell(c: Ctx, message: LiveMessage, userIds?: string[]) {
  const room = c.env.ROOMS.getByName(c.get("access").project.id);
  c.executionCtx.waitUntil(Promise.resolve(room.send(message, userIds)).catch((error: unknown) => console.error("live", error)));
}

export type Edit = { kind: "create"; input: NewTask } | { kind: "update"; taskId: string; patch: TaskPatch } | { kind: "move"; taskId: string; startDate: string; dueDate: string };

/** Every change of a task goes through here: people, the timeline and the AI. All edits are saved together or not at all. */
export async function saveEdits(c: Ctx, edits: Edit[], byAi = false): Promise<Task[]> {
  const { project, user } = c.get("access");
  const db = c.env.DB;
  const today = c.get("today");
  const data = await loadProject(c);
  const state = stateOf(data);
  const before = new Map(data.tasks.map((t) => [t.id, t]));
  const touched = new Set<string>();
  const put = (task: Task) => {
    state.tasks = state.tasks.some((t) => t.id === task.id) ? state.tasks.map((t) => (t.id === task.id ? task : t)) : [...state.tasks, task];
    touched.add(task.id);
  };

  const creates = edits.filter((e) => e.kind === "create").length;
  if (data.tasks.length + creates > LIMITS.tasks) throw new RuleError(`A project can have up to ${LIMITS.tasks} tasks.`);
  let number = 0;
  if (creates) {
    const row = await db.prepare("UPDATE projects SET last_number = last_number + ? WHERE id = ? RETURNING last_number AS n").bind(creates, project.id).first<{ n: number }>();
    number = row!.n - creates;
  }

  for (const edit of edits) {
    if (edit.kind === "create") {
      const { subtasks = [], ...fields } = edit.input;
      const empty: Task = {
        id: crypto.randomUUID(), number: ++number, title: "", description: "", status: "todo", priority: "medium", assigneeId: null, sprintId: null, startDate: null, dueDate: null,
        completedOn: null, estimate: null, position: Math.min(1, ...state.tasks.map((t) => t.position)) - 1, labelIds: [], blockedBy: [], comments: 0, logged: 0,
        subtasks: subtasks.map((title) => ({ id: crypto.randomUUID(), title, done: false })),
      };
      put(changeTask(state, empty, fields, today));
      continue;
    }
    const task = state.tasks.find((t) => t.id === edit.taskId);
    if (!task) throw new RuleError("This task does not exist any more.");
    if (edit.kind === "update") put(changeTask(state, task, edit.patch, today));
    else reschedule(state.tasks, task.id, edit.startDate, edit.dueDate).forEach(put);
  }

  const changed = state.tasks.filter((t) => touched.has(t.id));
  const created = changed.filter((t) => !before.has(t.id));
  const updated = changed.filter((t) => before.has(t.id));
  const now = Date.now();
  const history = changed.flatMap((t) => {
    const old = before.get(t.id);
    const changes: Change[] = old ? describeChanges(state, old, t) : [{ field: "created", from: null, to: null }];
    return changes.map((change) => ({ id: crypto.randomUUID(), task_id: t.id, user_id: user.id, by_ai: byAi ? 1 : 0, detail: JSON.stringify(change), created_at: now }));
  });
  const assigned = changed.filter((t) => t.assigneeId && t.assigneeId !== user.id && t.assigneeId !== before.get(t.id)?.assigneeId);

  const statements: D1PreparedStatement[] = [];
  if (created.length) {
    statements.push(insertRows(db, "tasks", created.map((t) => toRow(t, project.id))));
    const subtasks = created.flatMap((t) => t.subtasks.map((s, i) => ({ id: s.id, task_id: t.id, title: s.title, done: 0, position: i })));
    if (subtasks.length) statements.push(insertRows(db, "subtasks", subtasks));
  }
  if (updated.length) {
    const columns = ["title", "description", "status", "priority", "assignee_id", "sprint_id", "start_date", "due_date", "completed_on", "estimate", "position"];
    statements.push(
      db
        .prepare(`UPDATE tasks SET ${columns.map((n) => `${n} = j.value ->> '${n}'`).join(", ")} FROM json_each(?) j WHERE tasks.id = j.value ->> 'id' AND tasks.project_id = ?`)
        .bind(JSON.stringify(updated.map((t) => toRow(t, project.id))), project.id),
    );
  }
  const lists = [
    { table: "task_labels", column: "label_id", of: (t: Task) => t.labelIds },
    { table: "blockers", column: "blocked_by", of: (t: Task) => t.blockedBy },
  ];
  for (const { table, column, of } of lists) {
    const different = changed.filter((t) => JSON.stringify(of(t).toSorted()) !== JSON.stringify((before.has(t.id) ? of(before.get(t.id)!) : []).toSorted()));
    if (!different.length) continue;
    statements.push(db.prepare(`DELETE FROM ${table} WHERE task_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(different.map((t) => t.id))));
    const rows = different.flatMap((t) => of(t).map((id) => ({ task_id: t.id, [column]: id })));
    if (rows.length) statements.push(insertRows(db, table, rows));
  }
  if (history.length) statements.push(insertRows(db, "history", history));
  if (assigned.length) statements.push(notifications(db, assigned.map((t) => ({ userId: t.assigneeId!, taskId: t.id, kind: "assigned" })), user.id));
  if (statements.length) await db.batch(statements);

  if (changed.length) tell(c, { type: "tasks", tasks: changed });
  if (assigned.length) tell(c, { type: "notifications" }, [...new Set(assigned.map((t) => t.assigneeId!))]);
  return changed;
}

export const notifications = (db: D1Database, list: { userId: string; taskId: string; kind: string }[], actorId: string) =>
  insertRows(db, "notifications", list.map((n) => ({ id: crypto.randomUUID(), user_id: n.userId, actor_id: actorId, task_id: n.taskId, kind: n.kind, is_read: 0, created_at: Date.now() })));
