import { useCallback, useEffect, useState } from "react";
import { PROJECT, type Board, type Status, type Task, type TaskInput } from "../shared/types";
import * as api from "./api";
import { Assistant } from "./Assistant";
import { BoardView } from "./BoardView";
import { Dashboard } from "./Dashboard";
import { Icon } from "./icons";
import { positionFor } from "./position";
import { TaskDialog } from "./TaskDialog";

type View = "board" | "dashboard";
const VIEWS: { id: View; label: string }[] = [
  { id: "board", label: "Board" },
  { id: "dashboard", label: "Dashboard" },
];
const viewFromUrl = (): View => (location.hash === "#dashboard" ? "dashboard" : "board");
const sorted = (tasks: Task[]) => [...tasks].sort((a, b) => a.position - b.position || a.id - b.id);

export function App() {
  const [board, setBoard] = useState<Board | null>(null);
  const [view, setView] = useState<View>(viewFromUrl);
  const [editing, setEditing] = useState<{ task: Task | null; status: Status } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    setNotice("");
    api.loadBoard().then(setBoard, (e: Error) => setNotice(e.message));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    const onHash = () => setView(viewFromUrl());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const setTasks = (change: (tasks: Task[]) => Task[]) => setBoard((b) => b && { ...b, tasks: sorted(change(b.tasks)) });
  const replace = (task: Task) => setTasks((all) => all.map((t) => (t.id === task.id ? task : t)));

  const move = async (id: number, status: Status, beforeId: number | null) => {
    const before = board?.tasks.find((t) => t.id === id);
    if (!board || !before) return;
    const position = positionFor(board.tasks, id, status, beforeId);
    // Show the move at once, and put the card back if saving fails.
    replace({ ...before, status, position, completedOn: status === "done" ? (before.completedOn ?? board.today) : null });
    setNotice("");
    try {
      replace(await api.updateTask(id, { status, position }));
    } catch (e) {
      replace(before);
      setNotice(`The task was not moved. ${(e as Error).message}`);
    }
  };

  const save = async (input: TaskInput) => {
    const task = editing?.task;
    if (task) {
      const position = board && input.status !== task.status ? { position: positionFor(board.tasks, task.id, input.status, null) } : {};
      replace(await api.updateTask(task.id, { ...input, ...position }));
    } else {
      const created = await api.createTask(input);
      setTasks((all) => [...all, created]);
    }
    setEditing(null);
  };

  const remove = async () => {
    const id = editing?.task?.id;
    if (!id) return;
    await api.deleteTask(id);
    setTasks((all) => all.filter((t) => t.id !== id));
    setEditing(null);
  };

  const reset = async () => {
    if (!confirm("Put the sample tasks back? Your changes will be removed.")) return;
    setNotice("");
    try {
      setBoard(await api.resetBoard());
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  return (
    <div className="flex min-h-dvh">
      <div className="min-w-0 flex-1">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-[90rem] items-center gap-2 px-4 py-3 sm:gap-6 sm:px-6">
            <p className="flex items-center gap-2.5 font-semibold">
              <img src="/favicon.svg" alt="" className="size-7" /> <span className="max-sm:sr-only">Taskboard</span>
            </p>
            <nav aria-label="Views" className="flex gap-1">
              {VIEWS.map(({ id, label }) => (
                <a key={id} href={`#${id}`} aria-current={view === id ? "page" : undefined} className={`inline-flex h-10 items-center rounded-lg px-3 text-sm font-semibold ${view === id ? "bg-accent-soft text-accent-dark" : "text-muted hover:text-ink"}`}>
                  {label}
                </a>
              ))}
            </nav>
            <button onClick={() => setChatOpen(!chatOpen)} aria-expanded={chatOpen} className="btn-quiet ml-auto">
              <Icon name="chat" /> Ask AI
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-[90rem] px-4 py-6 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{PROJECT.name}</h1>
              <p className="mt-0.5 text-sm text-muted">{PROJECT.goal}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void reset()} disabled={!board} className="btn-quiet"><Icon name="reset" /> Reset sample</button>
              <button onClick={() => setEditing({ task: null, status: "todo" })} disabled={!board} className="btn-main"><Icon name="plus" /> Add task</button>
            </div>
          </div>

          {notice && (
            <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-alert-soft px-4 py-3 text-sm text-alert">
              {notice}
              <button onClick={board ? () => setNotice("") : load} className="min-h-8 font-semibold underline">{board ? "Dismiss" : "Try again"}</button>
            </div>
          )}

          {!board && !notice && <p className="py-20 text-center text-sm text-muted">Loading the board…</p>}
          {board && view === "board" && (
            <BoardView tasks={board.tasks} today={board.today} onOpen={(task) => setEditing({ task, status: task.status })} onAdd={(status) => setEditing({ task: null, status })} onMove={(...args) => void move(...args)} />
          )}
          {board && view === "dashboard" && <Dashboard tasks={board.tasks} today={board.today} onOpen={(task) => setEditing({ task, status: task.status })} />}

          <p className="mt-8 text-xs text-muted">This is a demo with sample data. Only you see your changes, and they are deleted after 3 days.</p>
        </main>
      </div>

      {chatOpen && <Assistant onClose={() => setChatOpen(false)} />}
      {editing && <TaskDialog {...editing} onClose={() => setEditing(null)} onSave={save} onDelete={remove} />}
    </div>
  );
}
