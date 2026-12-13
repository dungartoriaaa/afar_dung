import type { Route } from "./router";

// Where the person was on each computer, by room, so the app's root (an
// installed app's start, a bookmark, the relay's own address) reopens it on a
// desktop window, as Claude Desktop reopens the last session. Only a thread is
// kept: going back to the home screen (a new session there) forgets it, so a
// reload of the root shows what it showed.

const KEY = "afar.lastRoute";

function read(storage: Storage): Record<string, string> {
  try {
    const kept = JSON.parse(storage.getItem(KEY) ?? "{}") as unknown;
    return kept && typeof kept === "object" && !Array.isArray(kept) ? (kept as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function write(storage: Storage, kept: Record<string, string>): void {
  try {
    storage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Storage refused (a private tab): the root then opens the home screen.
  }
}

/** Notes the route shown on the computer in `room`: a thread is kept, the home screen forgets it, the rest leave it. */
export function keepRoute(storage: Storage, room: string | undefined, route: Route): void {
  if (!room) return;
  const kept = read(storage);
  if (route.name === "thread") {
    if (kept[room] === route.sessionId) return;
    kept[room] = route.sessionId;
  } else if (route.name === "home") {
    if (!(room in kept)) return;
    delete kept[room];
  } else {
    return;
  }
  write(storage, kept);
}

/** The route last kept on the computer in `room`, if any. */
export function lastRoute(storage: Storage, room: string | undefined): Route | undefined {
  const sessionId = room ? read(storage)[room] : undefined;
  return typeof sessionId === "string" && sessionId ? { name: "thread", sessionId } : undefined;
}

/** What to show in place of `now` on the computer in `room`: its last thread, when the root opens. */
export function restoredRoute(storage: Storage, room: string | undefined, now: Route): Route | undefined {
  return now.name === "home" ? lastRoute(storage, room) : undefined;
}
