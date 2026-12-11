import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Label } from "../shared/types";

const paths = {
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  flag: "M6 21V4h11l-2.5 4L17 12H6",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  chat: "M4 5h16v11H10l-4 4v-4H4z",
  send: "M12 19V5M6 11l6-6 6 6",
  down: "M6 9.5l6 6 6-6",
  menu: "M4 7h16M4 12h16M4 17h16",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 21h4",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  list: "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  moon: "M20 14.2A8.3 8.3 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z",
  spark: "M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  circle: "M12 19.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15z",
  folder: "M3.5 7V18.5h17V8.5h-8.5l-2-2.5h-6.5z",
  arrow: "M5 12h14M13 6l6 6-6 6",
  team: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .7 3 2.8 3 6",
};
export const Icon = ({ name, className = "size-4" }: { name: keyof typeof paths; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
export const Avatar = ({ name, online }: { name: string; online?: boolean }) => (
  <span title={online ? `${name}, online` : name} className="relative grid size-7 shrink-0 place-items-center rounded-full bg-avatar text-[0.6875rem] font-semibold text-ink">
    <span aria-hidden="true">{initials(name)}</span>
    <span className="sr-only">{name}{online ? ", online" : ""}</span>
    {online && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface bg-accent" />}
  </span>
);

export const LABEL_BG: Record<Label["color"], string> = {
  green: "bg-label-green", blue: "bg-label-blue", amber: "bg-label-amber", rose: "bg-label-rose", violet: "bg-label-violet", slate: "bg-label-slate",
};
export const LabelChip = ({ label }: { label: Label }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-muted">
    <span className={`size-2 rounded-full ${LABEL_BG[label.color]}`} /> {label.name}
  </span>
);

export const ErrorNote = ({ children, action }: { children: ReactNode; action?: { label: string; run: () => void } }) => (
  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-alert-soft px-4 py-2.5 text-sm text-alert">
    {children}
    {action && <button type="button" onClick={action.run} className="min-h-8 font-semibold underline">{action.label}</button>}
  </div>
);

const PLACES = {
  middle: "m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-2xl bg-surface p-5 text-ink sm:p-6",
  side: "m-0 ml-auto h-dvh max-h-none w-full max-w-none bg-surface p-0 text-ink sm:w-[38rem]",
  top: "mx-auto mt-3 w-[min(36rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-surface p-0 text-ink sm:mt-[12vh]",
};

/** A window over the page. "side" slides in from the right and is full screen on phones; "top" stays still while its list changes. */
export function Dialog({ title, side, place = side ? "side" : "middle", onClose, children }: { title: string; side?: boolean; place?: keyof typeof PLACES; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={(e) => e.target === ref.current && onClose()}
      onMouseDown={(e) => e.target === ref.current && ref.current.close()}
      className={PLACES[place]}
    >
      {children}
    </dialog>
  );
}
export const closeDialog = (e: { currentTarget: Element }) => e.currentTarget.closest("dialog")?.close();

export const DialogHeader = ({ title }: { title: string }) => (
  <div className="mb-4 flex items-center justify-between">
    <h2 className="text-lg font-semibold">{title}</h2>
    <button type="button" aria-label="Close" onClick={closeDialog} className="icon-btn -mr-2"><Icon name="close" className="size-5" /></button>
  </div>
);

/** A small layer under a button. Closes with Escape or a click outside. */
export function Popover({ open, onClose, children, className = "" }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && close.current();
    const escape = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    addEventListener("pointerdown", outside);
    addEventListener("keydown", escape);
    return () => {
      removeEventListener("pointerdown", outside);
      removeEventListener("keydown", escape);
    };
  }, [open]);
  return open ? <div ref={ref} className={`absolute z-30 rounded-xl border border-line bg-surface shadow-lg ${className}`}>{children}</div> : null;
}

/** A field that saves when you leave it. Changes from others appear, but never while you are typing. */
export function AutoField({ value, onSave, multiline, ...props }: { value: string; onSave: (value: string) => void; multiline?: boolean; id?: string; "aria-label"?: string; className?: string; placeholder?: string; maxLength?: number; readOnly?: boolean; rows?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shared = {
    ...props,
    value: draft ?? value,
    onFocus: () => !props.readOnly && setDraft(value),
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      if (draft !== null && draft.trim() !== value) onSave(draft.trim());
      setDraft(null);
    },
  };
  return multiline ? <textarea {...shared} /> : <input {...shared} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}
