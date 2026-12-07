import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Person, Project, Role } from "../shared/types";
import type { Room } from "./room";

export interface Env {
  DB: D1Database;
  AI: Ai;
  ROOMS: DurableObjectNamespace<Room>;
  REQUESTS: RateLimit;
  /** Google sign-in is offered only when both are set. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}
export type App = { Bindings: Env; Variables: { visitor: string; today: string; user: Person | null; access: Access } };
export type Ctx = Context<App>;
export interface Access { user: Person; role: Role; teamId: string; project: Project }

export const DAY_MS = 86_400_000;
export const DEMO_DAYS = 3;
/** Per day. Together they keep the app inside Cloudflare's free plan. */
export const DAILY = { demos: 150, demosPerVisitor: 8, questions: 250, questionsPerVisitor: 25 };

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 429 | 503, message: string) => new HTTPException(status, { message });

export const readBody = async (c: Ctx): Promise<unknown> => {
  if (!c.req.header("content-type")?.startsWith("application/json")) throw fail(400, "Send the data as JSON.");
  return c.req.json().catch(() => {
    throw fail(400, "The data is not valid.");
  });
};

export const signedIn = (c: Ctx): Person => {
  const user = c.get("user");
  if (!user) throw fail(401, "Sign in or open the demo first.");
  return user;
};

/** Inserts any number of rows with one query. Table and column names come only from this code, never from a request. */
export const insertRows = (db: D1Database, table: string, rows: Record<string, unknown>[]) => {
  const columns = Object.keys(rows[0] ?? {});
  const values = columns.map((name) => `value ->> '${name}'`).join(", ");
  return db.prepare(`INSERT INTO ${table} (${columns.join(", ")}) SELECT ${values} FROM json_each(?)`).bind(JSON.stringify(rows));
};

/** Adds one to today's counter. Returns false when the limit is already used up. */
export async function takeFromLimit(db: D1Database, day: string, key: string, limit: number) {
  const row = await db
    .prepare("INSERT INTO usage (day, key, count) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET count = count + 1 RETURNING count")
    .bind(day, key)
    .first<{ count: number }>();
  return (row?.count ?? Infinity) <= limit;
}

export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
