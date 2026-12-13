import { createEffect, onCleanup } from "solid-js";

import { CatchUp, QUIET_MS, StallWatch } from "../model/freshness";
import { isDesktop } from "./desktop";
import { refreshNow } from "./refresh";
import { remote } from "./remote";

/** How often an open thread that reads working checks it has heard something lately. */
const STALL_CHECK_MS = 5_000;

/**
 * The app keeps up by itself (model/freshness.ts): back in view or focus after
 * a while away it asks what changed, quietly, and a computer's window in view
 * reads again after a quiet while.
 */
export function watchFreshness(): void {
  const catchUp = new CatchUp(quietMs => remote.catchUp(quietMs), () => void refreshNow(true), isDesktop);
  const isVisible = () => document.visibilityState === "visible";
  const onShown = () => catchUp.shown(isVisible() && document.hasFocus());
  addEventListener("focus", onShown);
  addEventListener("blur", () => catchUp.left());
  document.addEventListener("visibilitychange", () => catchUp.shown(isVisible()));
  setInterval(() => catchUp.tick(isVisible()), QUIET_MS);
}

/**
 * While the open thread reads working, asks what changed once nothing has
 * arrived for a while, again less often while still nothing comes.
 * One of `marks` changes whenever a row or the session's status arrives.
 */
export function watchStall(isWorking: () => boolean, marks: () => readonly unknown[]): void {
  const watch = new StallWatch(() => {
    if (document.visibilityState === "visible") void refreshNow(true);
  });
  createEffect(() => watch.seen(isWorking(), marks()));
  const timer = setInterval(() => watch.seen(isWorking(), marks()), STALL_CHECK_MS);
  onCleanup(() => clearInterval(timer));
}
