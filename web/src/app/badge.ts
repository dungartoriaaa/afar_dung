import { createEffect, createRoot } from "solid-js";

import type { Session } from "../model/types";

// The Home Screen icon's badge: how many sessions need a decision (Badging
// API: iPhone's Home Screen app with notifications allowed, installed apps on
// computers). Android draws its own dot from the notifications, and has no API.

export type BadgeHost = { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/** Sets or clears the badge where the browser has one; false where it has none. */
export function showBadge(count: number, host: BadgeHost = globalThis.navigator ?? {}): boolean {
  if (typeof host.setAppBadge !== "function") return false;
  const done = count > 0 ? host.setAppBadge(count) : host.clearAppBadge ? host.clearAppBadge() : host.setAppBadge(0);
  // Refused outside an installed app, or without notification permission: nothing to show.
  void Promise.resolve(done).catch(() => undefined);
  return true;
}

/** Keeps the badge at the number of sessions waiting on a decision. */
export function watchBadge(sessions: () => readonly Session[]): void {
  createRoot(() => createEffect(() => showBadge(sessions().filter(s => s.state === "waiting").length)));
}
