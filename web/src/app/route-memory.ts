import { createEffect, createSignal, on, onCleanup, untrack } from "solid-js";

import { isDesktop } from "./desktop";
import { keepRoute, lastRoute, restoredRoute } from "./last-route";
import { activeRoom, mode, remote } from "./remote";
import { navigate, route, type Route } from "./router";
import { shortcutIn } from "./shortcuts";
import { threadFate } from "./thread-fate";

// The app never needs a session id in its address: the root shows the computer
// and its sessions, and on a desktop window reopens the thread last open on
// that computer (app/last-route.ts). An address naming a session the computer
// no longer knows goes home (app/thread-fate.ts).

function storage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

const hasComputer = () => mode === "live" || mode === "demo";
const openThread = () => {
  const now = route();
  return now.name === "thread" ? now.sessionId : undefined;
};
const isSame = (a: Route, b: Route) =>
  a.name === b.name && (a.name !== "thread" || (b.name === "thread" && a.sessionId === b.sessionId));

/** Before the first paint: the root reopens the last thread of the computer shown, on a desktop window. */
export function restoreRoot(): void {
  const kept = storage();
  // A Home Screen shortcut asks for something else (app/shortcuts.ts).
  if (!kept || !hasComputer() || !isDesktop() || shortcutIn(location.search).shortcut) return;
  const restored = restoredRoute(kept, activeRoom(), route());
  if (restored) navigate(restored, { replace: true });
}

/** Keeps each computer's route as it changes; on a desktop window, another computer shown reopens its own. */
export function watchRoutes(): void {
  createEffect(on([activeRoom, route] as const, ([room, now], before) => {
    const kept = storage();
    if (!kept || !hasComputer()) return;
    if (before && before[0] !== room) {
      // A thread open now belonged to the computer shown before.
      if (!isDesktop() || (now.name !== "home" && now.name !== "thread")) return;
      const next = lastRoute(kept, room) ?? { name: "home" };
      if (!isSame(next, now)) navigate(next, { replace: true });
      return;
    }
    keepRoute(kept, room, now);
  }));
}

/** A thread whose session the computer does not know (a stale link or restore) goes home, never waits on a skeleton. */
export function watchGoneThreads(): void {
  createEffect(on([openThread, activeRoom] as const, ([sessionId]) => {
    if (!sessionId || !hasComputer()) return;
    const view = remote.open(sessionId);
    onCleanup(() => view.close());
    const [now, setNow] = createSignal(Date.now());
    const ticker = setInterval(() => setNow(Date.now()), 1_000);
    onCleanup(() => clearInterval(ticker));
    // Since when the link has been live while this thread was open; offline never counts.
    const [liveAt, setLiveAt] = createSignal<number>();
    createEffect(() => {
      const isLive = remote.connection() === "live";
      setLiveAt(at => (isLive ? at ?? Date.now() : undefined));
    });
    let isSettled = false;
    createEffect(() => {
      if (isSettled) return;
      const listed = remote.sessions().some(s => s.id === sessionId) ||
        [...remote.conversations().conversations, ...remote.foundConversations().conversations].some(c => c.sessionId === sessionId);
      const at = liveAt();
      const fate = threadFate({
        isListed: listed,
        isOpening: view.opening() !== undefined,
        hasRows: view.items().length > 0,
        isRead: view.history().isRead === true,
        isListing: remote.conversations().status === "loading",
        liveFor: at === undefined ? undefined : now() - at,
      });
      if (fate === "wait") return;
      isSettled = true;
      clearInterval(ticker);
      if (fate === "gone") untrack(() => navigate({ name: "home" }, { replace: true }));
    });
  }));
}
