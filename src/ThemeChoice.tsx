import { useSyncExternalStore } from "react";

const subscribe = (update: () => void) => {
  addEventListener("storage", update);
  return () => removeEventListener("storage", update);
};

/** Saves the choice in this browser. public/theme.js puts it on the page, also in other open tabs. */
export function ThemeChoice() {
  const theme = useSyncExternalStore(subscribe, () => localStorage.getItem("theme") ?? "");
  const choose = (value: string) => {
    if (value) localStorage.setItem("theme", value);
    else localStorage.removeItem("theme");
    // Browsers tell only the other tabs about a change.
    dispatchEvent(new StorageEvent("storage"));
  };
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      Theme
      <select value={theme} onChange={(e) => choose(e.target.value)} className="h-9 w-32 rounded-lg border border-control bg-surface">
        <option value="">Automatic</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
