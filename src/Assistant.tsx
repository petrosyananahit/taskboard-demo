import { useEffect, useRef, useState } from "react";
import { LIMITS, type ChatMessage } from "../shared/types";
import { ask } from "./api";
import { Icon } from "./icons";

const IDEAS = ["What is overdue, and who is on it?", "Who has the most work right now?", "Write a short status update for the client"];

export function Assistant({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, error]);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const submit = async (question: string) => {
    const content = question.trim();
    if (!content || busy) return;
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setText("");
    setError("");
    setBusy(true);
    try {
      await ask(next, (answer) => setMessages([...next, { role: "assistant", content: answer }]));
    } catch (e) {
      // Puts the question back, so it can be sent again without typing it.
      setMessages(messages);
      setText(content);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const waiting = busy && messages.at(-1)?.role === "user";

  return (
    <aside aria-label="AI assistant" className="fixed inset-0 z-20 flex flex-col bg-surface lg:sticky lg:inset-auto lg:top-0 lg:h-dvh lg:w-96 lg:shrink-0 lg:border-l lg:border-line">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-line pr-3 pl-5">
        <h2 className="font-semibold">Ask about this project</h2>
        <button aria-label="Close the assistant" onClick={onClose} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-page hover:text-ink">
          <Icon name="close" className="size-5" />
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
        {messages.length === 0 && (
          <>
            <p className="text-sm text-muted">The assistant reads the tasks on your board, including your changes.</p>
            <ul className="space-y-2">
              {IDEAS.map((idea) => (
                <li key={idea}>
                  <button disabled={busy} onClick={() => void submit(idea)} className="min-h-11 w-full rounded-lg border border-line px-3 py-2 text-left text-sm font-semibold hover:border-control">
                    {idea}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <p key={i} className="ml-8 w-fit rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap justify-self-end">{m.content}</p>
          ) : (
            <p key={i} className="text-sm leading-relaxed break-words whitespace-pre-wrap">{m.content}</p>
          ),
        )}
        {waiting && <p className="animate-pulse text-sm text-muted">Reading the board…</p>}
        {error && <p role="alert" className="rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">{error}</p>}
        <div ref={end} />
      </div>

      <form
        className="border-t border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(text);
        }}
      >
        <label htmlFor="question" className="label">Your question</label>
        <div className="flex items-end gap-2">
          <textarea
            id="question"
            ref={input}
            rows={2}
            value={text}
            maxLength={LIMITS.chatMessage}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit(text);
              }
            }}
            className="field resize-none py-2"
          />
          <button aria-label="Send" disabled={busy || !text.trim()} className="btn-main size-11 shrink-0 px-0">
            <Icon name="send" className="size-5" />
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">AI answers can be wrong. Check important facts on the board.</p>
      </form>
    </aside>
  );
}
