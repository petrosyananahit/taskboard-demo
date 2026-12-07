import type { Status, Task } from "../shared/types";

/** The position that puts a task before another one, or at the end of the column. */
export function positionFor(tasks: Task[], id: number, status: Status, beforeId: number | null): number {
  const column = tasks.filter((t) => t.status === status && t.id !== id);
  const index = beforeId === null ? -1 : column.findIndex((t) => t.id === beforeId);
  if (index === -1) return (column.at(-1)?.position ?? 0) + 1;
  const after = column[index]!.position;
  const previous = column[index - 1]?.position ?? after - 2;
  return (previous + after) / 2;
}
