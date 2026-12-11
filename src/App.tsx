import { useCallback, useEffect, useState, type ReactNode } from "react";
import { canEdit } from "../shared/rules";
import { NO_FILTERS, type Filters, type Session, type Status } from "../shared/types";
import { call } from "./api";
import { Assistant } from "./Assistant";
import { Board } from "./Board";
import { Dashboard } from "./Dashboard";
import { NewTask } from "./NewTask";
import { Notifications } from "./Notifications";
import { QuickSearch, SEARCH_KEYS } from "./QuickSearch";
import { go, useRoute } from "./router";
import { Sprints } from "./Sprints";
import { Join, Start } from "./Start";
import { TaskPanel } from "./TaskPanel";
import { TeamPage } from "./TeamPage";
import { switchTheme, ThemeButton } from "./ThemeButton";
import { Timeline } from "./Timeline";
import { Avatar, ErrorNote, Icon } from "./ui";
import { useProject } from "./useProject";

const VIEWS = [["board", "Board"], ["timeline", "Timeline"], ["sprints", "Sprints"], ["dashboard", "Dashboard"]] as const;

/** Single-key shortcuts must not fire while someone types, or while a window is open. */
const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

function useShortcuts(keys: Record<string, (() => void) | undefined>, toggleSearch: () => void) {
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        return toggleSearch();
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.isComposing || typing(e.target) || document.querySelector("dialog[open]")) return;
      const run = keys[e.key.toLowerCase()];
      if (!run) return;
      e.preventDefault();
      run();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  });
}

export function App() {
  const route = useRoute();
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setSession(await call<Session>("GET", "/me"));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void reload(), [reload]);

  const [page, id = "", view = "board"] = route.parts;
  const first = session?.teams.flatMap((t) => t.projects)[0];
  const home = Boolean(session?.user) && page !== "p" && page !== "team" && page !== "join";
  const target = home ? (first ? `/p/${first.id}/board` : session?.teams[0] ? `/team/${session.teams[0].id}` : null) : null;
  useEffect(() => {
    if (target) go(target, true);
  }, [target]);

  if (!session) return <div className="mx-auto max-w-md p-8 text-center text-sm text-muted">{error ? <ErrorNote action={{ label: "Try again", run: () => void reload() }}>{error}</ErrorNote> : "Loading…"}</div>;
  if (page === "join") return <Join token={id} session={session} reload={reload} />;
  if (!session.user || !session.teams.length) return <Start session={session} reload={reload} googleFailed={route.error === "google"} />;

  const team = page === "team" ? session.teams.find((t) => t.id === id) : undefined;
  return (
    <Shell session={session} current={id} reload={reload}>
      {(menu) =>
        page === "p" ? <Workspace key={id} id={id} view={view} taskId={route.task} session={session} reloadSession={reload} menu={menu} />
        : team ? <div className="min-w-0 flex-1"><header className="flex h-16 items-center border-b border-line bg-surface px-4 lg:hidden">{menu}</header><TeamPage key={team.id} team={team} userId={session.user!.id} reload={reload} /></div>
        : page === "team" ? <div className="p-6"><ErrorNote action={{ label: "Go to my projects", run: () => go("/") }}>This team does not exist, or you are not in it.</ErrorNote></div>
        : null
      }
    </Shell>
  );
}

