import { useState } from "react";
import { formatMinutes } from "../shared/rules";
import { getRisks, getStats, HISTORY_DAYS } from "../shared/stats";
import type { ProjectData } from "../shared/types";
import { count, longDay, shortDay } from "./format";

export function Dashboard({ data, onOpen }: { data: ProjectData; onOpen: (id: string) => void }) {
  const stats = getStats(data.tasks, data.members, data.today);
  const risks = getRisks(data.tasks, data.today);
  return (
    <div className="grid gap-4 lg:grid-cols-6">
      <dl className="card grid grid-cols-2 sm:grid-cols-5 lg:col-span-6">
        <Figure label="Open tasks" value={stats.open} />
        <Figure label="Overdue" value={stats.overdue} alert={stats.overdue > 0} />
        <Figure label="Due in 7 days" value={stats.dueSoon} />
        <Figure label={`Completed in ${HISTORY_DAYS} days`} value={stats.completed} />
        <Figure label="Time logged" value={formatMinutes(stats.logged)} />
      </dl>
      <section className="card p-5 lg:col-span-6">
        <h2 className="font-semibold">Late, or may be late</h2>
        {risks.length === 0 ? <p className="mt-2 text-sm text-muted">Nothing looks late right now.</p> : (
          <ul className="mt-2 divide-y divide-line">
            {risks.map(({ task, reason }) => (
              <li key={task.id}>
                <button onClick={() => onOpen(task.id)} className="flex min-h-12 w-full flex-wrap items-center gap-x-6 gap-y-0.5 py-2 text-left text-sm hover:text-accent">
                  <span className="min-w-0 flex-1 basis-60 font-semibold break-words">{task.title}</span>
                  <span className={`basis-72 ${task.dueDate! < data.today ? "font-semibold text-alert" : "text-muted"}`}>{reason}</span>
                  <span className="text-muted sm:w-28">{data.members.find((m) => m.id === task.assigneeId)?.name ?? "Not assigned"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <CompletedChart days={stats.completedPerDay} />
      <section className="card p-5 lg:col-span-2">
        <h2 className="font-semibold">Open tasks by person</h2>
        {stats.openByPerson.length === 0 && <p className="mt-2 text-sm text-muted">No open tasks.</p>}
        <ul className="mt-5 space-y-4">
          {stats.openByPerson.map(({ id, name, count: n }) => (
            <li key={id ?? "none"} className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-sm">
              <span className="truncate">{name}</span>
              <span className="flex items-center gap-2">
                <span className="h-4 rounded-r bg-accent" style={{ width: `${(n / stats.openByPerson[0]!.count) * 80}%` }} />
                <span className="font-semibold tabular-nums">{n}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const Figure = ({ label, value, alert }: { label: string; value: number | string; alert?: boolean }) => (
  <div className="flex flex-col-reverse justify-end p-5">
    <dt className="mt-1 text-sm text-muted">{label}</dt>
    <dd className={`text-3xl font-semibold tracking-tight whitespace-nowrap ${alert ? "text-alert" : ""}`}>{value}</dd>
  </div>
);

function CompletedChart({ days }: { days: { day: string; count: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(2, ...days.map((d) => d.count));
  const ticks = [...new Set([max, Math.round(max / 2), 0])];
  return (
    <section className="card p-5 lg:col-span-4">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-semibold">Tasks completed each day</h2>
        <button onClick={() => setTable(!table)} className="-my-2 min-h-10 text-sm font-semibold text-accent hover:underline">{table ? "Show chart" : "Show table"}</button>
      </div>
      {table ? (
        <table className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="py-1 font-normal">Day</th><th className="py-1 text-right font-normal">Completed</th></tr></thead>
          <tbody className="divide-y divide-line">{days.map((d) => <tr key={d.day}><td className="py-1">{longDay(d.day)}</td><td className="py-1 text-right tabular-nums">{d.count}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="mt-12 flex gap-3">
          <div className="relative h-40 w-3 text-right text-xs text-muted tabular-nums" aria-hidden="true">{ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / max) * 100}%` }}>{t}</span>)}</div>
          <div className="min-w-0 flex-1">
            <div className="relative h-40">
              {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / max) * 100}%` }} />)}
              <div className="absolute inset-0 flex">
                {days.map((d, i) => (
                  <button key={d.day} aria-label={`${longDay(d.day)}: ${count(d.count, "task")} completed`} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} className="relative flex h-full min-w-0 flex-1 items-end justify-center">
                    <span className={`mx-px w-full max-w-6 rounded-t ${active === i ? "bg-accent-dark" : "bg-accent"}`} style={{ height: `${(d.count / max) * 100}%` }} />
                    {active === i && (
                      <span className={`pointer-events-none absolute bottom-full z-10 mb-1 rounded-lg bg-ink px-3 py-1.5 text-left text-xs whitespace-nowrap text-surface ${i < 3 ? "left-0" : i > days.length - 4 ? "right-0" : ""}`}>
                        <strong>{count(d.count, "task")}</strong>, {longDay(d.day)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted"><span>{shortDay(days[0]!.day)}</span><span>Today</span></div>
          </div>
        </div>
      )}
    </section>
  );
}
