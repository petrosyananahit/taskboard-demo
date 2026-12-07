import { daysBetween } from "../shared/dates";

const format = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

export const shortDay = (day: string) => format(day, { day: "numeric", month: "short" });
export const longDay = (day: string) => format(day, { weekday: "long", day: "numeric", month: "long" });
export const monthName = (day: string) => format(day, { month: "long", year: "numeric" });
export const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

export function dueText(day: string, today: string) {
  const days = daysBetween(today, day);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} overdue`;
  return `Due ${shortDay(day)}`;
}

export function ago(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
