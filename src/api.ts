import type { Board, ChatMessage, Task, TaskInput, TaskPatch } from "../shared/types";

async function send(path: string, method = "GET", data?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(data !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    });
  } catch {
    throw new Error("No connection. Check your internet and try again.");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Something went wrong. Try again in a moment.");
  }
  return response;
}

const json = async <T>(response: Promise<Response>) => (await (await response).json()) as T;

// Shared, so a double start in development does not create two boards.
let firstLoad: Promise<Board> | null = null;
export const loadBoard = () => {
  firstLoad ??= json<Board>(send("/board")).finally(() => (firstLoad = null));
  return firstLoad;
};

export const createTask = (input: TaskInput) => json<Task>(send("/tasks", "POST", input));
export const updateTask = (id: number, patch: TaskPatch) => json<Task>(send(`/tasks/${id}`, "PATCH", patch));
export const deleteTask = async (id: number) => void (await send(`/tasks/${id}`, "DELETE"));
export const resetBoard = () => json<Board>(send("/reset", "POST"));

export async function ask(messages: ChatMessage[], onText: (text: string) => void) {
  const response = await send("/chat", "POST", { messages });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += value;
    onText(text);
  }
  if (!text.trim()) throw new Error("The assistant sent an empty answer. Try again.");
}
