import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";

import { liveLimits } from "../model/plan-limits";
import type { UsageLimit } from "../model/types";
import { limitFigure, limitLabel, limitReset } from "./plan-limit-text";

/** One meter for each plan window the account has, each named, with when it resets. */
export function PlanMeters(props: { limits: UsageLimit[]; title?: string }) {
  const [limits, setLimits] = createSignal<UsageLimit[]>([]);
  // A reading can outlive its connection. Redraw at the first reset or when "today" changes.
  createEffect(() => {
    const reading = props.limits;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      const current = liveLimits(reading);
      setLimits(current);
      const resets = current.flatMap(limit => limit.resetsAt === undefined ? [] : [limit.resetsAt]);
      if (!resets.length) return;
      const midnight = new Date().setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(0, Math.min(midnight, ...resets) - Date.now()));
    };
    refresh();
    onCleanup(() => clearTimeout(timer));
  });
  const meters = () => (
    <For each={limits()}>
      {limit => <Meter label={limitLabel(limit.kind)} percent={limit.percentUsed} text={limitFigure(limit)} note={limitReset(limit)} />}
    </For>
  );
  return (
    <Show when={limits().length}>
      <Show when={props.title} fallback={meters()}>
        {title => <div class="meters plan-meters" role="group" aria-label={title()}>
          <span class="meters-title">{title()}</span>
          {meters()}
        </div>}
      </Show>
    </Show>
  );
}

/** A named bar with its figure on the right and, under it, a note such as when it resets: amber from 80%, the figure amber when full. */
export function Meter(props: { label: string; percent: number; text: string; note?: string }) {
  const shown = () => Math.min(100, props.percent);
  return (
    <div class="meter" classList={{ high: props.percent >= 80, full: props.percent >= 100 }}>
      <div class="meter-head">
        <span>{props.label}</span>
        <span class="tabular">{props.text}</span>
      </div>
      <div class="meter-bar" role="meter" aria-label={props.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown()} aria-valuetext={props.note ? `${props.text}, ${props.note}` : props.text}>
        <i style={{ width: `${shown()}%` }} />
      </div>
      <Show when={props.note}>
        <p class="meter-note">{props.note}</p>
      </Show>
    </div>
  );
}
