import { sampleTasks, type SampleTask } from "../shared/sample";
import type { Task, TaskInput, TaskPatch } from "../shared/types";

interface Row {
  id: number;
  title: string;
  description: string;
  status: Task["status"];
  priority: Task["priority"];
  assignee: string | null;
  due_date: string | null;
  completed_on: string | null;
  position: number;
}

const toTask = (r: Row): Task => ({
  id: r.id,
  title: r.title,
  description: r.description,
  status: r.status,
  priority: r.priority,
  assignee: r.assignee,
  dueDate: r.due_date,
  completedOn: r.completed_on,
  position: r.position,
});

const COLUMNS = "id, title, description, status, priority, assignee, due_date, completed_on, position";

const insert = (db: D1Database, workspace: string, t: SampleTask) =>
  db
    .prepare(
      `INSERT INTO tasks (workspace_id, title, description, status, priority, assignee, due_date, completed_on, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
    )
    .bind(workspace, t.title, t.description, t.status, t.priority, t.assignee, t.dueDate, t.completedOn, t.position);

export const workspaceExists = async (db: D1Database, id: string) =>
  (await db.prepare("SELECT 1 FROM workspaces WHERE id = ?").bind(id).first()) !== null;

export async function createWorkspace(db: D1Database, id: string, now: number, today: string) {
  await db.batch([
    db.prepare("INSERT INTO workspaces (id, created_at) VALUES (?, ?)").bind(id, now),
    ...sampleTasks(today).map((t) => insert(db, id, t)),
  ]);
}

export async function resetWorkspace(db: D1Database, id: string, today: string) {
  await db.batch([
    db.prepare("DELETE FROM tasks WHERE workspace_id = ?").bind(id),
    ...sampleTasks(today).map((t) => insert(db, id, t)),
  ]);
}

export async function listTasks(db: D1Database, workspace: string): Promise<Task[]> {
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE workspace_id = ? ORDER BY position, id`)
    .bind(workspace)
    .all<Row>();
  return results.map(toTask);
}

export async function addTask(db: D1Database, workspace: string, input: TaskInput, today: string): Promise<Task> {
  const top = await db.prepare("SELECT MIN(position) AS p FROM tasks WHERE workspace_id = ?").bind(workspace).first<{ p: number | null }>();
  const row = await insert(db, workspace, {
    ...input,
    completedOn: input.status === "done" ? today : null,
    position: (top?.p ?? 1) - 1,
  }).first<Row>();
  if (!row) throw new Error("The task was not saved");
  return toTask(row);
}

export async function updateTask(db: D1Database, workspace: string, id: number, patch: TaskPatch, today: string): Promise<Task | null> {
  const current = await db.prepare(`SELECT ${COLUMNS} FROM tasks WHERE id = ? AND workspace_id = ?`).bind(id, workspace).first<Row>();
  if (!current) return null;
  const next = { ...toTask(current), ...patch };
  const completedOn = next.status !== "done" ? null : current.status === "done" ? current.completed_on : today;
  const row = await db
    .prepare(
      `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, assignee = ?, due_date = ?, completed_on = ?, position = ?
       WHERE id = ? AND workspace_id = ? RETURNING ${COLUMNS}`,
    )
    .bind(next.title, next.description, next.status, next.priority, next.assignee, next.dueDate, completedOn, next.position, id, workspace)
    .first<Row>();
  return row ? toTask(row) : null;
}

export async function deleteTask(db: D1Database, workspace: string, id: number) {
  const result = await db.prepare("DELETE FROM tasks WHERE id = ? AND workspace_id = ?").bind(id, workspace).run();
  return result.meta.changes > 0;
}

/** Adds one to today's counter. Returns false when the limit is already used up. */
export async function takeFromLimit(db: D1Database, day: string, key: string, limit: number) {
  const row = await db
    .prepare("INSERT INTO usage (day, key, count) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET count = count + 1 RETURNING count")
    .bind(day, key)
    .first<{ count: number }>();
  return (row?.count ?? Infinity) <= limit;
}

export async function removeOldData(db: D1Database, createdBefore: number, beforeDay: string) {
  await db.batch([
    db.prepare("DELETE FROM tasks WHERE workspace_id IN (SELECT id FROM workspaces WHERE created_at < ?)").bind(createdBefore),
    db.prepare("DELETE FROM workspaces WHERE created_at < ?").bind(createdBefore),
    db.prepare("DELETE FROM usage WHERE day < ?").bind(beforeDay),
  ]);
}
