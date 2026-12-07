import { useState } from "react";
import { getStats, HISTORY_DAYS } from "../shared/stats";
import type { Task } from "../shared/types";
import { count, dueText, longDay, shortDay } from "./format";

export function Dashboard({ tasks, today, onOpen }: { tasks: Task[]; today: string; onOpen: (task: Task) => void }) {
  const stats = getStats(tasks, today);
  return (
    <div className="grid gap-4 lg:grid-cols-6">
      <dl className="card grid grid-cols-2 sm:grid-cols-4 lg:col-span-6">
        <Figure label="Open tasks" value={stats.open} />
        <Figure label="Overdue" value={stats.overdue} alert={stats.overdue > 0} />
        <Figure label="Due in the next 7 days" value={stats.dueSoon} />
        <Figure label={`Completed in ${HISTORY_DAYS} days`} value={stats.completed} />
      </dl>
      <CompletedChart days={stats.completedPerDay} />
      <section className="card p-5 lg:col-span-2">
        <h2 className="font-semibold">Open tasks by person</h2>
        <ul className="mt-5 space-y-4">
          {stats.openByPerson.map(({ person, count: n }) => (
            <li key={person ?? "none"} className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-sm">
              <span>{person ?? "Not assigned"}</span>
              <span className="flex items-center gap-2">
                <span className="h-4 rounded-r bg-accent" style={{ width: `${(n / Math.max(1, stats.openByPerson[0]!.count)) * 80}%` }} />
                <span className="font-semibold tabular-nums">{n}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card p-5 lg:col-span-6">
        <h2 className="font-semibold">Needs attention</h2>
        <p className="mt-0.5 text-sm text-muted">Overdue tasks, and high priority tasks due in the next 7 days.</p>
        {stats.attention.length === 0 ? (
          <p className="mt-4 text-sm">Nothing is overdue and no high priority task is due this week.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {stats.attention.map((task) => (
              <li key={task.id}>
                <button onClick={() => onOpen(task)} className="flex min-h-12 w-full flex-wrap items-center gap-x-6 gap-y-0.5 py-2 text-left text-sm hover:text-accent">
                  <span className="min-w-0 flex-1 basis-60 font-semibold break-words">{task.title}</span>
                  <span className="text-muted sm:w-28">{task.assignee ?? "Not assigned"}</span>
                  <span className={`sm:w-32 sm:text-right ${task.dueDate! < today ? "font-semibold text-alert" : "text-muted"}`}>{dueText(task.dueDate!, today)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const Figure = ({ label, value, alert }: { label: string; value: number; alert?: boolean }) => (
  <div className="flex flex-col-reverse justify-end p-5">
    <dt className="mt-1 text-sm text-muted">{label}</dt>
    <dd className={`text-4xl font-semibold tracking-tight ${alert ? "text-alert" : ""}`}>{value}</dd>
  </div>
);

function CompletedChart({ days }: { days: { day: string; count: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(2, ...days.map((d) => d.count));
  const ticks = [max, Math.round(max / 2), 0].filter((t, i, all) => all.indexOf(t) === i);

  return (
    <section className="card p-5 lg:col-span-4">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-semibold">Tasks completed each day</h2>
        <button onClick={() => setTable(!table)} className="-my-2 min-h-10 text-sm font-semibold text-accent hover:underline">
          {table ? "Show chart" : "Show table"}
        </button>
      </div>
      {table ? (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-muted"><th className="py-1 font-normal">Day</th><th className="py-1 text-right font-normal">Completed</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {days.map((d) => <tr key={d.day}><td className="py-1">{longDay(d.day)}</td><td className="py-1 text-right tabular-nums">{d.count}</td></tr>)}
          </tbody>
        </table>
      ) : (
        <div className="mt-6 flex gap-3">
          <div className="relative h-44 w-3 text-right text-xs text-muted tabular-nums" aria-hidden="true">
            {ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / max) * 100}%` }}>{t}</span>)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-44">
              {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / max) * 100}%` }} />)}
              <div className="absolute inset-0 flex">
                {days.map((d, i) => (
                  <button
                    key={d.day}
                    aria-label={`${longDay(d.day)}: ${count(d.count, "task")} completed`}
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                  >
                    <span className={`w-full max-w-6 rounded-t ${active === i ? "bg-accent-dark" : "bg-accent"}`} style={{ height: `${(d.count / max) * 100}%`, marginInline: 1 }} />
                    {active === i && (
                      <span className={`pointer-events-none absolute bottom-full z-10 mb-1 rounded-lg bg-ink px-3 py-2 text-left text-xs whitespace-nowrap text-white ${i < 3 ? "left-0" : i > days.length - 4 ? "right-0" : ""}`}>
                        <strong className="block text-sm">{count(d.count, "task")}</strong>
                        {longDay(d.day)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted">
              <span>{shortDay(days[0]!.day)}</span>
              <span>Today</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
