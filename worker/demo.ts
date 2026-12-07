import { addDays } from "../shared/dates";
import type { Priority, Status } from "../shared/types";
import { insertRows } from "./app";

interface Sample {
  title: string; status: Status; priority: Priority; who: string | null;
  /** Days from today. For finished tasks, "due" is also the day they were completed. */
  start: number; due: number;
  labels?: string[]; after?: string[]; notes?: string; subtasks?: [string, boolean][]; estimate?: number; logged?: number; sprint?: "last" | "now";
  comments?: [string, string][];
}

const YOU = "Alex";
const PEOPLE = ["Maya", "Jonas", "Priya", "Leo"];
const LABELS = { Design: "violet", Payments: "green", Bug: "rose", Mobile: "blue", Content: "amber" };

const APP: Sample[] = [
  { title: "Agree on the screens with the owner", status: "done", priority: "high", who: "Maya", start: -18, due: -16, labels: ["Design"], sprint: "last", estimate: 360, logged: 420 },
  { title: "Basket screen", status: "done", priority: "medium", who: "Priya", start: -15, due: -11, labels: ["Mobile"], sprint: "last", estimate: 600, logged: 540 },
  { title: "Card payments", status: "done", priority: "high", who: "Jonas", start: -14, due: -9, labels: ["Payments"], sprint: "last", estimate: 900, logged: 1080 },
  { title: "Menu categories and search", status: "done", priority: "medium", who: "Leo", start: -12, due: -8, labels: ["Mobile"], sprint: "last", estimate: 480, logged: 450 },
  { title: "Drink options: size, milk, extras", status: "done", priority: "high", who: "Priya", start: -6, due: -4, labels: ["Mobile"], sprint: "now", estimate: 480, logged: 510 },
  { title: "Sign in with an email code", status: "done", priority: "high", who: "Jonas", start: -6, due: -3, labels: ["Mobile"], sprint: "now", estimate: 420, logged: 390 },
  { title: "Cafe list with a map", status: "done", priority: "medium", who: "Leo", start: -5, due: -1, labels: ["Mobile"], sprint: "now", estimate: 540, logged: 480 },
  {
    title: "Fix the basket total with two discounts", status: "review", priority: "high", who: "Jonas", start: -4, due: -2, labels: ["Bug", "Payments"], sprint: "now", estimate: 120, logged: 210,
    notes: "The second discount is applied to the full price, not to the reduced one.\n\nExample: 10% and 20% on a $20 order shows $14.00. It should be $14.40.",
    subtasks: [["Reproduce with two discounts", true], ["Fix the calculation", true], ["Add a test for three discounts", false]],
    comments: [["Maya", "The owner saw this yesterday. Can it be ready before the demo?"], ["Jonas", `The fix is done. @${YOU} please check the numbers with real prices.`]],
  },
  {
    title: "Order status screen", status: "doing", priority: "high", who: "Priya", start: -2, due: 2, labels: ["Mobile"], sprint: "now", estimate: 600, logged: 300,
    notes: "Three steps: received, being made, ready for pickup. It should update without a refresh.",
    subtasks: [["Three steps with icons", true], ["Live updates", false], ["What to show when the cafe is closed", false]],
    comments: [["Priya", "The first step works on both phones. I need the final icons from Maya."]],
  },
  { title: "Push notification when an order is ready", status: "todo", priority: "high", who: "Jonas", start: 3, due: 5, labels: ["Mobile"], after: ["Order status screen"], sprint: "now", estimate: 360, notes: "Ask for permission after the first order, not when the app opens." },
  { title: "Loyalty points on the profile screen", status: "doing", priority: "medium", who: "Leo", start: -1, due: 4, labels: ["Mobile"], sprint: "now", estimate: 480, logged: 120, notes: "One point for each dollar. A free drink at 80 points.", subtasks: [["Show the points", true], ["Use points in the basket", false]] },
  { title: "Menu photos load faster", status: "todo", priority: "medium", who: "Leo", start: 0, due: 1, labels: ["Mobile"], sprint: "now", estimate: 180 },
  { title: "Apple Pay and Google Pay", status: "todo", priority: "high", who: "Jonas", start: 6, due: 10, labels: ["Payments"], after: ["Fix the basket total with two discounts"], estimate: 720 },
  { title: "Write the App Store description", status: "todo", priority: "medium", who: "Maya", start: 5, due: 7, labels: ["Content"], estimate: 120 },
  { title: "Translate the menu into Spanish", status: "todo", priority: "low", who: null, start: 8, due: 11, labels: ["Content"], notes: "The owner will send the approved drink names." },
  { title: "Test with ten real customers", status: "todo", priority: "high", who: "Maya", start: 11, due: 14, after: ["Push notification when an order is ready", "Apple Pay and Google Pay"], estimate: 480 },
  { title: "Launch in the first cafe", status: "todo", priority: "high", who: YOU, start: 15, due: 16, after: ["Test with ten real customers", "Write the App Store description"] },
];
const WEBSITE: Sample[] = [
  { title: "Home page with opening hours", status: "doing", priority: "high", who: "Leo", start: -1, due: 3 },
  { title: "Photos of the three cafes", status: "todo", priority: "medium", who: "Maya", start: 2, due: 6 },
  { title: "Contact form", status: "todo", priority: "low", who: null, start: 7, due: 9, after: ["Home page with opening hours"] },
];

