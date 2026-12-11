import { useEffect, useId, useState, type ReactNode } from "react";
import { searchTasks, taskKey } from "../shared/rules";
import { STATUS_LABEL, type ProjectData, type Session } from "../shared/types";
import { nextTheme } from "./ThemeButton";
import { Dialog, Icon } from "./ui";

export const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);
export const SEARCH_KEYS = IS_MAC ? "⌘K" : "Ctrl K";

type IconName = Parameters<typeof Icon>[0]["name"];
interface Item { label: string; icon: IconName; hint?: ReactNode; run: () => void }
interface Group { name: string; items: Item[] }

export interface SearchActions {
  openTask: (id: string) => void;
  go: (path: string) => void;
  addTask?: () => void;
  askAi: () => void;
  switchTheme: () => void;
}

const Key = ({ children }: { children: ReactNode }) => (
  <kbd className="inline-grid h-5 min-w-5 place-items-center rounded border border-line bg-surface px-1 font-sans text-xs text-muted max-sm:hidden">{children}</kbd>
);
const words = (text: string, q: string) => q.split(/\s+/).every((w) => text.toLowerCase().includes(w));

/** One window to find a task, open a view or a project, or run an action. Arrow keys move, Enter opens, Escape closes. */
export function QuickSearch({ data, session, views, actions, onClose }: { data: ProjectData; session: Session; views: readonly (readonly [string, string])[]; actions: SearchActions; onClose: () => void }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();
  const q = text.trim().toLowerCase();
  const projectId = data.project.id;

  const commands: Item[] = [
    ...(actions.addTask ? [{ label: "Add task", icon: "plus" as const, hint: <Key>N</Key>, run: actions.addTask }] : []),
    { label: "Ask AI", icon: "spark", run: actions.askAi },
    { label: `Use the ${nextTheme()} theme`, icon: nextTheme() === "dark" ? "moon" : "sun", run: actions.switchTheme },
    { label: "Team and invites", icon: "team", run: () => actions.go(`/team/${data.teamId}`) },
  ];
  const groups: Group[] = [
    { name: "Tasks", items: searchTasks(data.tasks, q, data.project.key).map((t): Item => ({ label: t.title, icon: t.status === "done" ? "check" : "circle", hint: <><span className="tabular-nums">{taskKey(data.project.key, t)}</span><span className="max-sm:hidden">· {STATUS_LABEL[t.status]}</span></>, run: () => actions.openTask(t.id) })) },
    { name: "Go to", items: views.map(([view, label], i) => ({ label, icon: "arrow" as const, hint: <Key>{i + 1}</Key>, run: () => actions.go(`/p/${projectId}/${view}`) })).filter((v) => !q || words(v.label, q)) },
    {
      name: "Projects",
      items: session.teams.flatMap((team) => team.projects.filter((p) => p.id !== projectId).map((p) => ({ label: p.name, icon: "folder" as const, hint: team.name, run: () => actions.go(`/p/${p.id}/board`) }))).filter((p) => !q || words(`${p.label} ${p.hint}`, q)),
    },
    { name: "Actions", items: commands.filter((c) => !q || words(c.label, q)) },
  ].filter((g) => g.items.length > 0);
  const items = groups.flatMap((g) => g.items);
  const current = Math.min(active, items.length - 1);
  const optionId = (i: number) => `${id}-${i}`;

  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView({ block: "nearest" });
  });
  const choose = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };
  const move = (step: number) => items.length && setActive((current + step + items.length) % items.length);

  let index = -1;
  return (
    <Dialog title="Quick search" place="top" onClose={onClose}>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon name="search" className="size-5 text-muted" />
        <input
          role="combobox"
          aria-label="Search tasks, views and actions"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={items.length ? optionId(current) : undefined}
          aria-autocomplete="list"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder="Search tasks, views and actions"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              choose(items[current]);
            }
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
        />
        <Key>Esc</Key>
      </div>
      <div id={`${id}-list`} role="listbox" aria-label="Results" className="max-h-[min(26rem,calc(100dvh-10rem))] overflow-y-auto p-2">
        {groups.map((group) => (
          <div key={group.name} role="group" aria-labelledby={`${id}-${group.name}`} className="pb-1">
            <div id={`${id}-${group.name}`} role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-muted">{group.name}</div>
            {group.items.map((item) => {
              const i = ++index;
              return (
                <div
                  key={i}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === current}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => choose(item)}
                  className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ${i === current ? "bg-accent-soft text-ink" : ""}`}
                >
                  <Icon name={item.icon} className={`size-4 ${i === current ? "text-accent-dark" : "text-muted"}`} />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="flex shrink-0 items-center gap-1 text-xs text-muted">{item.hint}</span>}
                </div>
              );
            })}
          </div>
        ))}
        {items.length === 0 && <p role="status" className="px-3 py-6 text-center text-sm text-muted">Nothing found for “{text.trim()}”.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-muted max-sm:hidden">
        <span className="flex items-center gap-1"><Key>↑</Key><Key>↓</Key> move</span>
        <span className="flex items-center gap-1"><Key>Enter</Key> open</span>
        <span className="flex items-center gap-1"><Key>{SEARCH_KEYS}</Key> or <Key>/</Key> search</span>
        {actions.addTask && <span className="flex items-center gap-1"><Key>N</Key> new task</span>}
        <span className="flex items-center gap-1"><Key>1</Key>–<Key>4</Key> views</span>
      </div>
    </Dialog>
  );
}
