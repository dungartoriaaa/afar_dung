import { For, Show, createMemo, createSignal, onCleanup, onMount, type Accessor } from "solid-js";

import { t } from "../../i18n";
import type { ThreadItem } from "../../model/types";
import { ThreadRow } from "./ThreadItems";

type Step = Extract<ThreadItem, { kind: "step" }>;

/** A longer list opens on its latest steps; the earlier ones come on a tap. */
const COLLAPSE_OVER = 8;
const LATEST = 5;
/** Steps drawn together: a list longer than two groups draws only those near the screen. */
const GROUP = 25;
/** How far past the visible part a group is drawn ahead of a scroll. */
const AHEAD = "600px 0px";
/** A group's height before it was ever drawn: about one row each. */
const ROW_GUESS_PX = 36;

/** An opened agent's steps, each opened like the thread's. */
export function AgentSteps(props: { steps: Step[]; skipped: number }) {
  const [isAll, setAll] = createSignal(false);
  const hidden = () => (!isAll() && props.steps.length > COLLAPSE_OVER ? props.steps.length - LATEST : 0);
  return (
    <>
      <Show when={hidden()}>
        {count => (
          <button type="button" class="agent-earlier" onClick={() => setAll(true)}>
            {t("agents.earlier", { count: count() })}
          </button>
        )}
      </Show>
      <Show when={hidden() || props.steps.length <= GROUP * 2} fallback={<StepGroups steps={props.steps} skipped={props.skipped} />}>
        <div class="agent-steps">
          <For each={hidden() ? props.steps.slice(-LATEST) : props.steps}>{step => <ThreadRow item={step} computer="" />}</For>
        </div>
      </Show>
    </>
  );
}

/**
 * A long list in groups of GROUP, numbered by each step's own place (`skipped` counts those let go
 * before it), so a step keeps its group as the list moves on. Only groups near the screen hold rows;
 * the others keep the height they had.
 */
function StepGroups(props: { steps: Step[]; skipped: number }) {
  let list!: HTMLDivElement;
  const [near, setNear] = createSignal<ReadonlySet<number>>(new Set());
  const heights = new Map<number, number>();
  const groups = createMemo(() => {
    const first = Math.floor(props.skipped / GROUP);
    const last = Math.floor((props.skipped + props.steps.length - 1) / GROUP);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });
  let seen: IntersectionObserver | undefined;
  const waiting = new Set<Element>();
  const onSeen = (entries: IntersectionObserverEntry[]) =>
    setNear(was => {
      const next = new Set(was);
      for (const entry of entries) {
        const box = entry.target as HTMLElement;
        const group = Number(box.dataset.group);
        if (entry.isIntersecting) next.add(group);
        else if (next.delete(group)) heights.set(group, box.offsetHeight);
      }
      return next;
    });
  const watch = (box: Element) => (seen ? seen.observe(box) : waiting.add(box));
  const unwatch = (box: Element) => {
    seen?.unobserve(box);
    waiting.delete(box);
  };
  onMount(() => {
    seen = new IntersectionObserver(onSeen, { root: scrollerOf(list), rootMargin: AHEAD });
    for (const box of waiting) seen.observe(box);
    waiting.clear();
  });
  onCleanup(() => seen?.disconnect());
  return (
    <div class="agent-steps" ref={list}>
      <For each={groups()}>
        {group => {
          const steps = createMemo(() => props.steps.slice(Math.max(0, group * GROUP - props.skipped), (group + 1) * GROUP - props.skipped));
          return <StepGroup group={group} steps={steps} isNear={near().has(group)} height={heights.get(group)} watch={watch} unwatch={unwatch} />;
        }}
      </For>
    </div>
  );
}

function StepGroup(props: {
  group: number;
  steps: Accessor<Step[]>;
  isNear: boolean;
  height: number | undefined;
  watch: (box: Element) => void;
  unwatch: (box: Element) => void;
}) {
  let box!: HTMLDivElement;
  onMount(() => props.watch(box));
  onCleanup(() => props.unwatch(box));
  const height = () => (props.isNear ? undefined : `${props.height ?? props.steps().length * ROW_GUESS_PX}px`);
  return (
    <div class="step-group" data-group={props.group} ref={box} style={{ height: height() }}>
      <Show when={props.isNear}>
        <For each={props.steps()}>{step => <ThreadRow item={step} computer="" />}</For>
      </Show>
    </div>
  );
}

/** The nearest box that scrolls: a sheet's body, or a side panel. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
  }
  return null;
}
