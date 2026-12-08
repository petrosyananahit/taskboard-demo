import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { canEdit, formatMinutes, makesCircle, openBlockers, parseMinutes, taskKey } from "../shared/rules";
import { LABEL_COLORS, LIMITS, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, STATUSES, type ProjectData, type Task, type TaskDetail, type TaskPatch } from "../shared/types";
import { call } from "./api";
import { ago, shortDay } from "./format";
import { AutoField, Avatar, closeDialog, Dialog, ErrorNote, Icon, LABEL_BG } from "./ui";
import type { ProjectApi } from "./useProject";

interface Props { api: ProjectApi; data: ProjectData; task: Task; userId: string; onOpen: (id: string) => void; onClose: () => void }

export function TaskPanel({ api, data, task, userId, onOpen, onClose }: Props) {
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const editable = canEdit(data.role);
  const key = taskKey(data.project.key, task);

  // The task object is replaced on every change, also by others, so the comments and the history stay fresh.
  useEffect(() => {
    let current = true;
    // One change replaces the task several times in a row, and one request is enough.
    const timer = setTimeout(() => {
      call<TaskDetail>("GET", `/projects/${data.project.id}/tasks/${task.id}/detail`).then((d) => current && setDetail(d), (e: Error) => current && setError(e.message));
    }, 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [data.project.id, task]);

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const save = (patch: TaskPatch) => void run(() => api.update(task.id, patch));
  const nameOf = (id: string | null) => data.members.find((m) => m.id === id)?.name ?? "Someone who left";

  return (
    <Dialog title={`${key}: ${task.title}`} side onClose={onClose}>
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-surface py-2 pr-3 pl-5">
          <span className="text-sm text-muted tabular-nums">{key}</span>
          <span className="flex items-center gap-1">
            {editable && (
              <button onClick={() => (confirming ? void run(() => api.remove(task.id)).then((ok) => ok && onClose()) : setConfirming(true))} onBlur={() => setConfirming(false)} className={confirming ? "btn bg-alert text-on-fill" : "btn-danger"}>
                {confirming ? "Yes, delete it" : "Delete"}
              </button>
            )}
            <button aria-label="Close" onClick={closeDialog} className="icon-btn -mr-1.5"><Icon name="close" className="size-5" /></button>
          </span>
        </header>

        <div className="space-y-6 p-5">
          {error && <ErrorNote>{error}</ErrorNote>}
          <div>
            <AutoField aria-label="Title" value={task.title} readOnly={!editable} maxLength={LIMITS.title} onSave={(title) => (title ? save({ title }) : setError("Enter the title."))} className="-mx-2 w-[calc(100%+1rem)] rounded-lg px-2 py-1 text-xl font-semibold" />
            <AutoField aria-label="Description" multiline rows={task.description ? 5 : 2} value={task.description} readOnly={!editable} maxLength={LIMITS.description} placeholder={editable ? "Add a description" : "No description"} onSave={(description) => save({ description })} className="-mx-2 mt-1 field-sizing-content w-[calc(100%+1rem)] rounded-lg px-2 py-1.5 text-base sm:text-sm" />
          </div>

          <fieldset disabled={!editable} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Select label="Status" value={task.status} onChange={(v) => save({ status: v as Task["status"] })} options={STATUSES.map((s) => [s, STATUS_LABEL[s]])} />
            <Select label="Priority" value={task.priority} onChange={(v) => save({ priority: v as Task["priority"] })} options={PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]])} />
            <Select label="Person" value={task.assigneeId ?? ""} onChange={(v) => save({ assigneeId: v || null })} options={[["", "Not assigned"], ...data.members.map((m): [string, string] => [m.id, m.name])]} />
            <DateField label="Start date" value={task.startDate} onSave={(startDate) => save({ startDate })} />
            <DateField label="Due date" value={task.dueDate} onSave={(dueDate) => save({ dueDate })} />
            <Select label="Sprint" value={task.sprintId ?? ""} onChange={(v) => save({ sprintId: v || null })} options={[["", "No sprint"], ...data.sprints.map((s): [string, string] => [s.id, s.name])]} />
          </fieldset>

          <Labels data={data} task={task} editable={editable} save={save} run={run} reload={api.load} />
          <Blockers data={data} task={task} editable={editable} save={save} onOpen={onOpen} />
          <Subtasks api={api} task={task} editable={editable} run={run} />
          <Time api={api} data={data} task={task} detail={detail} editable={editable} userId={userId} save={save} run={run} setError={setError} nameOf={nameOf} />
          <Comments api={api} data={data} task={task} detail={detail} userId={userId} run={run} nameOf={nameOf} />

          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">History <Icon name="down" className="size-4 text-muted transition-transform group-open:rotate-180" /></summary>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {detail?.history.map(({ id, userId: who, byAi, change, at }) => (
                <li key={id}>
                  <span className="text-ink">{nameOf(who)}</span>
                  {byAi && " (suggested by AI)"}{" "}
                  {change.field === "created" ? "created the task" : change.field === "description" ? "changed the description" : <>changed the {change.field} from “{shown(change.field, change.from)}” to “{shown(change.field, change.to)}”</>}
                  , {ago(at)}
                </li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </Dialog>
  );
}

