import { Hono } from "hono";
import { asObject, asOneOf, asText } from "../shared/parse";
import { LIMITS, ROLES, type InviteInfo, type Member, type Project, type Role, type TeamDetail } from "../shared/types";
import { startSession } from "./account";
import { DAY_MS, DEMO_DAYS, fail, insertRows, randomToken, readBody, signedIn, type App, type Ctx } from "./app";

const INVITE_DAYS = 7;

async function teamRole(c: Ctx): Promise<Role> {
  const row = await c.env.DB.prepare("SELECT role FROM members WHERE team_id = ? AND user_id = ?").bind(c.req.param("team")!, signedIn(c).id).first<{ role: Role }>();
  if (!row) throw fail(404, "This team does not exist, or you are not in it.");
  return row.role;
}
async function ownerOnly(c: Ctx) {
  if ((await teamRole(c)) !== "owner") throw fail(403, "Only the owner of the team can do this.");
}

/** Everyone who has a project of this team open gets the change. */
async function tellTeam(c: Ctx, removedUser?: string) {
  const { results } = await c.env.DB.prepare("SELECT id FROM projects WHERE team_id = ?").bind(c.req.param("team")!).all<{ id: string }>();
  await Promise.all(
    results.map(async ({ id }) => {
      const room = c.env.ROOMS.getByName(id);
      if (removedUser) await room.disconnect(removedUser);
      await room.send({ type: "reload" });
    }),
  );
}

const findInvite = (c: Ctx) =>
  c.env.DB.prepare(
    `SELECT i.team_id AS teamId, i.role, t.name AS team, t.is_demo AS isDemo,
       EXISTS (SELECT 1 FROM members WHERE team_id = i.team_id AND user_id = ?) AS joined,
       (SELECT COUNT(*) FROM members WHERE team_id = i.team_id) AS size,
       (SELECT id FROM projects WHERE team_id = i.team_id ORDER BY created_at, name LIMIT 1) AS projectId
     FROM invites i JOIN teams t ON t.id = i.team_id WHERE i.token = ? AND i.expires_at > ?`,
  )
    .bind(c.get("user")?.id ?? "", c.req.param("token")!, Date.now())
    .first<{ teamId: string; role: Role; team: string; isDemo: number; joined: number; size: number; projectId: string | null }>();

