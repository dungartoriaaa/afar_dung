import { createSignal } from "solid-js";

// What the computer last said of its relay's day (`relay.load`), by room, so
// the home screen's banner survives a reload. Every allowance starts again at
// 00:00 UTC, so a notice from an earlier UTC day is over.

export type RelayNotice = { level: "busy" | "full"; shared: boolean; day: number };

const DAY_MS = 86_400_000;
const noticeKey = (room: string) => `afar:relay-load:${room}`;
const [changes, changed] = createSignal(0);

/** Keeps a busy or full day for the banner; a fine one clears it. */
export function noteRelayLoad(room: string, level: string, shared: boolean, now = Date.now()): void {
  if (level === "busy" || level === "full") {
    const notice: RelayNotice = { level, shared, day: Math.floor(now / DAY_MS) };
    localStorage.setItem(noticeKey(room), JSON.stringify(notice));
  } else localStorage.removeItem(noticeKey(room));
  changed(n => n + 1);
}

/** The banner for this room today, if any. Reactive: it follows noteRelayLoad. */
export function relayNotice(room: string, now = Date.now()): RelayNotice | undefined {
  changes();
  try {
    const notice = JSON.parse(localStorage.getItem(noticeKey(room)) ?? "null") as RelayNotice | null;
    return notice && notice.day === Math.floor(now / DAY_MS) && (notice.level === "busy" || notice.level === "full") ? notice : undefined;
  } catch {
    return undefined;
  }
}

/** How long the home screen says the relay restarts: a few seconds, and the phone's reconnect. */
export const RESTART_SHOW_MS = 20_000;
/** Until when each room's computer said its relay restarts (`relay.restart`); not kept past a reload. */
const restarts = new Map<string, number>();

/** The computer is about to start its relay again with a newer program: said on the home screen for a while. */
export function noteRelayRestart(room: string, now = Date.now()): void {
  restarts.set(room, now + RESTART_SHOW_MS);
  changed(n => n + 1);
  setTimeout(() => changed(n => n + 1), RESTART_SHOW_MS);
}

/** Whether this room's relay restarts now, as its computer said. Reactive: it follows noteRelayRestart. */
export function relayRestarting(room: string, now = Date.now()): boolean {
  changes();
  return (restarts.get(room) ?? 0) > now;
}

export function forgetRelayNotice(room: string): void {
  localStorage.removeItem(noticeKey(room));
  changed(n => n + 1);
}
