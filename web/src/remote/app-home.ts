import { createSignal } from "solid-js";

// The computer moved this phone to a relay that serves the app on its own
// address (docs/architecture.md, "The app on a relay of your own"). This app
// keeps working where it was installed; the home screen says once, calmly,
// that Afar can also be added from the new address, until the person closes it.

const homeKey = (room: string) => `afar:app-home:${room}`;
const [changes, changed] = createSignal(0);

/** The relay's origin when it serves the app at its root, somewhere other than this app's own. */
function otherHome(relay: string, here: string): string | undefined {
  try {
    const origin = new URL(relay).origin;
    return origin === relay && origin !== here ? origin : undefined;
  } catch {
    return undefined;
  }
}

/** After a move: keeps the relay's address when it serves the app elsewhere, and forgets an older one otherwise. */
export function noteAppHome(room: string, relay: string, servesApp: boolean, here = globalThis.location?.origin ?? ""): void {
  const home = servesApp ? otherHome(relay, here) : undefined;
  if (home) localStorage.setItem(homeKey(room), home);
  else localStorage.removeItem(homeKey(room));
  changed(n => n + 1);
}

/** The address to offer for this room, if any. Reactive: it follows noteAppHome and closeAppHome. */
export function appHome(room: string): string | undefined {
  changes();
  return localStorage.getItem(homeKey(room)) ?? undefined;
}

/** The person closed the line: it does not come back for this move. */
export function closeAppHome(room: string): void {
  localStorage.removeItem(homeKey(room));
  changed(n => n + 1);
}
