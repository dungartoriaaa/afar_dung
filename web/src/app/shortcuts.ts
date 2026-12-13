// Home Screen shortcuts (public/manifest.webmanifest): New session and Open
// last session. The shortcut comes in the address (`?shortcut=new`), read once
// and taken out of it, so it never follows the app from screen to screen.

export type Shortcut = "new" | "last";

const LAST = "afar:lastThread";

/** The shortcut named in a query string, and the query string without it. */
export function shortcutIn(search: string): { shortcut?: Shortcut; rest: string } {
  const params = new URLSearchParams(search);
  const named = params.get("shortcut");
  if (named === null) return { rest: search };
  params.delete("shortcut");
  // `?demo` and other bare flags stay bare.
  const rest = params.toString().replace(/=(?=&|$)/g, "");
  return { ...((named === "new" || named === "last") && { shortcut: named }), rest: rest ? `?${rest}` : "" };
}

/** The shortcut the app was opened from, once; the address loses it. */
export function takeShortcut(): Shortcut | undefined {
  const { shortcut, rest } = shortcutIn(location.search);
  if (rest !== location.search) history.replaceState(history.state, "", location.pathname + rest + location.hash);
  return shortcut;
}

/** The thread opened last on this phone, for Open last session, by the computer it is on. */
export function rememberThread(room: string | undefined, sessionId: string): void {
  try {
    localStorage.setItem(LAST, JSON.stringify({ room: room ?? "", sessionId }));
  } catch {
    // Storage blocked: the shortcut then opens the home screen.
  }
}

export function lastThread(room: string | undefined): string | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(LAST) ?? "null") as { room?: unknown; sessionId?: unknown } | null;
    return kept && kept.room === (room ?? "") && typeof kept.sessionId === "string" ? kept.sessionId : undefined;
  } catch {
    return undefined;
  }
}
