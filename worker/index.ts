import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { addDays, toDay } from "../shared/dates";
import { LIMITS, type Board } from "../shared/types";
import { eventsToText, MODEL, systemPrompt } from "./assistant";
import * as store from "./store";
import { InputError, parseChat, parseNewTask, parsePatch } from "./validate";

interface Env {
  DB: D1Database;
  AI: Ai;
  REQUESTS: RateLimit;
}
type App = { Bindings: Env; Variables: { workspace: string; visitor: string; today: string } };

const COOKIE = "taskboard";
const KEEP_DAYS = 3;
/** Per day. Together they keep the demo inside Cloudflare's free plan. */
const DAILY = { newBoards: 500, newBoardsPerVisitor: 10, questions: 300, questionsPerVisitor: 20 };

const app = new Hono<App>();

const fail = (status: 400 | 404 | 409 | 429 | 503, message: string) => new HTTPException(status, { message });

app.onError((error, c) => {
  if (error instanceof InputError) return c.json({ error: error.message }, 400);
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Something went wrong. Try again in a moment." }, 500);
});

app.use("/api/*", async (c, next) => {
  const today = toDay(Date.now());
  // The address itself is never stored, only a short hash that changes every day.
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${today}:${c.req.header("cf-connecting-ip") ?? "local"}`));
  const visitor = [...new Uint8Array(hash).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const { success } = await c.env.REQUESTS.limit({ key: visitor });
  if (!success) throw fail(429, "Too many requests. Wait a minute and try again.");
  c.set("today", today);
  c.set("visitor", visitor);
  await next();
  c.header("Cache-Control", "no-store");
});

/** Every visitor works in a private copy of the sample data. */
async function findWorkspace(c: Context<App>) {
  const id = getCookie(c, COOKIE);
  return id && /^[0-9a-f-]{36}$/.test(id) && (await store.workspaceExists(c.env.DB, id)) ? id : null;
}

app.get("/api/board", async (c) => {
  const { DB } = c.env;
  const today = c.get("today");
  let workspace = await findWorkspace(c);
  if (!workspace) {
    if (!(await store.takeFromLimit(DB, today, `board:${c.get("visitor")}`, DAILY.newBoardsPerVisitor)))
      throw fail(429, "You opened many new boards today. Come back tomorrow.");
    if (!(await store.takeFromLimit(DB, today, "board", DAILY.newBoards)))
      throw fail(429, "The demo has reached its limit for today. Come back tomorrow.");
    workspace = crypto.randomUUID();
    await store.createWorkspace(DB, workspace, Date.now(), today);
    setCookie(c, COOKIE, workspace, {
      httpOnly: true,
      sameSite: "Lax",
      secure: new URL(c.req.url).protocol === "https:",
      path: "/",
      maxAge: KEEP_DAYS * 86_400,
    });
  }
  return c.json<Board>({ today, tasks: await store.listTasks(DB, workspace) });
});

app.use("/api/*", async (c, next) => {
  const workspace = await findWorkspace(c);
  if (!workspace) throw fail(409, "Your copy of the board has expired. Reload the page to get a new one.");
  c.set("workspace", workspace);
  await next();
});

const body = async (c: Context<App>): Promise<unknown> => {
  if (!c.req.header("content-type")?.startsWith("application/json")) throw fail(400, "Send the data as JSON.");
  return c.req.json().catch(() => {
    throw fail(400, "The data is not valid JSON.");
  });
};
const taskId = (c: Context<App>) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) throw fail(404, "This task does not exist any more.");
  return id;
};

app.post("/api/tasks", async (c) => {
  const input = parseNewTask(await body(c));
  const tasks = await store.listTasks(c.env.DB, c.get("workspace"));
  if (tasks.length >= LIMITS.tasks) throw fail(409, `The demo holds up to ${LIMITS.tasks} tasks. Delete one first.`);
  return c.json(await store.addTask(c.env.DB, c.get("workspace"), input, c.get("today")), 201);
});

app.patch("/api/tasks/:id", async (c) => {
  const task = await store.updateTask(c.env.DB, c.get("workspace"), taskId(c), parsePatch(await body(c)), c.get("today"));
  if (!task) throw fail(404, "This task does not exist any more.");
  return c.json(task);
});

app.delete("/api/tasks/:id", async (c) => {
  if (!(await store.deleteTask(c.env.DB, c.get("workspace"), taskId(c)))) throw fail(404, "This task does not exist any more.");
  return c.body(null, 204);
});

app.post("/api/reset", async (c) => {
  await store.resetWorkspace(c.env.DB, c.get("workspace"), c.get("today"));
  return c.json<Board>({ today: c.get("today"), tasks: await store.listTasks(c.env.DB, c.get("workspace")) });
});

app.post("/api/chat", async (c) => {
  const { DB, AI } = c.env;
  const today = c.get("today");
  const messages = parseChat(await body(c));
  if (!(await store.takeFromLimit(DB, today, `chat:${c.get("visitor")}`, DAILY.questionsPerVisitor)))
    throw fail(429, `The demo answers ${DAILY.questionsPerVisitor} questions a day for each visitor. Come back tomorrow.`);
  if (!(await store.takeFromLimit(DB, today, "chat", DAILY.questions)))
    throw fail(429, "The assistant has reached its limit for today. The board still works.");

  const tasks = await store.listTasks(DB, c.get("workspace"));
  try {
    const stream = (await AI.run(MODEL, {
      messages: [{ role: "system", content: systemPrompt(tasks, today) }, ...messages],
      stream: true,
      max_tokens: 500,
      temperature: 0.3,
      chat_template_kwargs: { enable_thinking: false },
    } as never)) as unknown as ReadableStream<Uint8Array>;
    return new Response(stream.pipeThrough(eventsToText()), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  } catch (error) {
    console.error("assistant", error);
    throw fail(503, "The assistant is not available right now. The board still works.");
  }
});

app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

export default {
  fetch: app.fetch,
  async scheduled(_event, env) {
    const now = Date.now();
    await store.removeOldData(env.DB, now - KEEP_DAYS * 86_400_000, addDays(toDay(now), -2));
  },
} satisfies ExportedHandler<Env>;
