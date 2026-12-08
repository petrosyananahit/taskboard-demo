import { useState, type FormEvent } from "react";
import { addDays } from "../shared/dates";
import { canEdit, formatMinutes, taskKey } from "../shared/rules";
import { getBurndown } from "../shared/stats";
import { STATUS_LABEL, type ProjectData, type Sprint, type Task } from "../shared/types";
import { call } from "./api";
import { count, longDay, shortDay } from "./format";
import { closeDialog, Dialog, DialogHeader, ErrorNote, Icon } from "./ui";
import type { ProjectApi } from "./useProject";

export function Sprints({ api, data, onOpen }: { api: ProjectApi; data: ProjectData; onOpen: (id: string) => void }) {
  const { today, sprints, tasks } = data;
  const editable = canEdit(data.role);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const current = sprints.find((s) => s.startDate <= today && s.endDate >= today);
  const future = sprints.filter((s) => s.startDate > today);
  const past = sprints.filter((s) => s.endDate < today).reverse();
  const backlog = tasks.filter((t) => !t.sprintId && t.status !== "done");

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const list = (items: Task[]) => <TaskList items={items} data={data} onOpen={onOpen} onSprint={editable ? (t, sprintId) => void run(() => api.update(t.id, { sprintId })) : undefined} />;
  const block = (sprint: Sprint, state: string) => {
    const items = tasks.filter((t) => t.sprintId === sprint.id);
    const done = items.filter((t) => t.status === "done").length;
    const planned = items.reduce((sum, t) => sum + (t.estimate ?? 0), 0);
    return (
      <section key={sprint.id} className="card p-5">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold">{sprint.name} <span className="font-normal text-muted">{state}</span></h2>
            <p className="text-sm text-muted">{shortDay(sprint.startDate)} to {shortDay(sprint.endDate)} · {done} of {count(items.length, "task")} done{planned > 0 && ` · ${formatMinutes(planned)} planned`}</p>
          </div>
          {editable && <DeleteSprint sprint={sprint} onDelete={() => void run(async () => { await call("DELETE", `/projects/${data.project.id}/sprints/${sprint.id}`); await api.load(); })} />}
        </header>
        {sprint === current && items.length > 0 && <Burndown sprint={sprint} tasks={tasks} today={today} />}
        {list(items)}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      {error && <ErrorNote>{error}</ErrorNote>}
      {current ? block(current, "now") : <p className="card p-5 text-sm text-muted">No sprint is running. A sprint is two weeks with a short list of tasks the team wants to finish.</p>}
      {future.map((s) => block(s, "next"))}
      <section className="card p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Not planned yet</h2>
            <p className="text-sm text-muted">Open tasks without a sprint.</p>
          </div>
          {editable && <button onClick={() => setCreating(true)} className="btn-quiet"><Icon name="plus" /> New sprint</button>}
        </header>
        {list(backlog)}
      </section>
      {past.map((s) => block(s, "finished"))}
      {creating && <NewSprint api={api} data={data} onClose={() => setCreating(false)} />}
    </div>
  );
}

function DeleteSprint({ sprint, onDelete }: { sprint: Sprint; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return <button onClick={() => (sure ? onDelete() : setSure(true))} onBlur={() => setSure(false)} aria-label={sure ? undefined : `Delete ${sprint.name}`} className={sure ? "btn bg-alert text-on-fill" : "btn px-0 text-alert hover:underline"}>{sure ? "Delete it, keep the tasks" : "Delete"}</button>;
}

function TaskList({ items, data, onOpen, onSprint }: { items: Task[]; data: ProjectData; onOpen: (id: string) => void; onSprint?: (task: Task, sprintId: string | null) => void }) {
  if (!items.length) return <p className="mt-4 text-sm text-muted">No tasks.</p>;
  return (
    <ul className="mt-3 divide-y divide-line">
      {items.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-x-4 text-sm">
          <button onClick={() => onOpen(t.id)} className="min-h-11 min-w-0 flex-1 basis-56 py-2 text-left hover:text-accent">
            <span className="mr-1 inline-block min-w-11 text-xs text-muted tabular-nums">{taskKey(data.project.key, t)}</span>
            <span className={t.status === "done" ? "text-muted" : "font-semibold"}>{t.title}</span>
          </button>
          <span className="w-24 text-muted">{STATUS_LABEL[t.status]}</span>
          <span className="w-20 text-muted max-sm:hidden">{data.members.find((m) => m.id === t.assigneeId)?.name.split(" ")[0] ?? ""}</span>
          {onSprint && (
            <select aria-label={`Sprint for ${t.title}`} value={t.sprintId ?? ""} onChange={(e) => onSprint(t, e.target.value || null)} className="h-9 w-36 rounded-lg border border-control bg-surface px-2">
              <option value="">No sprint</option>
              {data.sprints.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </li>
      ))}
    </ul>
  );
}

function NewSprint({ api, data, onClose }: { api: ProjectApi; data: ProjectData; onClose: () => void }) {
  const [error, setError] = useState("");
  const lastEnd = data.sprints.at(-1)?.endDate;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await call("POST", `/projects/${data.project.id}/sprints`, { name: form.get("name"), startDate: form.get("start") });
      await api.load();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Dialog title="New sprint" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <DialogHeader title="New sprint" />
        <label className="label" htmlFor="sprint-name">Name</label>
        <input id="sprint-name" name="name" autoFocus defaultValue={`Sprint ${data.sprints.length + 1}`} className="field h-11" />
        <label className="label mt-4" htmlFor="sprint-start">First day</label>
        <input id="sprint-start" name="start" type="date" defaultValue={lastEnd && lastEnd >= data.today ? addDays(lastEnd, 1) : data.today} className="field h-11" />
        <p className="mt-2 text-sm text-muted">It lasts two weeks.</p>
        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
        <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={closeDialog} className="btn-quiet">Cancel</button><button className="btn-main">Create sprint</button></div>
      </form>
    </Dialog>
  );
}

function Burndown({ sprint, tasks, today }: { sprint: Sprint; tasks: Task[]; today: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const days = getBurndown(sprint, tasks, today);
  const max = Math.max(1, days[0]!.ideal);
  const [w, h] = [100, 100];
  const px = (i: number) => (i / (days.length - 1)) * w;
  const py = (n: number) => h - (n / max) * h;
  const done = days.filter((d) => d.open !== null);
  const point = active === null ? null : days[active]!;
  return (
    <figure className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <figcaption className="text-sm font-semibold">Open tasks in this sprint</figcaption>
        <div className="flex flex-wrap items-center gap-x-4 text-xs text-muted">
          <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-accent" /> Open tasks</span>
          <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-control" /> Even pace</span>
          <button onClick={() => setTable(!table)} className="min-h-10 text-sm font-semibold text-accent hover:underline">{table ? "Show chart" : "Show table"}</button>
        </div>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="py-1 font-normal">Day</th><th className="py-1 text-right font-normal">Open tasks</th><th className="py-1 text-right font-normal">Even pace</th></tr></thead>
          <tbody className="divide-y divide-line">{days.map((d) => <tr key={d.day}><td className="py-1">{longDay(d.day)}</td><td className="py-1 text-right tabular-nums">{d.open ?? ""}</td><td className="py-1 text-right tabular-nums">{d.ideal.toFixed(1)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="mt-2 flex gap-3">
          <div className="relative h-40 w-4 text-right text-xs text-muted tabular-nums" aria-hidden="true"><span className="absolute top-0 right-0 -translate-y-1/2">{max}</span><span className="absolute right-0 bottom-0 translate-y-1/2">0</span></div>
          <div className="min-w-0 flex-1">
            <div className="relative h-40 border-y border-line">
              <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
                <path d={`M0 ${py(days[0]!.ideal)}L${w} ${h}`} stroke="var(--color-control)" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" />
                <path d={done.map((d, i) => `${i ? "L" : "M"}${px(i)} ${py(d.open!)}`).join("")} stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fill="none" />
              </svg>
              {done.length > 0 && <span className="absolute size-3 -translate-1/2 rounded-full border-2 border-surface bg-accent" style={{ left: `${px(done.length - 1)}%`, top: `${py(done.at(-1)!.open!)}%` }} />}
              {point && <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${px(active!)}%` }} />}
              <div className="absolute inset-y-0 -inset-x-3 flex">
                {days.map((d, i) => (
                  <button key={d.day} aria-label={`${longDay(d.day)}: ${d.open === null ? "not yet" : count(d.open, "open task")}`} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} className="h-full min-w-0 flex-1" />
                ))}
              </div>
              {point && (
                <span className={`pointer-events-none absolute top-2 z-10 rounded-lg bg-ink px-3 py-2 text-xs whitespace-nowrap text-surface ${active! > days.length / 2 ? "-translate-x-[calc(100%+0.5rem)]" : "translate-x-2"}`} style={{ left: `${px(active!)}%` }}>
                  <strong className="block text-sm">{point.open === null ? "Not yet" : count(point.open, "open task")}</strong>
                  Even pace: {point.ideal.toFixed(1)}<br />{longDay(point.day)}
                </span>
              )}
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted"><span>{shortDay(sprint.startDate)}</span><span>{shortDay(sprint.endDate)}</span></div>
          </div>
        </div>
      )}
    </figure>
  );
}
