import { useEffect, useRef, useState, type FormEvent } from "react";
import { LIMITS, PEOPLE, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, STATUSES, type Status, type Task, type TaskInput } from "../shared/types";
import { Icon } from "./icons";

interface Props {
  task: Task | null;
  status: Status;
  onClose: () => void;
  onSave: (input: TaskInput) => Promise<void>;
  onDelete: () => Promise<void>;
}

export function TaskDialog({ task, status, onClose, onSave, onDelete }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    if (!text("title")) return setError("Enter a title.");
    void run(() =>
      onSave({
        title: text("title"),
        description: text("description"),
        status: text("status") as Status,
        priority: text("priority") as TaskInput["priority"],
        assignee: text("assignee") || null,
        dueDate: text("dueDate") || null,
      }),
    );
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="task-heading"
      className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl bg-surface p-0 text-ink"
    >
      <form onSubmit={submit} noValidate className="p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="task-heading" className="text-lg font-semibold">{task ? "Edit task" : "New task"}</h2>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="-mr-2 grid size-10 place-items-center rounded-lg text-muted hover:bg-page hover:text-ink">
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <label className="label" htmlFor="title">Title</label>
        <input id="title" name="title" autoFocus={!task} defaultValue={task?.title} maxLength={LIMITS.title} className="field h-11" />

        <label className="label mt-4" htmlFor="description">Description</label>
        <textarea id="description" name="description" defaultValue={task?.description} maxLength={LIMITS.description} rows={3} className="field py-2.5" />

        <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4">
          <div>
            <label className="label" htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={task?.status ?? status} className="field h-11">
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="priority">Priority</label>
            <select id="priority" name="priority" defaultValue={task?.priority ?? "medium"} className="field h-11">
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="assignee">Person</label>
            <select id="assignee" name="assignee" defaultValue={task?.assignee ?? ""} className="field h-11">
              <option value="">Not assigned</option>
              {PEOPLE.map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label className="label" htmlFor="dueDate">Due date</label>
            <input id="dueDate" name="dueDate" type="date" defaultValue={task?.dueDate ?? ""} className="field h-11" />
          </div>
        </div>

        {error && <p role="alert" className="mt-4 rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">{error}</p>}

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {task && (
            <button
              type="button"
              disabled={busy}
              onClick={() => (confirming ? void run(onDelete) : setConfirming(true))}
              className={`btn mr-auto ${confirming ? "bg-alert text-white" : "text-alert hover:bg-alert-soft"}`}
            >
              {confirming ? "Yes, delete it" : "Delete"}
            </button>
          )}
          <button type="button" onClick={() => dialog.current?.close()} className="btn-quiet">Cancel</button>
          <button disabled={busy} className="btn-main">{task ? "Save changes" : "Add task"}</button>
        </div>
      </form>
    </dialog>
  );
}