const Section = ({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) => (
  <section>
    <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold">{title} {extra && <span className="font-normal text-muted">{extra}</span>}</h3>
    {children}
  </section>
);

const Select = ({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) => (
  <label className="min-w-0 text-xs text-muted">
    {label}
    <select value={value} onChange={(e) => onChange(e.target.value)} className="field mt-1 h-10 px-2 disabled:border-line">
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  </label>
);

/** Saves when you leave the field, because a date being typed is not finished yet. */
function DateField({ label, value, onSave }: { label: string; value: string | null; onSave: (value: string | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="min-w-0 text-xs text-muted">
      {label}
      <input type="date" value={draft ?? value ?? ""} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== null && draft !== (value ?? "")) onSave(draft || null); setDraft(null); }} className="field mt-1 h-10 px-2 disabled:border-line" />
    </label>
  );
}

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

function Labels({ data, task, editable, save, run, reload }: { data: ProjectData; task: Task; editable: boolean; save: (p: TaskPatch) => void; run: Run; reload: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      const { id } = await call<{ id: string }>("POST", `/projects/${data.project.id}/labels`, { name: form.get("name"), color: form.get("color") });
      await reload();
      save({ labelIds: [...task.labelIds, id] });
    }).then((ok) => ok && setAdding(false));
  };
  const shown = editable ? data.labels : data.labels.filter((l) => task.labelIds.includes(l.id));
  return (
    <Section title="Labels">
      <div className="flex flex-wrap gap-2">
        {shown.map((label) => {
          const on = task.labelIds.includes(label.id);
          return (
            <button key={label.id} disabled={!editable} aria-pressed={on} onClick={() => save({ labelIds: on ? task.labelIds.filter((id) => id !== label.id) : [...task.labelIds, label.id] })} className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm ${on ? "border-ink font-semibold" : "border-line text-muted"}`}>
              <span className={`size-2 rounded-full ${LABEL_BG[label.color]}`} /> {label.name}
            </button>
          );
        })}
        {!shown.length && !editable && <p className="text-sm text-muted">No labels.</p>}
        {editable && !adding && <button onClick={() => setAdding(true)} className="inline-flex h-8 items-center gap-1 text-sm font-semibold text-accent hover:underline"><Icon name="plus" className="size-3.5" /> New label</button>}
      </div>
      {adding && (
        <form onSubmit={add} className="mt-2 flex flex-wrap gap-2">
          <input name="name" autoFocus aria-label="Label name" placeholder="Label name" maxLength={30} className="field h-10 w-40" />
          <select name="color" aria-label="Colour" className="field h-10 w-28 px-2">{LABEL_COLORS.map((c) => <option key={c} value={c}>{c[0]!.toUpperCase() + c.slice(1)}</option>)}</select>
          <button className="btn-main">Add</button>
          <button type="button" onClick={() => setAdding(false)} className="btn px-2 text-muted">Cancel</button>
        </form>
      )}
    </Section>
  );
}

function Blockers({ data, task, editable, save, onOpen }: { data: ProjectData; task: Task; editable: boolean; save: (p: TaskPatch) => void; onOpen: (id: string) => void }) {
  const blockers = data.tasks.filter((t) => task.blockedBy.includes(t.id));
  const waiting = data.tasks.filter((t) => t.blockedBy.includes(task.id));
  const options = data.tasks.filter((t) => t.id !== task.id && t.status !== "done" && !task.blockedBy.includes(t.id) && !makesCircle(data.tasks, task.id, [t.id]));
  const open = openBlockers(task, data.tasks).length;
  const link = (t: Task) => (
    <button onClick={() => onOpen(t.id)} className="min-h-9 min-w-0 flex-1 text-left hover:text-accent">
      <span className={t.status === "done" ? "text-muted line-through" : ""}>{t.title}</span> <span className="text-muted">({STATUS_LABEL[t.status]})</span>
    </button>
  );
  if (!editable && !blockers.length && !waiting.length) return null;
  return (
    <Section title={editable || blockers.length ? "Blocked by" : "Other tasks"} extra={open > 0 && `Finish ${open === 1 ? "this task" : "these tasks"} first`}>
      <ul className="text-sm">
        {blockers.map((t) => (
          <li key={t.id} className="flex items-center gap-2">
            <Icon name={t.status === "done" ? "check" : "lock"} className="size-4 text-muted" />
            {link(t)}
            {editable && <button aria-label={`Remove ${t.title}`} onClick={() => save({ blockedBy: task.blockedBy.filter((id) => id !== t.id) })} className="grid size-9 place-items-center text-muted hover:text-ink"><Icon name="close" className="size-3.5" /></button>}
          </li>
        ))}
      </ul>
      {editable && (
        <select aria-label="Add a blocking task" value="" onChange={(e) => save({ blockedBy: [...task.blockedBy, e.target.value] })} className="field mt-1 h-10 px-2 text-muted">
          <option value="">Add a task that must be finished first</option>
          {options.map((t) => <option key={t.id} value={t.id}>{taskKey(data.project.key, t)} {t.title}</option>)}
        </select>
      )}
      {waiting.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="text-muted">Waiting for this task:</p>
          <ul>{waiting.map((t) => <li key={t.id} className="flex">{link(t)}</li>)}</ul>
        </div>
      )}
    </Section>
  );
}

function Subtasks({ api, task, editable, run }: { api: ProjectApi; task: Task; editable: boolean; run: Run }) {
  const [title, setTitle] = useState("");
  if (!editable && !task.subtasks.length) return null;
  return (
    <Section title="Subtasks" extra={task.subtasks.length > 0 && `${task.subtasks.filter((s) => s.done).length} of ${task.subtasks.length} done`}>
      <ul className="text-sm">
        {task.subtasks.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <label className="flex min-h-9 flex-1 items-center gap-2.5">
              <input type="checkbox" checked={s.done} disabled={!editable} onChange={() => void run(() => api.toggleSubtask(task, s.id, !s.done))} className="size-4 accent-accent" />
              <span className={s.done ? "text-muted line-through" : ""}>{s.title}</span>
            </label>
            {editable && <button aria-label={`Delete ${s.title}`} onClick={() => void run(() => api.onTask("DELETE", task.id, `subtasks/${s.id}`))} className="-mr-3.5 grid size-9 place-items-center text-muted hover:text-ink"><Icon name="close" className="size-3.5" /></button>}
          </li>
        ))}
      </ul>
      {editable && (
        <form
          className="mt-1 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) void run(() => api.onTask("POST", task.id, "subtasks", { title })).then((ok) => ok && setTitle(""));
          }}
        >
          <input aria-label="New subtask" placeholder="New subtask" value={title} maxLength={LIMITS.title} onChange={(e) => setTitle(e.target.value)} className="field h-10" />
          <button className="btn-quiet">Add</button>
        </form>
      )}
    </Section>
  );
}

const shown = (field: string, value: string | null) => (value === null ? "none" : field.endsWith(" date") ? shortDay(value) : value);

interface TimeProps { api: ProjectApi; data: ProjectData; task: Task; detail: TaskDetail | null; editable: boolean; userId: string; save: (p: TaskPatch) => void; run: Run; setError: (e: string) => void; nameOf: (id: string | null) => string }
function Time({ api, data, task, detail, editable, userId, save, run, setError, nameOf }: TimeProps) {
  const log = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const minutes = parseMinutes(String(values.get("time")));
    if (!minutes) return setError('Write the time like "1h 30m".');
    void run(() => api.onTask("POST", task.id, "time", { minutes, day: values.get("day") || data.today, note: values.get("note") })).then((ok) => ok && form.reset());
  };
  const part = task.estimate ? Math.min(1, task.logged / task.estimate) : 0;
  const over = task.estimate !== null && task.logged > task.estimate;
  return (
    <Section title="Time" extra={`${formatMinutes(task.logged)} logged${task.estimate ? ` of ${formatMinutes(task.estimate)} planned` : ""}`}>
      {task.estimate !== null && <div className="mb-3 h-2 rounded-full bg-accent-soft"><div className={`h-full rounded-full ${over ? "bg-alert" : "bg-accent"}`} style={{ width: `${part * 100}%` }} /></div>}
      {detail && detail.time.length > 0 && (
        <ul className="mb-2 text-sm">
          {detail.time.map((t) => (
            <li key={t.id} className="flex min-h-9 items-center gap-2">
              <span className="w-16 font-semibold tabular-nums">{formatMinutes(t.minutes)}</span>
              <span className="flex-1 text-muted">{nameOf(t.userId)}, {shortDay(t.day)}{t.note && `: ${t.note}`}</span>
              {editable && t.userId === userId && <button aria-label="Delete this time" onClick={() => void run(() => api.onTask("DELETE", task.id, `time/${t.id}`))} className="-mr-3.5 grid size-9 place-items-center text-muted hover:text-ink"><Icon name="close" className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <div className="space-y-2">
          <form onSubmit={log} className="flex flex-wrap gap-2">
            <input name="time" aria-label="Time spent" placeholder="1h 30m" className="field h-10 w-24" />
            <input name="day" type="date" aria-label="Day" defaultValue={data.today} className="field h-10 w-38 px-2" />
            <input name="note" aria-label="Note" placeholder="What did you do?" maxLength={200} className="field h-10 min-w-32 flex-1" />
            <button className="btn-quiet">Log time</button>
          </form>
          <label className="flex items-center gap-2 text-sm text-muted">
            Planned
            <AutoField value={task.estimate ? formatMinutes(task.estimate) : ""} placeholder="4h" className="field h-10 w-24" onSave={(text) => { const estimate = text ? parseMinutes(text) : null; if (text && !estimate) setError('Write the time like "4h".'); else save({ estimate }); }} />
          </label>
        </div>
      )}
    </Section>
  );
}

function Comments({ api, data, task, detail, userId, run, nameOf }: { api: ProjectApi; data: ProjectData; task: Task; detail: TaskDetail | null; userId: string; run: Run; nameOf: (id: string | null) => string }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const typed = /(?:^|\s)@([^\s@]*)$/.exec(text)?.[1];
  const people = typed === undefined ? [] : data.members.filter((m) => m.id !== userId && m.name.toLowerCase().startsWith(typed.toLowerCase())).slice(0, 5);
  const names = data.members.map((m) => m.name).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const withMentions = (value: string) => value.split(new RegExp(`(@(?:${names.join("|")}))`, "i")).map((part, i) => (i % 2 ? <strong key={i} className="text-accent">{part}</strong> : part));
  return (
    <Section title="Comments">
      <ul className="space-y-4">
        {detail?.comments.map((c) => (
          <li key={c.id} className="flex gap-3 text-sm">
            <Avatar name={nameOf(c.userId)} />
            <div className="min-w-0 flex-1">
              <p className="text-muted"><span className="font-semibold text-ink">{nameOf(c.userId)}</span> {ago(c.at)}{c.userId === userId && <> · <button onClick={() => void run(() => api.onTask("DELETE", task.id, `comments/${c.id}`))} className="underline">Delete</button></>}</p>
              <p className="mt-0.5 break-words whitespace-pre-wrap">{withMentions(c.text)}</p>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="relative mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void run(() => api.onTask("POST", task.id, "comments", { text })).then((ok) => ok && setText(""));
        }}
      >
        {people.length > 0 && (
          <ul aria-label="People" className="absolute bottom-full left-0 z-10 mb-1 w-56 rounded-lg border border-line bg-surface p-1 shadow-lg">
            {people.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { setText(text.replace(/@[^\s@]*$/, `@${p.name} `)); input.current?.focus(); }} className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-page">
                  <Avatar name={p.name} /> {p.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea ref={input} aria-label="Write a comment" placeholder="Write a comment. Use @ to mention someone." rows={3} value={text} maxLength={LIMITS.comment} onChange={(e) => setText(e.target.value)} className="field min-h-20 py-2.5" />
        <button disabled={!text.trim()} className="btn-main mt-2">Comment</button>
      </form>
    </Section>
  );
}
