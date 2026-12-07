export const STATUSES = ["todo", "doing", "review", "done"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
export const PEOPLE = ["Maya", "Jonas", "Priya", "Leo"] as const;

export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  todo: "To do",
  doing: "In progress",
  review: "Review",
  done: "Done",
};
export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High" };

export const PROJECT = { name: "Harbor Coffee", goal: "Mobile ordering app, first release" };

export const LIMITS = { title: 120, description: 1000, tasks: 100, chatMessage: 500 };

export interface Task {
  id: number;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  assignee: string | null;
  /** YYYY-MM-DD */
  dueDate: string | null;
  completedOn: string | null;
  position: number;
}

export type TaskInput = Pick<Task, "title" | "description" | "status" | "priority" | "assignee" | "dueDate">;
export type TaskPatch = Partial<TaskInput & { position: number }>;

export interface Board {
  /** The server's date. Every screen uses it, so "overdue" means the same everywhere. */
  today: string;
  tasks: Task[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}