export const team = new Hono<App>()
  .get("/teams/:team", async (c) => {
    const role = await teamRole(c);
    const { DB } = c.env;
    const id = c.req.param("team");
    const members = await DB.prepare("SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? ORDER BY u.name").bind(id).all<Member>();
    // A link lets people in, so only the owner sees the links.
    const invites = role === "owner" ? await DB.prepare("SELECT token, role, expires_at AS expiresAt FROM invites WHERE team_id = ? AND expires_at > ?").bind(id, Date.now()).all<TeamDetail["invites"][number]>() : null;
    return c.json<TeamDetail>({ members: members.results, invites: invites?.results ?? [] });
  })

  .post("/teams/:team/projects", async (c) => {
    await ownerOnly(c);
    const input = asObject(await readBody(c));
    const name = asText(input.name, "project name", LIMITS.name);
    const { DB } = c.env;
    const id = c.req.param("team");
    const count = await DB.prepare("SELECT COUNT(*) AS n FROM projects WHERE team_id = ?").bind(id).first<{ n: number }>();
    if ((count?.n ?? 0) >= LIMITS.projects) throw fail(409, `A team can have up to ${LIMITS.projects} projects.`);
    const letters = name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").split(/\s+/).filter(Boolean);
    const key = (letters.length > 1 ? letters.map((w) => w[0]).join("") : (letters[0] ?? "")).slice(0, 3) || "T";
    const project: Project = { id: crypto.randomUUID(), key, name, goal: asText(input.goal, "goal", 200, false) };
    await insertRows(DB, "projects", [{ ...project, team_id: id, last_number: 0, created_at: Date.now() }]).run();
    return c.json(project, 201);
  })

  .post("/teams/:team/invites", async (c) => {
    await ownerOnly(c);
    const role = asOneOf(["member", "client"], asObject(await readBody(c)).role, "role");
    const { DB } = c.env;
    const invite = { token: randomToken(), team_id: c.req.param("team"), role, expires_at: Date.now() + INVITE_DAYS * DAY_MS };
    // A new link replaces the old one for the same role, so an old link stops working.
    await DB.batch([DB.prepare("DELETE FROM invites WHERE team_id = ? AND role = ?").bind(invite.team_id, role), insertRows(DB, "invites", [invite])]);
    return c.json({ token: invite.token, role, expiresAt: invite.expires_at }, 201);
  })
  .delete("/teams/:team/invites/:token", async (c) => {
    await ownerOnly(c);
    await c.env.DB.prepare("DELETE FROM invites WHERE token = ? AND team_id = ?").bind(c.req.param("token"), c.req.param("team")).run();
    return c.body(null, 204);
  })

  .patch("/teams/:team/members/:user", async (c) => {
    await ownerOnly(c);
    const role = asOneOf(ROLES, asObject(await readBody(c)).role, "role");
    await keepOneOwner(c, role);
    await c.env.DB.prepare("UPDATE members SET role = ? WHERE team_id = ? AND user_id = ?").bind(role, c.req.param("team"), c.req.param("user")).run();
    await tellTeam(c);
    return c.body(null, 204);
  })
  .delete("/teams/:team/members/:user", async (c) => {
    const userId = c.req.param("user");
    // Everyone can leave. Only the owner can remove others.
    if (userId !== signedIn(c).id) await ownerOnly(c);
    else await teamRole(c);
    await keepOneOwner(c, null);
    const { DB } = c.env;
    const id = c.req.param("team");
    await DB.batch([
      DB.prepare("DELETE FROM members WHERE team_id = ? AND user_id = ?").bind(id, userId),
      DB.prepare("UPDATE tasks SET assignee_id = NULL WHERE assignee_id = ? AND project_id IN (SELECT id FROM projects WHERE team_id = ?)").bind(userId, id),
      DB.prepare("DELETE FROM saved_views WHERE user_id = ? AND project_id IN (SELECT id FROM projects WHERE team_id = ?)").bind(userId, id),
    ]);
    await tellTeam(c, userId);
    return c.body(null, 204);
  })

  .get("/invites/:token", async (c) => {
    const invite = await findInvite(c);
    if (!invite) throw fail(404, "This invite link does not work any more. Ask for a new one.");
    return c.json<InviteInfo>({ team: invite.team, role: invite.role, isDemo: invite.isDemo === 1, joined: invite.joined === 1 });
  })
  .post("/invites/:token", async (c) => {
    const invite = await findInvite(c);
    if (!invite) throw fail(404, "This invite link does not work any more. Ask for a new one.");
    if (invite.joined) return c.json({ projectId: invite.projectId });
    if (invite.size >= LIMITS.members) throw fail(409, `A team can have up to ${LIMITS.members} people.`);
    const { DB } = c.env;
    let userId = c.get("user")?.id;
    if (!userId) {
      // Demo teams are open to guests with only a name. Real teams need a real account.
      if (!invite.isDemo) throw fail(401, "Sign in with Google to join this team.");
      const name = asText(asObject(await readBody(c)).name, "name", LIMITS.name);
      userId = crypto.randomUUID();
      await insertRows(DB, "users", [{ id: userId, name, created_at: Date.now() }]).run();
      await startSession(c, userId, DEMO_DAYS);
    }
    await insertRows(DB, "members", [{ team_id: invite.teamId, user_id: userId, role: invite.role }]).run();
    if (invite.projectId) await c.env.ROOMS.getByName(invite.projectId).send({ type: "reload" });
    return c.json({ projectId: invite.projectId });
  });

async function keepOneOwner(c: Ctx, newRole: Role | null) {
  if (newRole === "owner") return;
  const others = await c.env.DB.prepare("SELECT 1 FROM members WHERE team_id = ? AND role = 'owner' AND user_id <> ?").bind(c.req.param("team")!, c.req.param("user")!).first();
  if (!others) throw fail(409, "A team needs at least one owner. Make someone else an owner first.");
}
