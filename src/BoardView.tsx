import { useState } from "react";
import { isOverdue } from "../shared/stats";
import { STATUS_LABEL, STATUSES, type Status, type Task } from "../shared/types";
import { dueText, shortDay } from "./format";
import { Icon } from "./icons";

interface Props {
  tasks: Task[];
  today: string;
  onOpen: (task: Task) => void;
  onAdd: (status: Status) => void;
  onMove: (id: number, status: Status, beforeId: number | null) => void;
}

export function BoardView({ tasks, today, onOpen, onAdd, onMove }: Props) {
  const [shown, setShown] = useState<Status>("doing");
  const [dragged, setDragged] = useState<number | null>(null);
  const [target, setTarget] = useState<{ status: Status; beforeId: number | null } | null>(null);

  const stopDrag = () => {
    setDragged(null);
    setTarget(null);
  };

  return (
    <>
      <div className="mb-4 grid grid-cols-4 gap-1 rounded-lg bg-sunken p-1 md:hidden" role="group" aria-label="Choose a column">
        {STATUSES.map((status) => (
          <button
            key={status}
            aria-pressed={shown === status}
            onClick={() => setShown(status)}
            className={`min-h-11 rounded-md px-1 text-xs leading-tight font-semibold ${shown === status ? "bg-surface text-ink" : "text-muted"}`}
          >
            {STATUS_LABEL[status]}
            <span className="block font-normal tabular-nums">{tasks.filter((t) => t.status === status).length}</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STATUSES.map((status) => {
          const column = tasks.filter((t) => t.status === status);
          const isTarget = dragged !== null && target?.status === status;
          return (
            <section
              key={status}
              aria-label={STATUS_LABEL[status]}
              className={`rounded-xl p-2 transition-colors ${isTarget ? "bg-accent-soft" : "bg-sunken"} ${shown === status ? "" : "max-md:hidden"}`}
              onDragOver={(e) => {
                if (dragged === null) return;
                e.preventDefault();
                const card = (e.target as Element).closest<HTMLElement>("[data-task]");
                const beforeId = card ? Number(card.dataset.task) : null;
                if (target?.status !== status || target.beforeId !== beforeId) setTarget({ status, beforeId });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged !== null && target && target.beforeId !== dragged) onMove(dragged, status, target.beforeId);
                stopDrag();
              }}
            >
              <header className="flex items-center justify-between py-1 pl-2">
                <h2 className="text-sm font-semibold">
                  {STATUS_LABEL[status]} <span className="ml-1 font-normal text-muted tabular-nums">{column.length}</span>
                </h2>
                <button className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink" aria-label={`Add a task to ${STATUS_LABEL[status]}`} onClick={() => onAdd(status)}>
                  <Icon name="plus" />
                </button>
              </header>
              <ul className="space-y-2">
                {column.map((task) => (
                  <li
                    key={task.id}
                    data-task={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", task.title);
                      setDragged(task.id);
                    }}
                    onDragEnd={stopDrag}
                    className={`rounded-lg ${dragged === task.id ? "opacity-40" : ""} ${isTarget && target.beforeId === task.id && dragged !== task.id ? "shadow-[0_-3px_0_var(--color-accent)]" : ""}`}
                  >
                    <Card task={task} today={today} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
              {column.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">No tasks here.</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}

function Card({ task, today, onOpen }: { task: Task; today: string; onOpen: (task: Task) => void }) {
  const overdue = isOverdue(task, today);
  const done = task.status === "done";
  return (
    <button onClick={() => onOpen(task)} className="block w-full rounded-lg border border-line bg-surface p-3 text-left transition-colors hover:border-control">
      <span className={`block text-sm leading-snug font-semibold break-words ${done ? "text-muted" : ""}`}>{task.title}</span>
      <span className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {task.priority === "high" && !done && (
          <span className="inline-flex items-center gap-1 font-semibold text-ink">
            <Icon name="flag" className="size-3.5" /> High
          </span>
        )}
        {done && task.completedOn && <span>Completed {shortDay(task.completedOn)}</span>}
        {!done && task.dueDate && (
          <span className={`inline-flex items-center gap-1 ${overdue ? "font-semibold text-alert" : ""}`}>
            <Icon name="clock" className="size-3.5" /> {dueText(task.dueDate, today)}
          </span>
        )}
        <span className="ml-auto">{task.assignee ?? "Not assigned"}</span>
      </span>
    </button>
  );
}
