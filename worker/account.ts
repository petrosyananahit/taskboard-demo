import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Person, Project, Session, Team } from "../shared/types";
import { DAILY, DAY_MS, DEMO_DAYS, fail, hash, insertRows, randomToken, takeFromLimit, type App, type Ctx } from "./app";
import { createDemo } from "./demo";

const SESSION = "taskboard_session";
const LOGIN = "taskboard_login";

const cookieOptions = (c: Ctx, maxAge: number) =>
  ({ httpOnly: true, sameSite: "Lax", secure: new URL(c.req.url).protocol === "https:", path: "/", maxAge }) as const;

export async function findUser(c: Ctx): Promise<Person | null> {
  const token = getCookie(c, SESSION);
  if (!token) return null;
  return c.env.DB.prepare("SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .bind(await hash(token), Date.now())
    .first<Person>();
}

export async function startSession(c: Ctx, userId: string, days: number) {
  const token = randomToken();
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await hash(token), userId, Date.now() + days * DAY_MS).run();
  setCookie(c, SESSION, token, cookieOptions(c, days * 86_400));
}

async function listTeams(db: D1Database, userId: string): Promise<Team[]> {
  const [teams, projects] = await db.batch([
    db.prepare("SELECT t.id, t.name, t.is_demo, m.role FROM members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = ? ORDER BY t.created_at").bind(userId),
    db.prepare("SELECT p.id, p.key, p.name, p.goal, p.team_id FROM members m JOIN projects p ON p.team_id = m.team_id WHERE m.user_id = ? ORDER BY p.created_at, p.name").bind(userId),
  ]);
  const all = projects!.results as (Project & { team_id: string })[];
  return (teams!.results as { id: string; name: string; is_demo: number; role: Team["role"] }[]).map((t) => ({
    id: t.id,
    name: t.name,
    isDemo: t.is_demo === 1,
    role: t.role,
    projects: all.filter((p) => p.team_id === t.id).map(({ id, key, name, goal }) => ({ id, key, name, goal })),
  }));
}

const hasGoogle = (c: Ctx) => Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET);
/** Only pages of this app, so a prepared link cannot send people to another site after signing in. */
const safePath = (path: string | undefined) => (path && /^\/[\w/-]*$/.test(path) && !path.startsWith("//") ? path : "/");

export const account = new Hono<App>()
  .get("/me", async (c) => {
    const user = c.get("user");
    return c.json<Session>({ user, teams: user ? await listTeams(c.env.DB, user.id) : [], googleSignIn: hasGoogle(c) });
  })

  .post("/demo", async (c) => {
    const { DB } = c.env;
    const today = c.get("today");
    if (!(await takeFromLimit(DB, today, `demo:${c.get("visitor")}`, DAILY.demosPerVisitor))) throw fail(429, "You opened many demos today. Come back tomorrow.");
    if (!(await takeFromLimit(DB, today, "demo", DAILY.demos))) throw fail(429, "The demo has reached its limit for today. Come back tomorrow.");
    const { userId, projectId } = await createDemo(DB, today);
    await startSession(c, userId, DEMO_DAYS);
    return c.json({ projectId }, 201);
  })

  .post("/sign-out", async (c) => {
    const token = getCookie(c, SESSION);
    if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hash(token)).run();
    deleteCookie(c, SESSION, { path: "/" });
    return c.body(null, 204);
  })

  .get("/google", async (c) => {
    if (!hasGoogle(c)) throw fail(404, "Google sign-in is not set up.");
    const state = randomToken();
    const verifier = randomToken();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    setCookie(c, LOGIN, JSON.stringify({ state, verifier, next: safePath(c.req.query("next")) }), cookieOptions(c, 600));
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID!,
      redirect_uri: new URL("/api/google/callback", c.req.url).href,
      response_type: "code",
      scope: "openid email profile",
      state,
      code_challenge: btoa(String.fromCharCode(...digest)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""),
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();
    return c.redirect(url.href);
  })

  .get("/google/callback", async (c) => {
    const saved = JSON.parse(getCookie(c, LOGIN) ?? "{}") as { state?: string; verifier?: string; next?: string };
    deleteCookie(c, LOGIN, { path: "/" });
    const code = c.req.query("code");
    if (!hasGoogle(c) || !code || !saved.state || saved.state !== c.req.query("state")) return c.redirect("/?error=google");

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: c.env.GOOGLE_CLIENT_ID!,
        client_secret: c.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: new URL("/api/google/callback", c.req.url).href,
        grant_type: "authorization_code",
        code_verifier: saved.verifier ?? "",
      }),
    });
    const { id_token: idToken } = (await response.json().catch(() => ({}))) as { id_token?: string };
    // The token comes straight from Google over HTTPS, so its content can be trusted without checking the signature.
    const profile = idToken ? readToken(idToken) : null;
    if (!profile || profile.aud !== c.env.GOOGLE_CLIENT_ID || !profile.email_verified) return c.redirect("/?error=google");

    await startSession(c, await userFromGoogle(c.env.DB, profile), 30);
    return c.redirect(safePath(saved.next));
  });

interface GoogleProfile { sub: string; aud: string; email: string; email_verified: boolean; name?: string; given_name?: string }

function readToken(token: string): GoogleProfile | null {
  try {
    const part = token.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (ch) => ch.charCodeAt(0)))) as GoogleProfile;
  } catch {
    return null;
  }
}

async function userFromGoogle(db: D1Database, profile: GoogleProfile): Promise<string> {
  const known = await db.prepare("SELECT id FROM users WHERE google_id = ?").bind(profile.sub).first<{ id: string }>();
  if (known) return known.id;
  const [userId, teamId, now] = [crypto.randomUUID(), crypto.randomUUID(), Date.now()];
  const name = (profile.name ?? profile.email.split("@")[0]!).slice(0, 60);
  await db.batch([
    insertRows(db, "users", [{ id: userId, name, email: profile.email, google_id: profile.sub, created_at: now }]),
    insertRows(db, "teams", [{ id: teamId, name: `${(profile.given_name ?? name).slice(0, 50)}'s team`, is_demo: 0, created_at: now }]),
    insertRows(db, "members", [{ team_id: teamId, user_id: userId, role: "owner" }]),
    insertRows(db, "projects", [{ id: crypto.randomUUID(), team_id: teamId, key: "MP", name: "My project", goal: "", last_number: 0, created_at: now }]),
  ]);
  return userId;
}
