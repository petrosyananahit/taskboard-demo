import { beforeAll, describe, expect, it } from "vitest";
import type { LiveMessage, Notification, ProjectData, Session, Task, TaskDetail, TeamDetail } from "../shared/types";

const ORIGIN = "http://localhost:5399";

/** A visitor with their own cookies. */
class Visitor {
  cookie = "";
  async call<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: T }> {
    const response = await fetch(`${ORIGIN}/api${path}`, {
      method,
      redirect: "manual",
      headers: { cookie: this.cookie, ...(body !== undefined && { "content-type": "application/json" }), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const set = response.headers.getSetCookie().find((c) => c.startsWith("taskboard_session="));
    if (set) this.cookie = set.split(";")[0]!;
    const text = await response.text();
    return { status: response.status, data: (text ? JSON.parse(text) : null) as T };
  }
  listen(projectId: string, origin = ORIGIN) {
    const messages: LiveMessage[] = [];
    const socket = new WebSocket(`${ORIGIN.replace("http", "ws")}/api/projects/${projectId}/live`, { headers: { cookie: this.cookie, origin } } as never);
    socket.onmessage = (e) => messages.push(JSON.parse(String(e.data)) as LiveMessage);
    const opened = new Promise<boolean>((resolve) => {
      socket.onopen = () => resolve(true);
      socket.onerror = () => resolve(false);
    });
    return { socket, messages, opened };
  }
}
const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 30));
  expect(check()).toBe(true);
};

const owner = new Visitor();
const member = new Visitor();
const client = new Visitor();
const stranger = new Visitor();
let project = "";
let teamId = "";
const load = async (who = owner) => (await who.call<ProjectData>("GET", `/projects/${project}/data`)).data;
const find = (data: ProjectData, title: string) => data.tasks.find((t) => t.title.startsWith(title))!;
const join = async (who: Visitor, role: string, name: string) => {
  const { data } = await owner.call("POST", `/teams/${teamId}/invites`, { role });
  return who.call("POST", `/invites/${data.token}`, { name });
};

beforeAll(async () => {
  project = (await owner.call("POST", "/demo")).data.projectId;
  teamId = (await load()).teamId;
  await stranger.call("POST", "/demo");
  expect((await join(member, "member", "Sam")).status).toBe(200);
  expect((await join(client, "client", "Carla Client")).status).toBe(200);
});

describe("demo", () => {
  it("has a full project", async () => {
    const data = await load();
    expect(data).toMatchObject({ role: "owner", project: { key: "HC" } });
    expect(data.tasks).toHaveLength(17);
    expect(data.sprints).toHaveLength(2);
    expect(find(data, "Fix the basket")).toMatchObject({ comments: 2, logged: 210 });
    expect(find(data, "Test with ten").blockedBy).toHaveLength(2);
    const me = (await owner.call<Session>("GET", "/me")).data;
    expect(me).toMatchObject({ user: { name: "Alex" }, googleSignIn: false });
    expect(me.teams[0]!.projects).toHaveLength(2);
  });
});

