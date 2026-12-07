import { addDays, daysBetween } from "./dates";
import { PEOPLE, type Task } from "./types";

export const HISTORY_DAYS = 14;

export const isOverdue = (task: Task, today: string) =>
  task.status !== "done" && task.dueDate !== null && task.dueDate < today;

/** Used by the dashboard and by the AI chat, so both always give the same numbers. */
export function getStats(tasks: Task[], today: string) {
  const open = tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => isOverdue(t, today));
  const dueSoon = open.filter((t) => {
    if (!t.dueDate) return false;
    const days = daysBetween(today, t.dueDate);
    return days >= 0 && days <= 7;
  });

  const completedPerDay = Array.from({ length: HISTORY_DAYS }, (_, i) => {
    const day = addDays(today, i - HISTORY_DAYS + 1);
    return { day, count: tasks.filter((t) => t.status === "done" && t.completedOn === day).length };
  });

  const openByPerson = [...PEOPLE, null]
    .map((person) => ({ person, count: open.filter((t) => t.assignee === person).length }))
    .filter((row) => row.person !== null || row.count > 0)
    .sort((a, b) => b.count - a.count);

  const attention = open
    .filter((t) => isOverdue(t, today) || (t.priority === "high" && dueSoon.includes(t)))
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));

  return {
    open: open.length,
    overdue: overdue.length,
    dueSoon: dueSoon.length,
    completed: completedPerDay.reduce((sum, d) => sum + d.count, 0),
    completedPerDay,
    openByPerson,
    attention,
  };
}