function Shell({ session, current, reload, children }: { session: Session; current: string; reload: () => Promise<void>; children: (menu: ReactNode) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const link = (path: string, active: boolean, text: string) => (
    <a href={path} aria-current={active ? "page" : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); setOpen(false); go(path); }} className={`flex min-h-10 items-center rounded-lg px-3 py-1.5 text-sm ${active ? "bg-accent-soft font-semibold text-accent-dark" : "hover:bg-page"}`}>{text}</a>
  );
  return (
    <div className="flex min-h-dvh">
      {open && <button aria-label="Close the menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-shade lg:hidden" />}
      <nav aria-label="Projects" className={`z-40 flex h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface max-lg:fixed max-lg:inset-y-0 max-lg:left-0 lg:sticky lg:top-0 ${open ? "" : "max-lg:hidden"}`}>
        <p className="flex h-16 shrink-0 items-center gap-2.5 px-5 font-semibold"><img src="/favicon.svg" alt="" className="size-7" /> Taskboard</p>
        <div className="flex-1 space-y-6 overflow-y-auto px-2 py-2">
          {session.teams.map((team) => (
            <section key={team.id}>
              <h2 className="px-3 pb-1 text-xs text-muted">{team.name}</h2>
              {team.projects.map((p) => <div key={p.id}>{link(`/p/${p.id}/board`, p.id === current, p.name)}</div>)}
              {link(`/team/${team.id}`, team.id === current, "Team and invites")}
            </section>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-line py-3 pr-3 pl-5 text-sm">
          <Avatar name={session.user!.name} /> <span className="min-w-0 flex-1 truncate">{session.user!.name}</span>
          <ThemeButton />
          <button onClick={() => void call("POST", "/sign-out").then(reload, reload).then(() => go("/"))} className="min-h-10 px-2 text-muted hover:text-ink">Sign out</button>
        </div>
      </nav>
      <div className="flex min-w-0 flex-1">{children(<button aria-label="Open the menu" onClick={() => setOpen(true)} className="icon-btn -ml-2 lg:hidden"><Icon name="menu" className="size-5" /></button>)}</div>
    </div>
  );
}

interface WorkspaceProps { id: string; view: string; taskId: string | null; session: Session; reloadSession: () => Promise<void>; menu: ReactNode }
function Workspace({ id, view, taskId, session, reloadSession, menu }: WorkspaceProps) {
  const [signal, setSignal] = useState(0);
  const api = useProject(id, () => setSignal((n) => n + 1));
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [adding, setAdding] = useState<Status | null>(null);
  const [chat, setChat] = useState(false);
  const [search, setSearch] = useState(false);
  const { data } = api;
  const openTask = (task: string) => go(`/p/${id}/${view}?task=${task}`);
  const closeTask = () => go(`/p/${id}/${view}`);
  const task = data?.tasks.find((t) => t.id === taskId);
  const addTask = data && canEdit(data.role) ? () => setAdding("todo") : undefined;
  useShortcuts(
    { "/": () => setSearch(true), n: addTask, ...Object.fromEntries(VIEWS.map(([name], i) => [String(i + 1), () => go(`/p/${id}/${name}`)])) },
    () => data && setSearch((open) => !open),
  );

  if (api.lost) return <div className="flex-1 p-6"><ErrorNote action={{ label: "Go to my projects", run: () => void reloadSession().then(() => go("/")) }}>{api.error}</ErrorNote></div>;
  if (!data) return <div className="flex-1 p-6 text-center text-sm text-muted">{api.error ? <ErrorNote action={{ label: "Try again", run: () => void api.load() }}>{api.error}</ErrorNote> : "Loading the project…"}</div>;

  const others = data.members.filter((m) => api.online.includes(m.id) && m.id !== session.user!.id);
  return (
    <>
      <div className="min-w-0 flex-1">
        <header className="border-b border-line bg-surface px-4 sm:px-6">
          <div className="flex min-h-16 items-center gap-2 pt-4 pb-1">
            {menu}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-semibold tracking-tight">{data.project.name}</h1>
              <p className="truncate text-sm text-muted max-sm:hidden">{data.project.goal}</p>
            </div>
            {others.length > 0 && <div aria-label="Online now" role="group" className="flex gap-1">{others.slice(0, 4).map((m) => <Avatar key={m.id} name={m.name} online />)}{others.length > 4 && <span className="self-center text-xs text-muted">+{others.length - 4}</span>}</div>}
            <button onClick={() => setSearch(true)} aria-label="Search" aria-keyshortcuts="Meta+K Control+K /" title={`Search (${SEARCH_KEYS})`} className="btn-quiet font-normal text-muted max-sm:px-3 sm:w-44 sm:justify-start lg:w-56">
              <Icon name="search" /> <span className="flex-1 text-left max-sm:hidden">Search</span> <kbd className="rounded border border-line px-1 font-sans text-xs max-sm:hidden">{SEARCH_KEYS}</kbd>
            </button>
            <Notifications signal={signal} />
            <button onClick={() => setChat(!chat)} aria-expanded={chat} aria-label="Ask AI" className="btn-quiet max-sm:px-3"><Icon name="spark" /> <span className="max-sm:hidden">Ask AI</span></button>
            {canEdit(data.role) && <button onClick={() => setAdding("todo")} aria-label="Add task" className="btn-main max-sm:px-3"><Icon name="plus" /> <span className="max-sm:hidden">Add task</span></button>}
          </div>
          <nav aria-label="Views" className="-mb-px flex gap-5">
            {VIEWS.map(([name, label]) => (
              <a key={name} href={`/p/${id}/${name}`} aria-current={view === name ? "page" : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/p/${id}/${name}`); }} className={`flex h-11 items-center border-b-2 text-sm font-semibold ${view === name ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}>{label}</a>
            ))}
          </nav>
        </header>
        <main className="px-4 py-5 sm:px-6">
          {!api.connected && <p role="status" className="mb-4 text-sm text-muted">Live updates are paused. Connecting again…</p>}
          {api.error && <div className="sticky top-3 z-20 mb-4 rounded-lg shadow-lg"><ErrorNote action={{ label: "Dismiss", run: api.clearError }}>{api.error}</ErrorNote></div>}
          {view === "timeline" ? <Timeline api={api} data={data} onOpen={openTask} />
            : view === "sprints" ? <Sprints api={api} data={data} onOpen={openTask} />
            : view === "dashboard" ? <Dashboard data={data} onOpen={openTask} />
            : <Board api={api} data={data} filters={filters} setFilters={setFilters} onOpen={openTask} onAdd={setAdding} />}
        </main>
      </div>
      {search && (
        <QuickSearch
          data={data}
          session={session}
          views={VIEWS}
          actions={{ openTask, go, addTask, askAi: () => setChat(true), switchTheme }}
          onClose={() => setSearch(false)}
        />
      )}
      {chat && <Assistant api={api} data={data} onClose={() => setChat(false)} />}
      {adding && <NewTask data={data} status={adding} onCreate={api.create} onClose={() => setAdding(null)} />}
      {task && <TaskPanel key={task.id} api={api} data={data} task={task} userId={session.user!.id} onOpen={openTask} onClose={closeTask} />}
    </>
  );
}
