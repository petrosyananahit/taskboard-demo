import { addDays, daysBetween } from "./dates";
import { PRIORITY_LABEL, STATUS_LABEL, type Change, type Filters, type Label, type Person, type Role, type Sprint, type Status, type Task, type TaskPatch } from "./types";

export class RuleError extends Error {}

export const canEdit = (role: Role) => role !== "client";
export const taskKey = (projectKey: string, task: Pick<Task, "number">) => `${projectKey}-${task.number}`;
export const isOverdue = (t: Task, today: string) => t.status !== "done" && t.dueDate !== null && t.dueDate < today;
export const openBlockers = (t: Pick<Task, "blockedBy">, tasks: Task[]) => tasks.filter((o) => t.blockedBy.includes(o.id) && o.status !== "done");

/** True when making `id` wait for `blockers` would make it wait for itself. */
export function makesCircle(tasks: Task[], id: string, blockers: string[]): boolean {
  const waitsFor = new Map(tasks.map((t) => [t.id, t.blockedBy]));
  const seen = new Set<string>();
  const next = [...blockers];
  for (let current = next.pop(); current; current = next.pop()) {
    if (current === id) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    next.push(...(waitsFor.get(current) ?? []));
  }
  return false;
}

export interface ProjectState { tasks: Task[]; people: Person[]; labels: Label[]; sprints: Sprint[] }

/** Applies a change to one task, or says in plain words why it is not allowed. */
export function changeTask(state: ProjectState, task: Task, patch: TaskPatch, today: string): Task {
  const next: Task = { ...task, ...patch };
  const known = (ids: string[], list: { id: string }[]) => ids.every((id) => list.some((x) => x.id === id));
  if (patch.assigneeId && !known([patch.assigneeId], state.people)) throw new RuleError("This person is not in the team any more.");
  if (patch.sprintId && !known([patch.sprintId], state.sprints)) throw new RuleError("This sprint does not exist any more.");
  if (patch.labelIds && !known(patch.labelIds, state.labels)) throw new RuleError("One of the labels does not exist any more.");
  if (patch.blockedBy) {
    if (!known(patch.blockedBy, state.tasks)) throw new RuleError("One of the blocking tasks does not exist any more.");
    if (makesCircle(state.tasks, task.id, patch.blockedBy)) throw new RuleError("These tasks would wait for each other, so none of them could be finished.");
  }
  if (next.startDate && next.dueDate && next.startDate > next.dueDate) throw new RuleError("The start date is after the due date.");
  if (next.status === "done" && (task.status !== "done" || patch.blockedBy)) {
    const open = openBlockers(next, state.tasks);
    if (open.length) throw new RuleError(`Finish "${open[0]!.title}" first. This task is blocked by it.`);
  }
  next.completedOn = next.status !== "done" ? null : task.status === "done" ? task.completedOn : today;
  return next;
}

export function describeChanges(state: ProjectState, before: Task, after: Task): Change[] {
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? null;
  const names = (list: { id: string; name: string }[], ids: string[]) => ids.map((id) => name(list, id)).filter(Boolean).sort().join(", ") || null;
  const titles = state.tasks.map((t) => ({ id: t.id, name: t.title }));
  const values = (t: Task): [string, string | null][] => [
    ["title", t.title],
    ["status", STATUS_LABEL[t.status]],
    ["priority", PRIORITY_LABEL[t.priority]],
    ["person", name(state.people, t.assigneeId)],
    ["sprint", name(state.sprints, t.sprintId)],
    ["start date", t.startDate],
    ["due date", t.dueDate],
    ["estimate", t.estimate === null ? null : formatMinutes(t.estimate)],
    ["labels", names(state.labels, t.labelIds)],
    ["blocked by", names(titles, t.blockedBy)],
  ];
  const old = values(before);
  const changes = values(after).flatMap(([field, to], i) => (old[i]![1] === to ? [] : [{ field, from: old[i]![1], to }]));
  // The whole text would make the history unreadable.
  if (before.description !== after.description) changes.push({ field: "description", from: null, to: null });
  return changes;
}