/** A private team with sample people and projects for one visitor. */
export async function createDemo(db: D1Database, today: string) {
  const now = Date.now();
  const id = () => crypto.randomUUID();
  const teamId = id();
  const people = new Map([YOU, ...PEOPLE].map((name) => [name, id()]));
  const projects = [
    { id: id(), key: "HC", name: "Harbor Coffee app", goal: "Order from your phone and pick up without waiting", tasks: APP },
    { id: id(), key: "HW", name: "Harbor Coffee website", goal: "One simple page for each cafe", tasks: WEBSITE },
  ];
  const app = projects[0]!;
  const labels = new Map(Object.keys(LABELS).map((name) => [name, id()]));
  const sprints = { last: id(), now: id() };

  const rows = projects.flatMap((p) => {
    const ids = new Map(p.tasks.map((t) => [t.title, id()]));
    return p.tasks.map((t, i) => ({ t, i, project: p, id: ids.get(t.title)!, after: (t.after ?? []).map((title) => ids.get(title)!) }));
  });
  const at = (days: number) => now + days * 86_400_000;
  const tables: [string, Record<string, unknown>[]][] = [
    ["users", [...people].map(([name, userId]) => ({ id: userId, name, created_at: now }))],
    ["teams", [{ id: teamId, name: "Harbor Coffee", is_demo: 1, created_at: now }]],
    ["members", [...people].map(([name, userId]) => ({ team_id: teamId, user_id: userId, role: name === YOU ? "owner" : "member" }))],
    ["projects", projects.map((p, i) => ({ id: p.id, team_id: teamId, key: p.key, name: p.name, goal: p.goal, last_number: p.tasks.length, created_at: now + i }))],
    ["sprints", [
      { id: sprints.last, project_id: app.id, name: "Sprint 1", start_date: addDays(today, -21), end_date: addDays(today, -8) },
      { id: sprints.now, project_id: app.id, name: "Sprint 2", start_date: addDays(today, -7), end_date: addDays(today, 6) },
    ]],
    ["labels", Object.entries(LABELS).map(([name, color]) => ({ id: labels.get(name), project_id: app.id, name, color }))],
    ["tasks", rows.map(({ t, i, project, id: taskId }) => ({
      id: taskId, project_id: project.id, number: i + 1, title: t.title, description: t.notes ?? "", status: t.status, priority: t.priority, assignee_id: t.who && people.get(t.who),
      sprint_id: t.sprint ? sprints[t.sprint] : null, start_date: addDays(today, t.start), due_date: addDays(today, t.due), completed_on: t.status === "done" ? addDays(today, t.due) : null,
      estimate: t.estimate ?? null, position: t.status === "done" ? 100 - i : i + 1,
    }))],
    ["task_labels", rows.flatMap(({ t, id: taskId }) => (t.labels ?? []).map((name) => ({ task_id: taskId, label_id: labels.get(name) })))],
    ["blockers", rows.flatMap(({ id: taskId, after }) => after.map((blocker) => ({ task_id: taskId, blocked_by: blocker })))],
    ["subtasks", rows.flatMap(({ t, id: taskId }) => (t.subtasks ?? []).map(([title, done], i) => ({ id: id(), task_id: taskId, title, done: done ? 1 : 0, position: i })))],
    ["comments", rows.flatMap(({ t, id: taskId }) => (t.comments ?? []).map(([name, text], i) => ({ id: id(), task_id: taskId, user_id: people.get(name), text, created_at: at(-1) + i * 3_600_000 })))],
    ["time_entries", rows.filter(({ t }) => t.logged).map(({ t, id: taskId }) => ({ id: id(), task_id: taskId, user_id: people.get(t.who!), minutes: t.logged, day: addDays(today, Math.min(t.due, -1)), note: "" }))],
    ["history", rows.map(({ t, id: taskId }) => ({ id: id(), task_id: taskId, user_id: people.get("Maya"), by_ai: 0, detail: JSON.stringify({ field: "created", from: null, to: null }), created_at: at(Math.min(t.start, 0) - 2) }))],
    ["notifications", rows.filter(({ t }) => t.comments?.some(([, text]) => text.includes(`@${YOU}`))).map(({ id: taskId }) => ({ id: id(), user_id: people.get(YOU), actor_id: people.get("Jonas"), task_id: taskId, kind: "mentioned", is_read: 0, created_at: at(-1) + 3_600_000 }))],
  ];
  await db.batch(tables.map(([table, list]) => insertRows(db, table, list)));
  return { userId: people.get(YOU)!, projectId: app.id };
}
