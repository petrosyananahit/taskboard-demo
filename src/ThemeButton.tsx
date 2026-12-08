import { useSyncExternalStore } from "react";
import { Icon } from "./ui";

const page = document.documentElement;
const subscribe = (update: () => void) => {
  const observer = new MutationObserver(update);
  observer.observe(page, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};

/** Saves the choice in this browser. public/theme.js puts it on the page, also in other open tabs. */
export function ThemeButton() {
  const next = useSyncExternalStore(subscribe, () => page.dataset.theme) === "dark" ? "light" : "dark";
  const change = () => {
    const device = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    // Nothing is saved when the choice is the same as the device, so the page follows the device again.
    if (next === device) localStorage.removeItem("theme");
    else localStorage.setItem("theme", next);
    // Browsers tell only the other tabs about a change.
    dispatchEvent(new StorageEvent("storage"));
  };
  return <button onClick={change} aria-label={`Use the ${next} theme`} title={`Use the ${next} theme`} className="icon-btn"><Icon name={next === "dark" ? "moon" : "sun"} className="size-5" /></button>;
}