describe("who can do what", () => {
  it("shows nothing without signing in", async () => {
    expect((await new Visitor().call("GET", `/projects/${project}/data`)).status).toBe(401);
    expect((await new Visitor().call<Session>("GET", "/me")).data).toMatchObject({ user: null, teams: [] });
  });
  it("hides a project and a team from another team", async () => {
    const task = (await load()).tasks[0]!;
    const base = `/projects/${project}`;
    const tries = await Promise.all([
      stranger.call("GET", `${base}/data`), stranger.call("PATCH", `${base}/tasks/${task.id}`, { title: "x" }), stranger.call("DELETE", `${base}/tasks/${task.id}`),
      stranger.call("POST", `${base}/tasks/${task.id}/comments`, { text: "x" }), stranger.call("GET", `/teams/${teamId}`), stranger.call("POST", `/teams/${teamId}/invites`, { role: "member" }),
    ]);
    expect(tries.map((t) => t.status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect(await stranger.listen(project).opened).toBe(false);
  });
  it("does not reach a task of another project through your own project", async () => {
    const own = (await stranger.call<Session>("GET", "/me")).data.teams[0]!.projects[0]!.id;
    const task = (await load()).tasks[0]!;
    expect((await stranger.call("PATCH", `/projects/${own}/tasks/${task.id}`, { title: "x" })).status).toBe(400);
    expect((await stranger.call("GET", `/projects/${own}/tasks/${task.id}/detail`)).status).toBe(400);
    const mine = (await stranger.call<ProjectData>("GET", `/projects/${own}/data`)).data.tasks[0]!;
    expect((await stranger.call("PATCH", `/projects/${own}/tasks/${mine.id}`, { blockedBy: [task.id] })).status).toBe(400);
    expect((await load()).tasks.find((t) => t.id === task.id)!.title).toBe(task.title);
  });
  it("lets a client only view and comment", async () => {
    const task = (await load(client)).tasks[0]!;
    const base = `/projects/${project}/tasks`;
    const tries = await Promise.all([
      client.call("POST", base, { title: "x" }), client.call("PATCH", `${base}/${task.id}`, { title: "x" }), client.call("DELETE", `${base}/${task.id}`),
      client.call("POST", `${base}/${task.id}/subtasks`, { title: "x" }), client.call("POST", `${base}/${task.id}/time`, { minutes: 5, day: "2026-01-01" }),
      client.call("PUT", `${base}/${task.id}/dates`, { startDate: "2026-01-01", dueDate: "2026-01-02" }), client.call("POST", `/projects/${project}/labels`, { name: "x", color: "blue" }),
      client.call("POST", `/projects/${project}/ai/apply`, { proposals: [{ kind: "create", input: { title: "x" } }] }),
    ]);
    expect(tries.map((t) => t.status)).toEqual(tries.map(() => 403));
    expect((await client.call("POST", `${base}/${task.id}/comments`, { text: "Looks good" })).status).toBe(201);
  });
  it("keeps team settings for the owner, and one owner in the team", async () => {
    const me = (await owner.call<Session>("GET", "/me")).data.user!.id;
    expect((await member.call("POST", `/teams/${teamId}/invites`, { role: "member" })).status).toBe(403);
    expect((await member.call("PATCH", `/teams/${teamId}/members/${me}`, { role: "client" })).status).toBe(403);
    expect((await member.call<TeamDetail>("GET", `/teams/${teamId}`)).data.invites).toEqual([]);
    expect((await owner.call("PATCH", `/teams/${teamId}/members/${me}`, { role: "member" })).status).toBe(409);
    expect((await owner.call("DELETE", `/teams/${teamId}/members/${me}`)).status).toBe(409);
  });
  it("refuses requests and live connections from another website", async () => {
    expect((await owner.call("POST", `/projects/${project}/tasks`, { title: "x" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(await owner.listen(project, "https://evil.example").opened).toBe(false);
  });
  it("stops an old invite link when a new one is made", async () => {
    const first = (await owner.call("POST", `/teams/${teamId}/invites`, { role: "client" })).data.token;
    await owner.call("POST", `/teams/${teamId}/invites`, { role: "client" });
    expect((await new Visitor().call("GET", `/invites/${first}`)).status).toBe(404);
  });
  it("cuts off a person who was removed, also the live connection", async () => {
    const guest = new Visitor();
    await join(guest, "member", "Gone Soon");
    const id = (await guest.call<Session>("GET", "/me")).data.user!.id;
    const task = find(await load(), "Translate the menu");
    await owner.call("PATCH", `/projects/${project}/tasks/${task.id}`, { assigneeId: id });
    const live = guest.listen(project);
    expect(await live.opened).toBe(true);
    const closed = new Promise<number>((resolve) => (live.socket.onclose = (e) => resolve(e.code)));
    expect((await owner.call("DELETE", `/teams/${teamId}/members/${id}`)).status).toBe(204);
    // The page is told at once. The close itself can take some seconds to arrive.
    await until(() => live.messages.some((m) => m.type === "reload"));
    expect(await closed).toBe(4003);
    expect((await guest.call("GET", `/projects/${project}/data`)).status).toBe(404);
    expect(find(await load(), "Translate the menu").assigneeId).toBeNull();
  });
});

describe("tasks", () => {
  it("creates, changes, writes history and deletes", async () => {
    const data = await load();
    const maya = data.members.find((m) => m.name === "Maya")!;
    const base = `/projects/${project}/tasks`;
    const { status, data: task } = await owner.call<Task>("POST", base, { title: " Order cups ", subtasks: ["Ask for prices"], labelIds: [data.labels[0]!.id] });
    expect(status).toBe(201);
    expect(task).toMatchObject({ title: "Order cups", number: 18, status: "todo", subtasks: [{ title: "Ask for prices", done: false }] });
    await owner.call("PATCH", `${base}/${task.id}`, { assigneeId: maya.id, priority: "high", labelIds: [] });
    await owner.call("PATCH", `${base}/${task.id}/subtasks/${task.subtasks[0]!.id}`, { done: true });
    await owner.call("POST", `${base}/${task.id}/time`, { minutes: 90, day: data.today });
    expect((await load()).tasks.find((t) => t.id === task.id)).toMatchObject({ assigneeId: maya.id, priority: "high", labelIds: [], logged: 90, subtasks: [{ done: true }] });
    const detail = (await owner.call<TaskDetail>("GET", `${base}/${task.id}/detail`)).data;
    expect(detail.history.map((h) => h.change.field).sort()).toEqual(["created", "labels", "person", "priority"]);
    expect((await owner.call("DELETE", `${base}/${task.id}`)).status).toBe(204);
    expect((await owner.call("DELETE", `${base}/${task.id}`)).status).toBe(400);
  });
  it("does not finish a blocked task and does not make a circle", async () => {
    const data = await load();
    const launch = find(data, "Launch in");
    const test = find(data, "Test with ten");
    const done = await owner.call("PATCH", `/projects/${project}/tasks/${launch.id}`, { status: "done" });
    expect([done.status, done.data.error]).toEqual([400, expect.stringContaining("blocked by it")]);
    expect((await owner.call("PATCH", `/projects/${project}/tasks/${test.id}`, { blockedBy: [launch.id] })).status).toBe(400);
  });
  it("moves waiting tasks on the timeline", async () => {
    const data = await load();
    const status = find(data, "Order status screen");
    const push = find(data, "Push notification");
    const { data: changed } = await owner.call<Task[]>("PUT", `/projects/${project}/tasks/${status.id}/dates`, { startDate: status.startDate, dueDate: push.dueDate });
    expect(changed.map((t) => t.title)).toContain(push.title);
    expect(find(await load(), "Push notification").startDate! > push.dueDate!).toBe(true);
  });
  it("saves all AI changes together or none", async () => {
    const before = (await load()).tasks.length;
    const bad = await owner.call("POST", `/projects/${project}/ai/apply`, { proposals: [{ kind: "create", input: { title: "One" } }, { kind: "update", taskId: "missing", patch: { title: "x" } }] });
    expect([bad.status, (await load()).tasks.length]).toEqual([400, before]);
    const good = await owner.call<Task[]>("POST", `/projects/${project}/ai/apply`, { proposals: [{ kind: "create", input: { title: "One", subtasks: ["a"] } }, { kind: "create", input: { title: "Two" } }] });
    expect(good.data).toHaveLength(2);
    const detail = (await owner.call<TaskDetail>("GET", `/projects/${project}/tasks/${good.data[0]!.id}/detail`)).data;
    expect(detail.history[0]!.byAi).toBe(true);
  });
  it("removes a sprint without losing its tasks", async () => {
    const data = await load();
    await owner.call("DELETE", `/projects/${project}/sprints/${data.sprints[0]!.id}`);
    const after = await load();
    expect([after.sprints.length, after.tasks.length]).toEqual([1, data.tasks.length]);
  });
});

describe("live", () => {
  it("shows who is online, sends changes to others, and notifies a mentioned person", async () => {
    const live = member.listen(project);
    expect(await live.opened).toBe(true);
    const other = owner.listen(project);
    await other.opened;
    await until(() => live.messages.some((m) => m.type === "online" && m.ids.length === 2));
    const task = find(await load(), "Menu photos");
    await owner.call("PATCH", `/projects/${project}/tasks/${task.id}`, { status: "doing" });
    await until(() => live.messages.some((m) => m.type === "tasks" && m.tasks[0]!.id === task.id && m.tasks[0]!.status === "doing"));
    await owner.call("POST", `/projects/${project}/tasks/${task.id}/comments`, { text: "@Sam can you look?" });
    await until(() => live.messages.some((m) => m.type === "notifications"));
    expect(other.messages.some((m) => m.type === "notifications")).toBe(false);
    const list = (await member.call<Notification[]>("GET", "/notifications")).data;
    expect(list[0]).toMatchObject({ kind: "mentioned", actor: "Alex", taskId: task.id, read: false });
    await member.call("POST", "/notifications/read");
    expect((await member.call<Notification[]>("GET", "/notifications")).data[0]!.read).toBe(true);
    live.socket.close();
    await until(() => other.messages.filter((m) => m.type === "online").at(-1)!.ids.length === 1);
    other.socket.close();
  });
});

describe("signing out", () => {
  it("ends the session on the server, not only in the browser", async () => {
    const guest = new Visitor();
    await join(guest, "client", "Short Visit");
    const old = guest.cookie;
    await guest.call("POST", "/sign-out");
    guest.cookie = old;
    expect((await guest.call<Session>("GET", "/me")).data.user).toBeNull();
  });
});
