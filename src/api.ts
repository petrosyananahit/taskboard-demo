export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function call<T = void>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(data !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    });
  } catch {
    throw new ApiError("No connection. Check your internet and try again.", 0);
  }
  const body = (response.status === 204 ? null : await response.json().catch(() => null)) as T & { error?: string };
  if (!response.ok) throw new ApiError(body?.error ?? "Something went wrong. Try again in a moment.", response.status);
  return body;
}