/** The position that puts a task before another one, or at the end of the column. */
export function positionFor(tasks: Task[], id: string, status: Status, beforeId: string | null): number {
  const column = tasks.filter((t) => t.status === status && t.id !== id).sort(byPosition);
  const index = beforeId === null ? -1 : column.findIndex((t) => t.id === beforeId);
  if (index === -1) return (column.at(-1)?.position ?? 0) + 1;
  const after = column[index]!.position;
  return ((column[index - 1]?.position ?? after - 2) + after) / 2;
}
export const byPosition = (a: Task, b: Task) => a.position - b.position || a.number - b.number;

/**
 * Moves a task on the timeline. Open tasks that wait for it start the day after it ends at the earliest and keep their
 * length; the tasks that wait for those follow. Returns only the tasks that changed.
 */
export function reschedule(tasks: Task[], id: string, startDate: string, dueDate: string): Task[] {
  const all = new Map(tasks.map((t) => [t.id, t]));
  const moved = new Map<string, Task>();
  const first = all.get(id);
  if (!first) return [];
  moved.set(id, { ...first, startDate, dueDate });
  const queue = [id];
  // Every task can be pushed by each of its blockers, so this always ends, even with damaged data.
  for (let steps = 0; queue.length && steps < tasks.length * tasks.length; steps++) {
    const blocker = moved.get(queue.shift()!)!;
    for (const original of tasks) {
      const task = moved.get(original.id) ?? original;
      if (task.id === id || !task.blockedBy.includes(blocker.id) || task.status === "done" || !task.dueDate) continue;
      const start = task.startDate ?? task.dueDate;
      const earliest = addDays(blocker.dueDate!, 1);
      if (start >= earliest) continue;
      const shift = daysBetween(start, earliest);
      moved.set(task.id, { ...task, startDate: task.startDate && addDays(task.startDate, shift), dueDate: addDays(task.dueDate, shift) });
      queue.push(task.id);
    }
  }
  return [...moved.values()].filter((t) => t.startDate !== all.get(t.id)!.startDate || t.dueDate !== all.get(t.id)!.dueDate);
}

export function matches(t: Task, f: Filters, today: string, projectKey: string): boolean {
  const text = f.text.trim().toLowerCase();
  if (text && !`${taskKey(projectKey, t)} ${t.title} ${t.description}`.toLowerCase().includes(text)) return false;
  if (f.assignee && (f.assignee === "none" ? t.assigneeId !== null : t.assigneeId !== f.assignee)) return false;
  if (f.priority && t.priority !== f.priority) return false;
  if (f.label && !t.labelIds.includes(f.label)) return false;
  if (f.due === "overdue" && !isOverdue(t, today)) return false;
  if (f.due === "week" && !isDueSoon(t, today)) return false;
  return true;
}

/**
 * Tasks for the quick search, best first: the task's key or number, then titles that start with the text,
 * then a word that starts with it, then the text anywhere, then all its words anywhere. Open tasks before finished ones.
 */
export function searchTasks(tasks: Task[], text: string, projectKey: string, limit = 8): Task[] {
  const q = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return [];
  const words = q.split(" ");
  const score = (t: Task) => {
    const title = t.title.toLowerCase();
    if (taskKey(projectKey, t).toLowerCase() === q.replace(" ", "-") || String(t.number) === q.replace(/^#/, "")) return 0;
    if (title.startsWith(q)) return 1;
    if (title.includes(" " + q)) return 2;
    if (title.includes(q)) return 3;
    if (words.every((w) => title.includes(w))) return 4;
    return null;
  };
  return tasks
    .map((t) => ({ t, s: score(t) }))
    .filter((r): r is { t: Task; s: number } => r.s !== null)
    .sort((a, b) => a.s - b.s || Number(a.t.status === "done") - Number(b.t.status === "done") || a.t.number - b.t.number)
    .slice(0, limit)
    .map((r) => r.t);
}

export const isDueSoon =(t: Task, today: string) => t.status !== "done" && t.dueDate !== null && t.dueDate >= today && daysBetween(today, t.dueDate) <= 7;

/** Reads "1h 30m", "1.5h", "90m" or "90" (minutes). */
export function parseMinutes(text: string): number | null {
  const match = /^(?:(\d+(?:[.,]\d+)?)\s*h)?\s*(?:(\d+)\s*m?)?$/i.exec(text.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const minutes = Math.round(Number((match[1] ?? "0").replace(",", ".")) * 60) + Number(match[2] ?? 0);
  return minutes > 0 && minutes <= 60_000 ? minutes : null;
}
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ") || "0m";
}
