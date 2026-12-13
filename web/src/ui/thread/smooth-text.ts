import { createEffect, createSignal, onCleanup, untrack, type Accessor } from "solid-js";

// Text reaches the phone in bursts (twenty a second on the helper's socket, the
// direct link or a relay on the computer; one a second by HTTP to a shared
// relay). Showing each burst at once reads as jumps; instead the row reveals
// what has arrived at a steady rate that matches how fast it is arriving, the
// way the Claude app flows, but never more than MAX_INTERVAL_MS behind: a
// second screen must keep pace with the computer. What a row holds when it
// mounts shows at once; only text that arrives later is paced.

// The first burst of a row on a fast link is drawn within 100 ms; slower links widen it from their own pace.
const FIRST_INTERVAL_MS = 100;
const MIN_INTERVAL_MS = 50;
export const MAX_INTERVAL_MS = 300;

/** How long the next burst is spread over: a running mean of the time between bursts, kept within bounds. */
export function revealInterval(interval: number, sinceLastBurst: number): number {
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, 0.6 * interval + 0.4 * sinceLastBurst));
}

export function smoothText(target: Accessor<string>, isLive: Accessor<boolean>): Accessor<string> {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [shown, setShown] = createSignal(untrack(target).length);

  let position = shown();
  let rate = 0; // characters per millisecond
  let interval = FIRST_INTERVAL_MS;
  let lastGrowth = 0;
  let lastLength = untrack(target).length;
  let frame = 0;
  let lastFrame = 0;
  let animating = untrack(isLive) && !reduced;

  const tick = (now: number) => {
    const length = target().length;
    position = Math.min(length, position + rate * (now - lastFrame));
    lastFrame = now;
    setShown(Math.floor(position));
    frame = position < length ? requestAnimationFrame(tick) : 0;
  };

  createEffect(() => {
    const length = target().length;
    if (length <= lastLength && length >= position) return;
    if (length < position) position = length; // the row was replaced by a shorter snapshot
    const now = performance.now();
    if (reduced || (!animating && !untrack(isLive))) {
      position = length;
      setShown(length);
      lastLength = length;
      return;
    }
    animating = true;
    if (lastGrowth) interval = revealInterval(interval, now - lastGrowth);
    lastGrowth = now;
    lastLength = length;
    // Spread what is pending over one arrival interval: a constant flow one burst behind.
    rate = (length - position) / interval;
    if (!frame) {
      lastFrame = now;
      frame = requestAnimationFrame(tick);
    }
  });

  onCleanup(() => cancelAnimationFrame(frame));

  return () => {
    const text = target();
    let end = shown();
    // Never split a surrogate pair (an emoji would flash as two boxes).
    if (end > 0 && end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) end += 1;
    return end >= text.length ? text : text.slice(0, end);
  };
}
