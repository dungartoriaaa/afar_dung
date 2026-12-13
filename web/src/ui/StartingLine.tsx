import { createSignal, onCleanup } from "solid-js";

import { OPEN_WAIT_MS } from "../remote/new-session";
import { OPENING_LATE_MS, SLOW_START_MS, startingText } from "./starting-text";
import "../styles/home.css";

/**
 * Under a first prompt while its session starts, how far the start has come
 * (starting-text.ts), moving on by itself at each step's time.
 */
export function StartingLine(props: { at: number; computer?: string; waitingFor?: string; wakingOn?: string }) {
  const [now, setNow] = createSignal(Date.now());
  const timers = [SLOW_START_MS, OPEN_WAIT_MS, OPENING_LATE_MS]
    .map(wait => setTimeout(() => setNow(Date.now()), Math.max(0, props.at + wait - Date.now())));
  onCleanup(() => timers.forEach(clearTimeout));
  return (
    <div class="starting-line" role="status">
      <i class="work-dot" aria-hidden="true" />
      <span>{startingText(now() - props.at, props.computer, props.waitingFor, props.wakingOn)}</span>
    </div>
  );
}
