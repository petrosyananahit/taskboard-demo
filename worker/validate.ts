import { isDay } from "../shared/dates";
import { LIMITS, PEOPLE, PRIORITIES, STATUSES, type ChatMessage, type TaskInput, type TaskPatch } from "../shared/types";

export class InputError extends Error {}

const oneOf = <T extends string>(list: readonly T[], value: unknown, name: string): T => {
  if (typeof value === "string" && (list as readonly string[]).includes(value)) return value as T;
  throw new InputError(`Choose a valid ${name}.`);
};

const object = (body: unknown): Record<string, unknown> => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new InputError("Send the task as JSON.");
  return body as Record<string, unknown>;
};

/** Checks only the fields that were sent. */
export function parsePatch(body: unknown): TaskPatch {
  const input = object(body);
  const patch: TaskPatch = {};
  if (input.title !== undefined) {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (!title) throw new InputError("Enter a title.");
    if (title.length > LIMITS.title) throw new InputError(`Keep the title under ${LIMITS.title} characters.`);
    patch.title = title;
  }
  if (input.description !== undefined) {
    if (typeof input.description !== "string" || input.description.length > LIMITS.description)
      throw new InputError(`Keep the description under ${LIMITS.description} characters.`);
    patch.description = input.description.trim();
  }
  if (input.status !== undefined) patch.status = oneOf(STATUSES, input.status, "status");
  if (input.priority !== undefined) patch.priority = oneOf(PRIORITIES, input.priority, "priority");
  if (input.assignee !== undefined) patch.assignee = input.assignee === null ? null : oneOf(PEOPLE, input.assignee, "person");
  if (input.dueDate !== undefined) {
    if (input.dueDate !== null && !isDay(input.dueDate)) throw new InputError("Choose a valid due date.");
    patch.dueDate = input.dueDate as string | null;
  }
  if (input.position !== undefined) {
    if (typeof input.position !== "number" || !Number.isFinite(input.position)) throw new InputError("The position is not valid.");
    patch.position = input.position;
  }
  return patch;
}

export function parseNewTask(body: unknown): TaskInput {
  const patch = parsePatch(body);
  if (!patch.title) throw new InputError("Enter a title.");
  return {
    title: patch.title,
    description: patch.description ?? "",
    status: patch.status ?? "todo",
    priority: patch.priority ?? "medium",
    assignee: patch.assignee ?? null,
    dueDate: patch.dueDate ?? null,
  };
}

const HISTORY = 6;

export function parseChat(body: unknown): ChatMessage[] {
  const { messages } = object(body);
  if (!Array.isArray(messages) || messages.length === 0) throw new InputError("Write a question first.");
  const recent = messages.slice(-HISTORY).map((m): ChatMessage => {
    const { role, content } = object(m);
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") throw new InputError("The message is not valid.");
    return { role, content: role === "assistant" ? content.slice(0, 2000) : content.trim() };
  });
  // The model expects the conversation to start with the person.
  while (recent[0]?.role === "assistant") recent.shift();
  const last = recent.at(-1);
  if (last?.role !== "user" || !last.content) throw new InputError("Write a question first.");
  if (recent.some((m) => m.role === "user" && m.content.length > LIMITS.chatMessage))
    throw new InputError(`Keep the question under ${LIMITS.chatMessage} characters.`);
  return recent;
}
