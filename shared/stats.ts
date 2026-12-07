import { addDays, daysBetween } from "./dates";
import { isDueSoon, isOverdue, openBlockers } from "./rules";
import type { Person, Sprint, Task } from "./types";

export const HISTORY_DAYS = 14;

/** Used by the dashboard and by the AI, so both always give the same numbers. */
export function getStats(tasks: Task[], people: Person[], today: string) {
  const open = tasks.filter((t) => t.status !== "done");
  const completedPerDay = Array.from({ length: HISTORY_DAYS }, (_, i) => {
    const day = addDays(today, i - HISTORY_DAYS + 1);
    return { day, count: tasks.filter((t) => t.completedOn === day).length };
  });
  const row = (id: string | null, name: string) => ({ id, name, count: open.filter((t) => t.assigneeId === id).length });
  return {
    open: open.length,
    overdue: open.filter((t) => isOverdue(t, today)).length,
    dueSoon: open.filter((t) => isDueSoon(t, today)).length,
    completed: completedPerDay.reduce((sum, d) => sum + d.count, 0),
    completedPerDay,
    openByPerson: [...people.map((p) => row(p.id, p.name)), row(null, "Not assigned")].filter((r) => r.count > 0).sort((a, b) => b.count - a.count),
    logged: tasks.reduce((sum, t) => sum + t.logged, 0),
  };
}

/** Tasks that are late or probably will be, with the reason. Plain rules, so the reason is always true. */
export function getRisks(tasks: Task[], today: string): { task: Task; reason: string }[] {
  return tasks
    .filter((t) => t.status !== "done" && t.dueDate)
    .flatMap((task) => {
      const left = daysBetween(today, task.dueDate!);
      const blocker = openBlockers(task, tasks).find((b) => !b.dueDate || b.dueDate >= task.dueDate!);
      const reason =
        left < 0 ? `${-left} ${left === -1 ? "day" : "days"} overdue`
        : blocker ? `Waits for "${blocker.title}", which ${blocker.dueDate ? "is not due earlier" : "has no due date"}`
        : left <= 2 && task.status === "todo" ? `Due ${left === 0 ? "today" : left === 1 ? "tomorrow" : "in 2 days"} and not started`
        : left <= 3 && task.priority === "high" && !task.assigneeId ? "High priority and nobody is on it"
        : task.estimate && task.logged > task.estimate * 1.25 ? "Took much more time than planned"
        : null;
      return reason ? [{ task, reason }] : [];
    })
    .sort((a, b) => a.task.dueDate!.localeCompare(b.task.dueDate!));
}

/** Open tasks at the end of each sprint day. Future days have no value yet. */
export function getBurndown(sprint: Sprint, tasks: Task[], today: string) {
  const inSprint = tasks.filter((t) => t.sprintId === sprint.id);
  const length = daysBetween(sprint.startDate, sprint.endDate);
  return Array.from({ length: length + 1 }, (_, i) => {
    const day = addDays(sprint.startDate, i);
    return {
      day,
      ideal: length ? inSprint.length * (1 - i / length) : 0,
      open: day > today ? null : inSprint.filter((t) => !t.completedOn || t.completedOn > day).length,
    };
  });
}
