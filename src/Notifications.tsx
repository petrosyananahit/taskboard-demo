import { useCallback, useEffect, useState } from "react";
import type { Notification } from "../shared/types";
import { call } from "./api";
import { ago } from "./format";
import { go } from "./router";
import { Icon, Popover } from "./ui";

const TEXT = { assigned: "gave you a task", mentioned: "mentioned you", commented: "commented on your task" };

/** `signal` changes when the server says there is something new. */
export function Notifications({ signal }: { signal: number }) {
  const [list, setList] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => call<Notification[]>("GET", "/notifications").then(setList, () => undefined), []);
  useEffect(() => void load(), [load, signal]);
  const unread = list.filter((n) => !n.read).length;

  const close = () => {
    setOpen(false);
    if (unread) void call("POST", "/notifications/read").then(load, () => undefined);
  };
  return (
    <div className="relative">
      <button aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} className="icon-btn relative">
        <Icon name="bell" className="size-5" />
        {unread > 0 && <span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[0.625rem] font-semibold text-on-fill">{unread}</span>}
      </button>
      <Popover open={open} onClose={close} className="top-full right-0 mt-1 max-h-96 w-[min(22rem,calc(100vw-2rem))] overflow-y-auto max-sm:fixed max-sm:top-16 max-sm:right-4">
        <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Notifications</h2>
        {list.length === 0 && <p className="px-4 py-6 text-sm text-muted">Nothing yet. You will see here when someone mentions you or gives you a task.</p>}
        <ul className="divide-y divide-line">
          {list.map((n) => (
            <li key={n.id}>
              <button onClick={() => { close(); go(`/p/${n.projectId}/board?task=${n.taskId}`); }} className="w-full px-4 py-3 text-left text-sm hover:bg-page">
                <span className="text-muted"><span className="font-semibold text-ink">{n.actor ?? "Someone"}</span> {TEXT[n.kind]}, {ago(n.at)}{!n.read && <strong className="text-accent"> · New</strong>}</span>
                <span className="mt-0.5 block break-words">{n.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
