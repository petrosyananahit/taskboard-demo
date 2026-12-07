export const STATUSES = ["todo", "doing", "review", "done"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
export const ROLES = ["owner", "member", "client"] as const;
export const LABEL_COLORS = ["green", "blue", "amber", "rose", "violet", "slate"] as const;

export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Role = (typeof ROLES)[number];
export type LabelColor = (typeof LABEL_COLORS)[number];

export const STATUS_LABEL: Record<Status, string> = { todo: "To do", doing: "In progress", review: "Review", done: "Done" };
export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High" };
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", member: "Member", client: "Client" };

export const LIMITS = { name: 60, title: 120, description: 4000, comment: 2000, question: 1000, tasks: 300, subtasks: 30, labels: 20, projects: 20, members: 30, aiActions: 15 };

export interface Person { id: string; name: string }
export interface Member extends Person { role: Role }
export interface Label { id: string; name: string; color: LabelColor }
export interface Sprint { id: string; name: string; startDate: string; endDate: string }
export interface Subtask { id: string; title: string; done: boolean }

/** All dates are YYYY-MM-DD, all times are minutes. */
export interface Task {
  id: string;
  number: number;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  assigneeId: string | null;
  sprintId: string | null;
  startDate: string | null;
  dueDate: string | null;
  completedOn: string | null;
  estimate: number | null;
  position: number;
  labelIds: string[];
  blockedBy: string[];
  subtasks: Subtask[];
  comments: number;
  logged: number;
}

export type TaskFields = Pick<
  Task,
  "title" | "description" | "status" | "priority" | "assigneeId" | "sprintId" | "startDate" | "dueDate" | "estimate" | "labelIds" | "blockedBy" | "position"
>;
export type TaskPatch = Partial<TaskFields>;
export type NewTask = TaskPatch & { title: string; subtasks?: string[] };

export interface Filters { text: string; assignee: string; priority: string; label: string; due: "" | "overdue" | "week" }
export const NO_FILTERS: Filters = { text: "", assignee: "", priority: "", label: "", due: "" };
export interface SavedView { id: string; name: string; filters: Filters }

export interface Project { id: string; key: string; name: string; goal: string }

export interface ProjectData {
  /** The server's date. Every screen uses it, so "overdue" means the same everywhere. */
  today: string;
  project: Project;
  teamId: string;
  role: Role;
  members: Member[];
  labels: Label[];
  sprints: Sprint[];
  views: SavedView[];
  tasks: Task[];
}

export interface Change { field: string; from: string | null; to: string | null }
export interface TaskDetail {
  comments: { id: string; userId: string | null; text: string; at: number }[];
  time: { id: string; userId: string | null; minutes: number; day: string; note: string }[];
  history: { id: string; userId: string | null; byAi: boolean; change: Change; at: number }[];
}

export interface Team { id: string; name: string; isDemo: boolean; role: Role; projects: Project[] }
export interface Session { user: Person | null; teams: Team[]; googleSignIn: boolean }
export interface TeamDetail { members: Member[]; invites: { token: string; role: Role; expiresAt: number }[] }
export interface InviteInfo { team: string; role: Role; isDemo: boolean; joined: boolean }

export interface Notification {
  id: string;
  kind: "assigned" | "mentioned" | "commented";
  actor: string | null;
  projectId: string;
  taskId: string;
  title: string;
  read: boolean;
  at: number;
}

/** What the server sends to everyone who has the project open. */
export type LiveMessage =
  | { type: "tasks"; tasks: Task[] }
  | { type: "removed"; id: string }
  | { type: "reload" }
  | { type: "online"; ids: string[] }
  | { type: "notifications" };

export interface ChatMessage { role: "user" | "assistant"; content: string }
/** One change the AI suggests. Nothing is saved until a person approves it. */
export type Proposal = { kind: "create"; input: NewTask; lines: string[] } | { kind: "update"; taskId: string; patch: TaskPatch; lines: string[] };
export interface AiAnswer { reply: string; proposals: Proposal[]; skipped: string[] }
