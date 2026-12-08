import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { addDays, daysBetween } from "../shared/dates";
import { canEdit, reschedule, taskKey } from "../shared/rules";
import type { ProjectData, Task } from "../shared/types";
import { isWeekend, longDay, monthName, shortDay } from "./format";
import type { ProjectApi } from "./useProject";

const DAY = 30;
const ROW = 44;

type Drag = { id: string; edge: "move" | "end"; x: number; days: number };

export function Timeline({ api, data, onOpen }: { api: ProjectApi; data: ProjectData; onOpen: (id: string) => void }) {
  const { today } = data;
  const editable = canEdit(data.role);
  const [showDone, setShowDone] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragged = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);

  const startOf = (t: Task) => t.startDate ?? t.dueDate!;
  const endOf = (t: Task) => t.dueDate ?? t.startDate!;
  const dated = data.tasks.filter((t) => (t.startDate || t.dueDate) && (showDone || t.status !== "done"));
  // The order stays the same while a bar is being dragged.
  const rows = [...dated].sort((a, b) => startOf(a).localeCompare(startOf(b)) || a.number - b.number);
  const undated = data.tasks.filter((t) => !t.startDate && !t.dueDate && t.status !== "done");

  const newDates = (t: Task, edge: Drag["edge"], days: number): [string, string] =>
    edge === "move" ? [addDays(startOf(t), days), addDays(endOf(t), days)] : [startOf(t), addDays(endOf(t), Math.max(days, daysBetween(endOf(t), startOf(t))))];
  // The same rule as on the server, so the preview shows exactly what will be saved.
  const preview = useMemo(() => {
    const task = drag && drag.days !== 0 && data.tasks.find((t) => t.id === drag.id);
    return task ? reschedule(data.tasks, task.id, ...newDates(task, drag.edge, drag.days)) : [];
  }, [drag, data.tasks]);
  const shown = (t: Task) => preview.find((p) => p.id === t.id) ?? t;

  const first = addDays(rows.reduce((min, t) => (startOf(t) < min ? startOf(t) : min), today), -3);
  const last = addDays(rows.reduce((max, t) => (endOf(shown(t)) > max ? endOf(shown(t)) : max), today), 21);
  const days = Array.from({ length: Math.min(400, daysBetween(first, last) + 1) }, (_, i) => addDays(first, i));
  const x = (day: string) => daysBetween(first, day) * DAY;
  const months = days.filter((d, i) => i === 0 || d.endsWith("-01"));

  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, x(today) - DAY * 3);
  }, [showDone]);

  const save = (task: Task, edge: Drag["edge"], amount: number) => {
    const dates = newDates(task, edge, amount);
    const changed = reschedule(data.tasks, task.id, ...dates);
    if (changed.length) void api.setDates(task.id, ...dates, changed);
  };
  const down = (e: PointerEvent, task: Task, edge: Drag["edge"]) => {
    dragged.current = false;
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: task.id, edge, x: e.clientX, days: 0 });
  };
  const handlers = (task: Task, edge: Drag["edge"]) => ({
    onPointerDown: (e: PointerEvent) => down(e, task, edge),
    onPointerMove: (e: PointerEvent) => {
      if (drag?.id !== task.id) return;
      const amount = Math.round((e.clientX - drag.x) / DAY);
      if (amount) dragged.current = true;
      if (amount !== drag.days) setDrag({ ...drag, days: amount });
    },
    onPointerUp: () => {
      if (drag?.id !== task.id) return;
      if (drag.days) save(task, drag.edge, drag.days);
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
  });
  const keys = (e: KeyboardEvent, task: Task) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step || !editable) return;
    e.preventDefault();
    save(task, e.shiftKey ? "end" : "move", step);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted">{editable ? "Drag a bar to move it, or its right end to change the due date. Tasks that wait for it move too." : "When each task starts and ends."}</p>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="size-4 accent-accent" /> Show finished tasks</label>
      </div>

      {rows.length === 0 ? <p className="card p-8 text-center text-sm text-muted">No open task has a date yet. Open a task and set its start and due dates.</p> : (
        <div ref={scroller} className="card overflow-x-auto">
          <div className="relative flex w-max min-w-full">
            <div className="sticky left-0 z-20 w-32 shrink-0 border-r border-line bg-surface sm:w-64">
              <div className="h-14 border-b border-line" />
              {rows.map((t) => (
                <button key={t.id} onClick={() => onOpen(t.id)} style={{ height: ROW }} className="block w-full truncate px-3 text-left text-sm hover:text-accent" title={t.title}>
                  <span className="mr-1 inline-block min-w-11 text-xs text-muted tabular-nums max-sm:hidden">{taskKey(data.project.key, t)}</span>{t.title}
                </button>
              ))}
            </div>

            <div className="relative" style={{ width: days.length * DAY }}>
              <div className="relative h-14 border-b border-line text-xs text-muted">
                {/* The name stays in view while its month is scrolled. */}
                {months.map((d, i) => {
                  const width = (months[i + 1] ? x(months[i + 1]!) : days.length * DAY) - x(d);
                  // One to three days are too narrow for the name.
                  return width >= DAY * 4 && (
                    <div key={d} className="absolute top-2" style={{ left: x(d), width }}>
                      <span className="sticky left-32 inline-block max-w-full overflow-hidden px-1.5 font-semibold whitespace-nowrap text-ink sm:left-64">{monthName(d)}</span>
                    </div>
                  );
                })}
                {days.map((d) => <span key={d} className={`absolute bottom-1 grid size-6 place-items-center rounded-full tabular-nums ${d === today ? "bg-accent font-semibold text-on-fill" : ""}`} style={{ left: x(d) + (DAY - 24) / 2 }}>{Number(d.slice(8))}</span>)}
              </div>
              <div className="relative" style={{ height: rows.length * ROW }}>
                {days.filter(isWeekend).map((d) => <div key={d} className="absolute inset-y-0 bg-page" style={{ left: x(d), width: DAY }} />)}
                <div className="absolute inset-y-0 w-px bg-accent" style={{ left: x(today) + DAY / 2 }} />
                <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
                  {rows.flatMap((t, row) =>
                    t.blockedBy.map((id) => {
                      const from = rows.findIndex((r) => r.id === id);
                      if (from === -1) return null;
                      const x1 = x(endOf(shown(rows[from]!))) + DAY - 3;
                      const x2 = x(startOf(shown(t))) + 3;
                      const [y1, y2] = [from * ROW + ROW / 2, row * ROW + ROW / 2];
                      const bend = Math.max(x1 + 8, x2 - 10);
                      return <path key={`${id}${t.id}`} d={x2 - x1 >= 12 ? `M${x1} ${y1}H${bend}V${y2}H${x2}` : `M${x1} ${y1}h8V${(y1 + y2) / 2}H${x2 - 10}V${y2}H${x2}`} fill="none" stroke="var(--color-control)" strokeWidth="1.5" />;
                    }),
                  )}
                </svg>
                {rows.map((t, row) => {
                  const now = shown(t);
                  const width = (daysBetween(startOf(now), endOf(now)) + 1) * DAY - 6;
                  const late = t.status !== "done" && endOf(now) < today;
                  const moving = preview.some((p) => p.id === t.id);
                  return (
                    <div key={t.id} className="absolute" style={{ top: row * ROW + 9, left: x(startOf(now)) + 3, width, height: ROW - 18 }}>
                      <button
                        {...handlers(t, "move")}
                        onClick={() => !dragged.current && onOpen(t.id)}
                        onKeyDown={(e) => keys(e, t)}
                        aria-label={`${t.title}, ${longDay(startOf(now))} to ${longDay(endOf(now))}${late ? ", overdue" : ""}${editable ? ". Arrow keys move it, Shift and arrow keys change the due date." : ""}`}
                        title={`${shortDay(startOf(now))} to ${shortDay(endOf(now))}`}
                        className={`size-full touch-none rounded-md ${editable ? "cursor-grab active:cursor-grabbing" : ""} ${t.status === "done" ? "bg-control" : late ? "bg-alert" : t.status === "todo" ? "border-2 border-accent bg-accent-soft" : "bg-accent"} ${moving ? "opacity-70" : ""}`}
                      />
                      {editable && t.status !== "done" && <span {...handlers(t, "end")} className="absolute inset-y-0 -right-1.5 w-3.5 cursor-ew-resize touch-none" />}
                      {moving && <span className="pointer-events-none absolute top-1/2 left-full ml-3 -translate-y-1/2 rounded bg-ink px-2 py-0.5 text-xs whitespace-nowrap text-surface">{shortDay(startOf(now))} to {shortDay(endOf(now))}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <li className="flex items-center gap-2"><span className="h-3 w-5 rounded border-2 border-accent bg-accent-soft" /> Not started</li>
        <li className="flex items-center gap-2"><span className="h-3 w-5 rounded bg-accent" /> In progress or review</li>
        <li className="flex items-center gap-2"><span className="h-3 w-5 rounded bg-alert" /> Overdue</li>
        {showDone && <li className="flex items-center gap-2"><span className="h-3 w-5 rounded bg-control" /> Done</li>}
      </ul>

      {undated.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold">Without dates</h2>
          <ul className="mt-2 flex flex-wrap gap-2">{undated.map((t) => <li key={t.id}><button onClick={() => onOpen(t.id)} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-left text-sm hover:border-control">{t.title}</button></li>)}</ul>
        </section>
      )}
    </>
  );
}
