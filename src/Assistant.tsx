import { useEffect, useRef, useState } from "react";
import { canEdit, taskKey } from "../shared/rules";
import { LIMITS, type AiAnswer, type ChatMessage, type ProjectData, type Proposal, type Task } from "../shared/types";
import { call } from "./api";
import { shortDay } from "./format";
import { ErrorNote, Icon } from "./ui";
import type { ProjectApi } from "./useProject";

type Entry = { role: "user"; content: string } | { role: "assistant"; content: string; answer: AiAnswer; saved?: string };

export function Assistant({ api, data, onClose }: { api: ProjectApi; data: ProjectData; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const editable = canEdit(data.role);
  const ideas = ["What may be late, and why?", "Write a weekly report for the client", ...(editable ? ["Plan a loyalty program as tasks with subtasks", "Move the overdue tasks to the end of this week"] : [])];

  useEffect(() => {
    // Newer browsers return a promise here, and an effect must not return it.
    void end.current?.scrollIntoView({ block: "nearest" });
  }, [entries, error, busy]);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const submit = async (question: string) => {
    const content = question.trim();
    if (!content || busy) return;
    const before = entries;
    const next: Entry[] = [...entries, { role: "user", content }];
    setEntries(next);
    setText("");
    setError("");
    setBusy(true);
    try {
      const messages = next.map(({ role, content }): ChatMessage => ({ role, content }));
      const answer = await call<AiAnswer>("POST", `/projects/${data.project.id}/ai`, { messages });
      setEntries([...next, { role: "assistant", content: answer.reply, answer }]);
    } catch (e) {
      // Puts the question back, so it can be sent again without typing it.
      setEntries(before);
      setText(content);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const markSaved = (index: number, saved: string) => setEntries((all) => all.map((e, i) => (i === index && e.role === "assistant" ? { ...e, saved } : e)));

  return (
    <aside aria-label="AI assistant" className="fixed inset-0 z-20 flex flex-col bg-surface xl:sticky xl:inset-auto xl:top-0 xl:h-dvh xl:w-96 xl:shrink-0 xl:border-l xl:border-line">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-line pr-3.5 pl-5">
        <h2 className="font-semibold">Ask about this project</h2>
        <button aria-label="Close the assistant" onClick={onClose} className="icon-btn"><Icon name="close" className="size-5" /></button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
        {entries.length === 0 && (
          <>
            <p className="text-sm text-muted">The assistant reads the tasks of this project. {editable && "It can suggest new tasks and changes. Nothing is saved until you approve it."}</p>
            <ul className="space-y-2">
              {ideas.map((idea) => <li key={idea}><button disabled={busy} onClick={() => void submit(idea)} className="min-h-11 w-full rounded-lg border border-line px-3 py-2 text-left text-sm font-semibold hover:border-control">{idea}</button></li>)}
            </ul>
          </>
        )}
        {entries.map((e, i) =>
          e.role === "user" ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap">{e.content}</p>
          ) : (
            <div key={i} className="space-y-3">
              <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{e.content}</p>
              {e.answer.proposals.length > 0 ? <Proposals api={api} data={data} answer={e.answer} saved={e.saved} onSaved={(saved) => markSaved(i, saved)} /> : <Copy text={e.content} />}
              {e.answer.skipped.length > 0 && <p className="text-xs text-muted">Left out: {e.answer.skipped.join(" ")}</p>}
            </div>
          ),
        )}
        {busy && <p className="animate-pulse text-sm text-muted">Reading the project…</p>}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div ref={end} />
      </div>

      <form className="border-t border-line p-5" onSubmit={(e) => { e.preventDefault(); void submit(text); }}>
        <label htmlFor="question" className="label">Your question</label>
        <div className="flex items-end gap-2">
          <textarea id="question" ref={input} rows={1} value={text} maxLength={LIMITS.question} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(text); } }} className="field max-h-40 min-h-11 py-2.5" />
          <button aria-label="Send" disabled={busy || !text.trim()} className="btn-main size-11 shrink-0 px-0"><Icon name="send" className="size-5" /></button>
        </div>
        <p className="mt-2 text-xs text-muted">AI answers can be wrong. Check important facts.</p>
      </form>
    </aside>
  );
}

/** "due date: 2026-12-05" becomes "Due date: 5 Dec". */
const readable = (line: string) => {
  const text = /^(start|due) date:/.test(line) ? line.replace(/\d{4}-\d{2}-\d{2}/g, shortDay) : line;
  return text[0]!.toUpperCase() + text.slice(1);
};

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return <button onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => undefined)} className="min-h-8 text-sm font-semibold text-accent hover:underline">{copied ? "Copied" : "Copy text"}</button>;
}

function Proposals({ api, data, answer, saved, onSaved }: { api: ProjectApi; data: ProjectData; answer: AiAnswer; saved?: string; onSaved: (text: string) => void }) {
  const [chosen, setChosen] = useState(() => answer.proposals.map(() => true));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const number = chosen.filter(Boolean).length;
  const title = (p: Proposal) => {
    if (p.kind === "create") return `New: ${p.input.title}`;
    const task = data.tasks.find((t) => t.id === p.taskId);
    return task ? `${taskKey(data.project.key, task)} ${task.title}` : "Deleted task";
  };
  const apply = async () => {
    setBusy(true);
    setError("");
    try {
      api.put(await call<Task[]>("POST", `/projects/${data.project.id}/ai/apply`, { proposals: answer.proposals.filter((_, i) => chosen[i]) }));
      onSaved(number === 1 ? "1 change saved." : `${number} changes saved.`);
    } catch (e) {
      setError(`Nothing was saved. ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-line">
      <ul className="divide-y divide-line">
        {answer.proposals.map((p, i) => (
          <li key={i}>
            <label className="flex gap-3 p-3 text-sm">
              <input type="checkbox" checked={chosen[i]} disabled={Boolean(saved)} onChange={() => setChosen(chosen.map((c, n) => (n === i ? !c : c)))} className="mt-0.5 size-4 shrink-0 accent-accent" />
              <span className="min-w-0 break-words">
                <span className="font-semibold">{title(p)}</span>
                {p.lines.map((line, n) => <span key={n} className="block text-muted">{readable(line)}</span>)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-line p-3">
        {error && <ErrorNote>{error}</ErrorNote>}
        {saved ? <p className="flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="check" /> {saved}</p> : <button disabled={busy || number === 0} onClick={() => void apply()} className="btn-main">{number === 1 ? "Save 1 change" : `Save ${number} changes`}</button>}
      </div>
    </div>
  );
}
