import { useState } from "react";
import { canEdit, isOverdue, matches, openBlockers, taskKey } from "../shared/rules";
import { STATUS_LABEL, STATUSES, type Filters, type ProjectData, type Status, type Task } from "../shared/types";
import { FilterBar } from "./Filters";
import { dueText, shortDay } from "./format";
import { Avatar, Icon, LabelChip } from "./ui";
import type { ProjectApi } from "./useProject";

interface Props { api: ProjectApi; data: ProjectData; filters: Filters; setFilters: (f: Filters) => void; onOpen: (id: string) => void; onAdd: (status: Status) => void }

export function Board({ api, data, filters, setFilters, onOpen, onAdd }: Props) {
  const [shown, setShown] = useState<Status>("doing");
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ status: Status; beforeId: string | null } | null>(null);
  const editable = canEdit(data.role);
  const tasks = data.tasks.filter((t) => matches(t, filters, data.today, data.project.key));

  const stopDrag = () => {
    setDragged(null);
    setTarget(null);
  };

  return (
    <>
      <FilterBar data={data} filters={filters} onChange={setFilters} onViewsChanged={api.load} />

      <div className="mb-4 grid grid-cols-4 gap-1 rounded-lg bg-sunken p-1 md:hidden" role="group" aria-label="Choose a column">
        {STATUSES.map((status) => (
          <button key={status} aria-pressed={shown === status} onClick={() => setShown(status)} className={`min-h-11 rounded-md px-1 text-xs leading-tight font-semibold ${shown === status ? "bg-surface text-ink" : "text-muted"}`}>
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
                const beforeId = (e.target as Element).closest<HTMLElement>("[data-task]")?.dataset.task ?? null;
                if (target?.status !== status || target.beforeId !== beforeId) setTarget({ status, beforeId });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged !== null && target && target.beforeId !== dragged) void api.move(dragged, status, target.beforeId);
                stopDrag();
              }}
            >
              <header className="flex min-h-10 items-center justify-between pl-2">
                <h2 className="text-sm font-semibold">
                  {STATUS_LABEL[status]} <span className="ml-1 font-normal text-muted tabular-nums">{column.length}</span>
                </h2>
                {editable && (
                  <button className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink" aria-label={`Add a task to ${STATUS_LABEL[status]}`} onClick={() => onAdd(status)}>
                    <Icon name="plus" />
                  </button>
                )}
              </header>
              <ul className="space-y-2">
                {column.map((task) => (
                  <li
                    key={task.id}
                    data-task={task.id}
                    draggable={editable}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", task.title);
                      setDragged(task.id);
                    }}
                    onDragEnd={stopDrag}
                    className={`rounded-lg ${dragged === task.id ? "opacity-40" : ""} ${isTarget && target.beforeId === task.id && dragged !== task.id ? "shadow-[0_-3px_0_var(--color-accent)]" : ""}`}
                  >
                    <Card task={task} data={data} onOpen={onOpen} />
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

function Card({ task, data, onOpen }: { task: Task; data: ProjectData; onOpen: (id: string) => void }) {
  const done = task.status === "done";
  const person = data.members.find((m) => m.id === task.assigneeId);
  const labels = data.labels.filter((l) => task.labelIds.includes(l.id));
  const blocked = !done && openBlockers(task, data.tasks).length > 0;
  return (
    <button onClick={() => onOpen(task.id)} className="@container block w-full rounded-lg border border-line bg-surface p-3 text-left transition-colors hover:border-control">
      <span className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex items-center gap-2.5 whitespace-nowrap tabular-nums">{taskKey(data.project.key, task)}{task.priority === "high" && !done && <span className="inline-flex items-center gap-1 font-semibold text-ink"><Icon name="flag" className="size-3.5" /> High</span>}</span>
        {blocked && <span className="inline-flex items-center gap-1"><Icon name="lock" className="size-3.5" /> <span className="@max-[10.5rem]:sr-only">Blocked</span></span>}
      </span>
      <span className={`mt-1 block text-sm leading-snug font-semibold break-words ${done ? "text-muted" : ""}`}>{task.title}</span>
      {labels.length > 0 && <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1">{labels.map((l) => <LabelChip key={l.id} label={l} />)}</span>}
      <span className="mt-2.5 flex min-h-7 items-center gap-2 text-xs text-muted">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        {done && task.completedOn && <span className="whitespace-nowrap">Completed {shortDay(task.completedOn)}</span>}
        {!done && task.dueDate && (
          <span className={`inline-flex items-center gap-1 ${isOverdue(task, data.today) ? "font-semibold text-alert" : ""}`}><Icon name="clock" className="size-3.5" /> {dueText(task.dueDate, data.today)}</span>
        )}
        {(task.subtasks.length > 0 || task.comments > 0) && <span className="flex gap-3">
        {task.subtasks.length > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums"><Icon name="list" className="size-3.5" /><span className="sr-only">Subtasks done:</span> {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}</span>
        )}
        {task.comments > 0 && <span className="inline-flex items-center gap-1 tabular-nums"><Icon name="chat" className="size-3.5" /><span className="sr-only">Comments:</span> {task.comments}</span>}
        </span>}
        </span>
        {person && <Avatar name={person.name} />}
      </span>
    </button>
  );
}
