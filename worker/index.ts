import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { addDays, toDay } from "../shared/dates";
import { RuleError } from "../shared/rules";
import type { Notification } from "../shared/types";
import { account, findUser } from "./account";
import { DAY_MS, DEMO_DAYS, fail, hash, signedIn, type App, type Env } from "./app";
import { project } from "./project";
import { team } from "./team";

export { Room } from "./room";

const app = new Hono<App>().basePath("/api");

app.onError((error, c) => {
  if (error instanceof RuleError) return c.json({ error: error.message }, 400);
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Something went wrong. Try again in a moment." }, 500);
});

app.use(async (c, next) => {
  const today = toDay(Date.now());
  // The address itself is never stored, only a short hash that changes every day.
  const visitor = (await hash(`${today}:${c.req.header("cf-connecting-ip") ?? "local"}`)).slice(0, 24);
  const { success } = await c.env.REQUESTS.limit({ key: visitor });
  if (!success) throw fail(429, "Too many requests. Wait a minute and try again.");
  // Another website must not be able to change anything with the visitor's cookie.
  const origin = c.req.header("origin");
  if (c.req.method !== "GET" && origin && origin !== new URL(c.req.url).origin) throw fail(403, "Not allowed.");
  c.set("today", today);
  c.set("visitor", visitor);
  c.set("user", await findUser(c));
  await next();
  if (c.res.status !== 101) c.header("Cache-Control", "no-store");
});

app.route("/", account);
app.route("/", team);
app.route("/projects", project);

app.get("/notifications", async (c) => {
  // A person who left a team no longer sees its tasks.
  const { results } = await c.env.DB.prepare(
    `SELECT n.id, n.kind, a.name AS actor, t.project_id AS projectId, t.id AS taskId, t.title, n.is_read, n.created_at AS at
     FROM notifications n JOIN tasks t ON t.id = n.task_id JOIN projects p ON p.id = t.project_id
     JOIN members m ON m.team_id = p.team_id AND m.user_id = n.user_id LEFT JOIN users a ON a.id = n.actor_id
     WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 30`,
  )
    .bind(signedIn(c).id)
    .all<Omit<Notification, "read"> & { is_read: number }>();
  return c.json(results.map(({ is_read, ...n }): Notification => ({ ...n, read: is_read === 1 })));
});
app.post("/notifications/read", async (c) => {
  await c.env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0").bind(signedIn(c).id).run();
  return c.body(null, 204);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));

export default {
  fetch: app.fetch,
  /** Every night: demo teams older than three days, their guests, old sign-ins and counters. */
  async scheduled(_event, { DB }) {
    const now = Date.now();
    await DB.batch([
      DB.prepare("DELETE FROM teams WHERE is_demo = 1 AND created_at < ?").bind(now - DEMO_DAYS * DAY_MS),
      DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
      DB.prepare("DELETE FROM invites WHERE expires_at < ?").bind(now),
      DB.prepare("DELETE FROM users WHERE google_id IS NULL AND created_at < ? AND id NOT IN (SELECT user_id FROM members)").bind(now - DEMO_DAYS * DAY_MS),
      DB.prepare("DELETE FROM usage WHERE day < ?").bind(addDays(toDay(now), -2)),
    ]);
  },
} satisfies ExportedHandler<Env>;
