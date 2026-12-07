import { useSyncExternalStore } from "react";

const subscribe = (update: () => void) => {
  addEventListener("popstate", update);
  return () => removeEventListener("popstate", update);
};

export function go(path: string, replace = false) {
  if (path === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"](null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}

/** The address split into parts, plus the open task: /p/<project>/<view>?task=<id> */
export function useRoute() {
  const href = useSyncExternalStore(subscribe, () => location.pathname + location.search);
  const url = new URL(href, location.origin);
  return { parts: url.pathname.split("/").filter(Boolean), task: url.searchParams.get("task"), error: url.searchParams.get("error") };
}
