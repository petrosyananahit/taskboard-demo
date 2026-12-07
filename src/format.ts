import { daysBetween } from "../shared/dates";

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

export const shortDay = (day: string) => format(day, { day: "numeric", month: "short" });
export const longDay = (day: string) => format(day, { weekday: "long", day: "numeric", month: "long" });

export function dueText(day: string, today: string) {
  const days = daysBetween(today, day);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} overdue`;
  return `Due ${shortDay(day)}`;
}

export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
