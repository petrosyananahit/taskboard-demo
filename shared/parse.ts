import { isDay } from "./dates";
import { RuleError } from "./rules";
import { LIMITS, PRIORITIES, STATUSES, type ChatMessage, type Filters, type NewTask, type TaskPatch } from "./types";

// Everything that comes from a browser or from the AI goes through these checks.

export const asObject = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new RuleError("The data is not valid.");
  return value as Record<string, unknown>;
};
export const asText = (value: unknown, name: string, max: number, required = true): string => {
  const text = typeof value === "string" ? value.trim() : "";
  if (required && !text) throw new RuleError(`Enter the ${name}.`);
  if (text.length > max) throw new RuleError(`Keep the ${name} under ${max} characters.`);
  return text;
};
export const asOneOf = <T extends string>(list: readonly T[], value: unknown, name: string): T => {
  if (typeof value === "string" && (list as readonly string[]).includes(value)) return value as T;
  throw new RuleError(`Choose a valid ${name}.`);
};
export const asDay = (value: unknown, name: string): string => {
  if (!isDay(value)) throw new RuleError(`Choose a valid ${name}.`);
  return value;
};
const asId = (value: unknown): string => {
  if (typeof value === "string" && value.length > 0 && value.length <= 40) return value;
  throw new RuleError("The data is not valid.");
};
const asIds = (value: unknown, max: number): string[] => {
  if (!Array.isArray(value) || value.length > max) throw new RuleError("The list is not valid.");
  return [...new Set(value.map(asId))];
};
const asMinutes = (value: unknown): number => {
  if (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 60_000) return value;
  throw new RuleError('Write the time like "1h 30m".');
};

/** Checks only the fields that were sent. Anything else is ignored. */
export function parsePatch(body: unknown): TaskPatch {
  const input = asObject(body);
  const patch: TaskPatch = {};
  const orNull = <T>(value: unknown, read: (v: unknown) => T) => (value === null || value === "" ? null : read(value));
  if (input.title !== undefined) patch.title = asText(input.title, "title", LIMITS.title);
  if (input.description !== undefined) patch.description = asText(input.description, "description", LIMITS.description, false);
  if (input.status !== undefined) patch.status = asOneOf(STATUSES, input.status, "status");
  if (input.priority !== undefined) patch.priority = asOneOf(PRIORITIES, input.priority, "priority");
  if (input.assigneeId !== undefined) patch.assigneeId = orNull(input.assigneeId, asId);
  if (input.sprintId !== undefined) patch.sprintId = orNull(input.sprintId, asId);
  if (input.startDate !== undefined) patch.startDate = orNull(input.startDate, (v) => asDay(v, "start date"));
  if (input.dueDate !== undefined) patch.dueDate = orNull(input.dueDate, (v) => asDay(v, "due date"));
  if (input.estimate !== undefined) patch.estimate = orNull(input.estimate, asMinutes);
  if (input.labelIds !== undefined) patch.labelIds = asIds(input.labelIds, LIMITS.labels);
  if (input.blockedBy !== undefined) patch.blockedBy = asIds(input.blockedBy, 20);
  if (input.position !== undefined) {
    if (typeof input.position !== "number" || !Number.isFinite(input.position)) throw new RuleError("The data is not valid.");
    patch.position = input.position;
  }
  return patch;
}

export function parseNewTask(body: unknown): NewTask {
  const { subtasks, title } = asObject(body);
  const list = subtasks === undefined ? [] : subtasks;
  if (!Array.isArray(list) || list.length > LIMITS.subtasks) throw new RuleError(`A task can have up to ${LIMITS.subtasks} subtasks.`);
  return { ...parsePatch(body), title: asText(title, "title", LIMITS.title), subtasks: list.map((s) => asText(s, "subtask", LIMITS.title)) };
}

export const parseTime = (body: unknown) => {
  const input = asObject(body);
  return { minutes: asMinutes(input.minutes), day: asDay(input.day, "day"), note: asText(input.note, "note", 200, false) };
};

export function parseFilters(value: unknown): Filters {
  const f = asObject(value);
  const text = (v: unknown) => asText(v, "filter", 100, false);
  return { text: text(f.text), assignee: text(f.assignee), priority: text(f.priority), label: text(f.label), due: asOneOf(["", "overdue", "week"], f.due ?? "", "date filter") };
}

const CHAT_HISTORY = 6;
export function parseChat(body: unknown): ChatMessage[] {
  const { messages } = asObject(body);
  if (!Array.isArray(messages)) throw new RuleError("Write a question first.");
  const recent = messages.slice(-CHAT_HISTORY).map((m): ChatMessage => {
    const { role, content } = asObject(m);
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") throw new RuleError("The data is not valid.");
    return role === "user" ? { role, content: asText(content, "question", LIMITS.question) } : { role, content: content.slice(0, 3000) };
  });
  // The model expects the conversation to start with the person.
  while (recent[0]?.role === "assistant") recent.shift();
  if (recent.at(-1)?.role !== "user") throw new RuleError("Write a question first.");
  return recent;
}
