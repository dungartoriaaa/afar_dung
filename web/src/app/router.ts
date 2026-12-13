import { createSignal } from "solid-js";

// A tiny History API router: the phone's back gesture must close sheets and leave
// threads the way people expect, without pulling in a routing library.
export type Route =
  | { name: "pair" }
  | { name: "home" }
  | { name: "thread"; sessionId: string }
  /** A new session's empty thread, before its first prompt starts it (ui/home/draft.ts holds its folder). */
  | { name: "new" }
  | { name: "settings" }
  | { name: "revoked" };

function parse(path: string): Route {
  const [, first, second] = path.split("/");
  if (first === "s" && second) return { name: "thread", sessionId: decodeURIComponent(second) };
  if (first === "settings") return { name: "settings" };
  if (first === "new") return { name: "new" };
  if (first === "pair") return { name: "pair" };
  if (first === "revoked") return { name: "revoked" };
  return { name: "home" };
}

function format(route: Route): string {
  switch (route.name) {
    case "thread":
      return `/s/${encodeURIComponent(route.sessionId)}`;
    case "home":
      return "/";
    default:
      return `/${route.name}`;
  }
}

const [route, setRoute] = createSignal<Route>(parse(location.pathname));

addEventListener("popstate", () => setRoute(parse(location.pathname)));

export { route };

export function navigate(next: Route, options: { replace?: boolean } = {}): void {
  const url = format(next) + location.search;
  // Entries the app pushed are marked, so back() knows the one before is the app's too.
  if (options.replace) history.replaceState(history.state, "", url);
  else history.pushState({ afar: true }, "", url);
  setRoute(next);
}

/**
 * Goes back when the entry before this one is inside the app, else home. A
 * thread opened from a link or a notification has the browser's previous page,
 * or nothing, behind it.
 */
export function back(): void {
  const state = history.state as { afar?: boolean; sheet?: boolean } | null;
  if (state?.afar || state?.sheet) history.back();
  else navigate({ name: "home" }, { replace: true });
}
