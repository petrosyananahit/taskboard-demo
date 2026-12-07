import { useState } from "react";
import { NO_FILTERS, PRIORITIES, PRIORITY_LABEL, type Filters, type ProjectData } from "../shared/types";
import { call } from "./api";
import { ErrorNote, Icon } from "./ui";

interface Props { data: ProjectData; filters: Filters; onChange: (filters: Filters) => void; onViewsChanged: () => Promise<void> }

export function FilterBar({ data, filters, onChange, onViewsChanged }: Props) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const same = (a: Filters) => JSON.stringify(a) === JSON.stringify(filters);
  const active = !same(NO_FILTERS);
  const current = data.views.find((v) => same(v.filters));

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      await onViewsChanged();
      setName(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const select = (key: keyof Filters, label: string, options: [string, string][]) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => onChange({ ...filters, [key]: e.target.value })} className={`h-10 min-w-0 rounded-lg max-sm:basis-[calc(50%-0.25rem)] sm:w-36 border bg-surface px-2 text-sm ${filters[key] ? "border-accent font-semibold" : "border-control"}`}>
      <option value="">{label}</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );

  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label="Search tasks" placeholder="Search tasks" value={filters.text} onChange={(e) => onChange({ ...filters, text: e.target.value })} className="field h-10 max-sm:basis-full sm:w-auto sm:max-w-56 sm:min-w-36 sm:flex-1" />
        {select("assignee", "Any person", [...data.members.map((m): [string, string] => [m.id, m.name]), ["none", "Not assigned"]])}
        {select("priority", "Any priority", PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]]))}
        {data.labels.length > 0 && select("label", "Any label", data.labels.map((l) => [l.id, l.name]))}
        {select("due", "Any date", [["overdue", "Overdue"], ["week", "Due in 7 days"]])}
        {active && <button onClick={() => onChange(NO_FILTERS)} className="btn px-2 text-accent hover:underline">Clear</button>}
        {active && !current && name === null && <button onClick={() => setName("")} className="btn px-2 text-accent hover:underline">Save view</button>}
        {name !== null && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => call("POST", `/projects/${data.project.id}/views`, { name, filters }));
            }}
          >
            <input autoFocus aria-label="Name of the view" placeholder="Name of the view" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="field h-10 w-44" />
            <button className="btn-main">Save</button>
            <button type="button" onClick={() => setName(null)} className="btn px-2 text-muted">Cancel</button>
          </form>
        )}
      </div>
      {data.views.length > 0 && (
        <ul aria-label="Saved views" className="flex flex-wrap gap-2">
          {data.views.map((view) => (
            <li key={view.id} className={`inline-flex h-9 items-center rounded-full border text-sm ${view === current ? "border-accent bg-accent-soft font-semibold" : "border-line bg-surface"}`}>
              <button onClick={() => onChange(view === current ? NO_FILTERS : view.filters)} aria-pressed={view === current} className="h-full pl-3.5">{view.name}</button>
              <button aria-label={`Delete the view ${view.name}`} onClick={() => void run(() => call("DELETE", `/projects/${data.project.id}/views/${view.id}`))} className="grid h-full w-8 place-items-center text-muted hover:text-ink">
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
