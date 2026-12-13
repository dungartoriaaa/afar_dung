import { createSignal, getOwner, onCleanup, type Accessor } from "solid-js";

// One clock for every running count on screen: a single timer ticks each
// second while any count shows, however many rows read it.

const TICK_MS = 1000;
const [now, setNow] = createSignal(Date.now());
let readers = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** The time now, a second at a time, for as long as the calling component lives. */
export function secondClock(): Accessor<number> {
  if (readers++ === 0) {
    setNow(Date.now());
    timer = setInterval(() => setNow(Date.now()), TICK_MS);
  }
  const stop = () => {
    if (--readers > 0) return;
    clearInterval(timer);
    timer = undefined;
  };
  if (getOwner()) onCleanup(stop);
  return now;
}

/** How many timers run now: one at most. */
export function clockTimers(): number {
  return timer === undefined ? 0 : 1;
}
