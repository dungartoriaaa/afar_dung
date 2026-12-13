// Pull to refresh, kept apart from the DOM so it can be tested: when a touch
// counts as a pull, how far the indicator follows the finger, and what a
// release means. The app's lists scroll inside a fixed page, so the browser's
// own pull-to-refresh never runs; this one stands in for it. A list pulls past
// its top edge (the finger goes down), as on iOS. A thread, whose newest rows are
// at its end, also pulls past its bottom edge (the finger goes up), but only as
// a long deliberate pull from a thread already resting there: a flick up at the
// end, by the composer, is a scroll with nowhere to go, never a refresh.

/** How far the indicator travels before a release refreshes, from either edge. */
export const PULL_THRESHOLD = 56;
/** The most it travels: the pull gets harder on the way there. */
export const PULL_MAX = 120;
/** Finger travel before the gesture decides: under it a tap stays a tap. */
export const PULL_SLOP = 6;
/**
 * How much of the finger's travel the indicator follows at first, per edge: from
 * the top about 100 px of finger reach the threshold; from a thread's end, where
 * a flick is common, the pull resists harder and needs about 160 px.
 */
const FOLLOW = { top: 0.8, bottom: 0.49 } as const;
/** A list that scrolled this recently is still gliding: a touch then stops the glide, never pulls. */
export const GLIDE_MS = 200;
/** A thread's end pulls only once the thread has rested there this long: never straight out of a glide or its bounce. */
export const BOTTOM_REST_MS = 400;
/** Fractions of a pixel a list may sit off its edge and still count as there (zoom, high-density screens). */
const EDGE_PX = 1;

export type PullPhase = "idle" | "deciding" | "pulling" | "refreshing";
export type PullRelease = "refresh" | "cancel" | "none";
/** The list's edge a pull starts from: past the top the finger goes down, past the bottom it goes up. */
export type PullEdge = "top" | "bottom";

/** What a list looks like when a finger lands on it. */
export interface ListAtTouch {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  /** Fingers on the screen: a second one is a pinch, never a pull. */
  fingers: number;
  /** On a text field, typing in one or text selected: the drag belongs to the text. */
  isOnText: boolean;
  /** Since the list last scrolled, in ms. */
  sinceScrollMs: number;
  /** Something covers the list or takes its room (a sheet, the grown message box): touches are not for it. */
  isCovered: boolean;
}

/**
 * The edge a touch may pull from, or none: the list must sit still at that edge,
 * one finger on it, no text in play and nothing over it; a thread's end only
 * once it has rested there a moment. A list too short to scroll is at both
 * edges; the top then wins.
 */
export function pullEdgeAt(list: ListAtTouch, edges: { top: boolean; bottom: boolean }): PullEdge | undefined {
  if (list.fingers !== 1 || list.isOnText || list.isCovered || list.sinceScrollMs < GLIDE_MS) return undefined;
  if (edges.top && isAtEdge(list, "top")) return "top";
  if (edges.bottom && isAtEdge(list, "bottom") && list.sinceScrollMs >= BOTTOM_REST_MS) return "bottom";
  return undefined;
}

/** The list sits at `edge`, within a pixel; iOS's bounce takes it past, which counts too. */
export function isAtEdge(list: Pick<ListAtTouch, "scrollTop" | "scrollHeight" | "clientHeight">, edge: PullEdge): boolean {
  return edge === "top" ? list.scrollTop <= EDGE_PX : list.scrollHeight - list.clientHeight - list.scrollTop <= EDGE_PX;
}

/** The indicator's travel for a finger moved `dy` away from `edge`: close to it at first, harder further on, never past PULL_MAX. */
export function resisted(dy: number, edge: PullEdge = "top"): number {
  if (dy <= 0) return 0;
  return PULL_MAX * (1 - Math.exp((-FOLLOW[edge] * dy) / PULL_MAX));
}

export class PullGesture {
  phase: PullPhase = "idle";
  /** The indicator's travel now, in px. */
  distance = 0;
  /** The edge the pull under way, or the last one, started from. */
  edge: PullEdge = "top";
  private startX = 0;
  private startY = 0;

  /** A finger down. Followed only from the edge `pullEdgeAt` allows, and never while a refresh still runs. */
  start(x: number, y: number, from: PullEdge | undefined): void {
    if (this.phase === "refreshing") return;
    this.rest();
    if (!from) return;
    this.edge = from;
    this.phase = "deciding";
    this.startX = x;
    this.startY = y;
  }

  /**
   * The finger moved; `canPull` is false once the list left its edge or text got
   * selected. True while this is a pull, so the caller stops the page's own
   * scroll and bounce. A first move into the list or sideways lets the touch go for good.
   */
  move(x: number, y: number, canPull: boolean): boolean {
    if (this.phase !== "deciding" && this.phase !== "pulling") return false;
    if (!canPull) {
      this.rest();
      return false;
    }
    const dx = x - this.startX;
    // Away from the edge, whichever it is: down past the top, up past the bottom.
    const dy = this.edge === "top" ? y - this.startY : this.startY - y;
    if (this.phase === "deciding") {
      // Within the slop a move away from the edge is still held, so the page's bounce never starts under the finger.
      if (Math.abs(dx) < PULL_SLOP && Math.abs(dy) < PULL_SLOP) return dy > 0 && dy >= Math.abs(dx);
      if (dy <= 0 || Math.abs(dx) > dy) {
        this.rest();
        return false;
      }
      this.phase = "pulling";
    }
    this.distance = resisted(dy - PULL_SLOP, this.edge);
    return true;
  }

  /**
   * Lifting past the threshold refreshes. A cancel or an early release goes back.
   */
  end(isCancelled = false): PullRelease {
    if (!isCancelled && this.phase === "pulling" && this.distance >= PULL_THRESHOLD) {
      this.phase = "refreshing";
      this.distance = PULL_THRESHOLD;
      return "refresh";
    }
    const wasPulling = this.phase === "pulling";
    if (this.phase !== "refreshing") this.rest();
    return wasPulling ? "cancel" : "none";
  }

  /** The refresh is over, answered or not. */
  finish(): void {
    this.rest();
  }

  private rest() {
    this.phase = "idle";
    this.distance = 0;
  }
}

/**
 * Resolves true once `answer` settles, false after `timeoutMs`; never sooner
 * than `atLeastMs`, so a quick answer does not flash the spinner.
 */
export async function waitForAnswer(answer: Promise<unknown>, timeoutMs: number, atLeastMs = 0): Promise<boolean> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const isAnswered = await Promise.race([
    answer.then(() => true, () => true),
    new Promise<boolean>(resolve => (timer = setTimeout(() => resolve(false), timeoutMs))),
  ]);
  clearTimeout(timer);
  const left = atLeastMs - (Date.now() - started);
  if (left > 0) await new Promise(resolve => setTimeout(resolve, left));
  return isAnswered;
}
