import { Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";

import { isDesktop } from "../app/desktop";
import { buzz } from "../app/haptics";
import { refreshAlso, refreshNow, refreshView } from "../app/refresh";
import { remote } from "../app/remote";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { isAtEdge, PULL_THRESHOLD, PullGesture, pullEdgeAt, type PullEdge } from "./pull-gesture";
import { isSheetOpen } from "./Sheet";
import { isComposerGrown } from "./thread/composer-expand";
import "../styles/pull.css";

const TEXT_FIELD = "input, textarea, select, [contenteditable]";
/** A tick as a pull arms, on the phones whose browser can buzz. */
const ARMED_BUZZ_MS = 8;

/** Typing or selecting: a drag then belongs to the text, never to a refresh. */
function isOnText(target: EventTarget | null): boolean {
  const active = document.activeElement;
  if (target instanceof Element && target.closest(TEXT_FIELD)) return true;
  if (active instanceof Element && active.matches(TEXT_FIELD)) return true;
  const selection = getSelection();
  return selection !== null && !selection.isCollapsed;
}

/** A sheet over the list, or the message box grown over its room: touches are not the list's then. */
const isCovered = () => isSheetOpen() || isComposerGrown();

/**
 * Pull to refresh on a list that scrolls inside the page, by touch only (a
 * computer has the refresh button and its shortcut). A list pulls down past its
 * top; a thread, whose newest rows are at the end, also pulls up past its bottom
 * (`edge="both"`) with a longer, harder pull from a thread resting there, a
 * small indicator rising over the composer, and past its top only once
 * `canPullTop` (its older pages are all there). The refresh is the app's one
 * (app/refresh.ts): `onRefresh`, the screen's own lists, is read with every
 * refresh, however it was asked for.
 */
export function PullRefresh(props: {
  scroller: () => HTMLElement | undefined;
  onRefresh?: () => void;
  edge?: "top" | "both";
  canPullTop?: () => boolean;
}) {
  const gesture = new PullGesture();
  const [phase, setPhase] = createSignal(gesture.phase);
  const [distance, setDistance] = createSignal(0);
  /** Where the person sits: a thread's newest rows are at its end, a list's first at its top. */
  const restEdge: PullEdge = props.edge === "both" ? "bottom" : "top";
  const [edge, setEdge] = createSignal<PullEdge>(restEdge);
  /** The list's box, where the indicator comes from. */
  const [box, setBox] = createSignal({ top: 0, bottom: 0, left: 0, width: 0 });
  if (props.onRefresh) refreshAlso(props.onRefresh);
  const show = () => {
    const wasArmed = distance() >= PULL_THRESHOLD;
    setPhase(gesture.phase);
    setDistance(gesture.distance);
    if (!wasArmed && gesture.phase === "pulling" && gesture.distance >= PULL_THRESHOLD) buzz(ARMED_BUZZ_MS);
  };
  const measure = () => {
    const list = props.scroller();
    if (!list) return;
    const rect = list.getBoundingClientRect();
    setBox({ top: rect.top, bottom: innerHeight - rect.bottom, left: rect.left, width: rect.width });
  };

  const refresh = async () => {
    await refreshNow();
    gesture.finish();
    show();
    setEdge(restEdge);
  };
  // A refresh asked another way, by the app or a button, spins at the edge the person sits at. Its spinner or its
  // "did not answer" line may still show on a screen opened since it began: placed by this screen's list, not by
  // a box never measured here, which squeezed the line into a sliver at the corner.
  createEffect(on(() => refreshView().isBusy || refreshView().isUnanswered, isShown => isShown && gesture.phase === "idle" && measure()));

  onMount(() => {
    const list = props.scroller();
    if (!list) return;
    measure();
    let scrolledAt = -Infinity;
    const onScroll = () => (scrolledAt = performance.now());
    const edgeNow = (fingers: number, target: EventTarget | null) =>
      pullEdgeAt(
        {
          scrollTop: list.scrollTop,
          scrollHeight: list.scrollHeight,
          clientHeight: list.clientHeight,
          fingers,
          isOnText: isOnText(target),
          sinceScrollMs: performance.now() - scrolledAt,
          isCovered: isCovered(),
        },
        { top: props.canPullTop?.() ?? true, bottom: props.edge === "both" },
      );
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const from = edgeNow(event.touches.length, event.target);
      gesture.start(touch?.clientX ?? 0, touch?.clientY ?? 0, from);
      if (gesture.phase === "deciding") {
        setEdge(gesture.edge);
        measure();
      }
      show();
    };
    const onMove = (event: TouchEvent) => {
      if (gesture.phase !== "deciding" && gesture.phase !== "pulling") return;
      const touch = event.touches[0];
      // Still at the edge it started from: the pull holds the list, so it never scrolls meanwhile.
      const isStill = event.touches.length === 1 && !isOnText(null) && !isCovered() && isAtEdge(list, gesture.edge);
      const isPull = gesture.move(touch?.clientX ?? 0, touch?.clientY ?? 0, isStill);
      // Held from the first move past the edge: once iOS starts its own bounce it would not let go.
      if (isPull && event.cancelable) event.preventDefault();
      show();
    };
    const onEnd = (event: TouchEvent) => {
      if (gesture.end(event.type === "touchcancel") === "refresh") void refresh();
      show();
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    list.addEventListener("touchstart", onStart, { passive: true });
    list.addEventListener("touchmove", onMove, { passive: false });
    list.addEventListener("touchend", onEnd, { passive: true });
    list.addEventListener("touchcancel", onEnd, { passive: true });
    onCleanup(() => {
      list.removeEventListener("scroll", onScroll);
      list.removeEventListener("touchstart", onStart);
      list.removeEventListener("touchmove", onMove);
      list.removeEventListener("touchend", onEnd);
      list.removeEventListener("touchcancel", onEnd);
    });
  });

  /** Spinning for any refresh on a phone; a computer's refresh button spins for its own. */
  const isBusy = () => phase() === "refreshing" || (!isDesktop() && refreshView().isBusy);
  const isBottom = () => edge() === "bottom";
  const place = () => {
    const at = box();
    return isBottom()
      ? { bottom: `${at.bottom}px`, left: `${at.left}px`, width: `${at.width}px` }
      : { top: `${at.top}px`, left: `${at.left}px`, width: `${at.width}px` };
  };

  return (
    <>
      <div class="pull" classList={{ "is-bottom": isBottom() }} style={place()} aria-hidden="true">
        <span
          class="pull-chip"
          classList={{ "is-held": phase() === "pulling", "is-armed": distance() >= PULL_THRESHOLD, "is-busy": isBusy() }}
          style={{
            "--pull": `${isBusy() ? PULL_THRESHOLD : distance()}px`,
            "--turn": isBusy() ? "0deg" : `${(distance() / PULL_THRESHOLD) * 270}deg`,
            "--progress": `${Math.min(1, distance() / PULL_THRESHOLD)}`,
            opacity: isBusy() ? 1 : Math.min(1, distance() / 24),
          }}
        >
          <Show when={isBusy()} fallback={<Icon name="retry" size={isBottom() ? 15 : 18} />}>
            <i class="pull-spin" />
          </Show>
        </span>
      </div>
      <Show when={!isDesktop() && refreshView().isUnanswered}>
        <p class="pull-note" classList={{ "is-bottom": isBottom() }} style={place()} role="status">
          <span>{t("refresh.noAnswer", { computer: remote.computer()?.name ?? "" })}</span>
        </p>
      </Show>
      <p class="visually-hidden" role="status">{isBusy() ? t("refresh.busy") : ""}</p>
    </>
  );
}
