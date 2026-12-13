// Growing the message box by dragging its top edge up, kept apart from the DOM
// so it can be tested. The field follows the finger between the height that fits
// its text and the tallest the screen allows, resisting past either. On release
// it looks where the movement was heading, as an iOS sheet does, and changes
// state once that is a third of the way across: a short deliberate drag or a
// flick is enough either way. A press that never moved is a tap.

/** Finger travel before a press counts as a drag. */
export const GRIP_SLOP = 4;
/** How far ahead a release looks, in ms of the finger's speed, to see where it was heading. */
const PROJECT_MS = 180;
/** A finger held this long before it lifts has no speed left. */
const STILL_MS = 80;
/** The share of the way across a release must head for to change the state. */
const COMMIT_SHARE = 0.3;
/** The most the field stretches past either end, however far the finger goes. */
const STRETCH_PX = 24;

export type GripRelease = "expand" | "collapse" | "tap";

/** Past an end by `px`, the field moves less and less, never past STRETCH_PX. */
export function stretched(px: number): number {
  if (px <= 0) return 0;
  return STRETCH_PX * (1 - 1 / (px / (STRETCH_PX * 2) + 1));
}

export class ComposerDrag {
  /** The field's height now, in px. */
  height = 0;
  private startY = 0;
  private startHeight = 0;
  private lastY = 0;
  private lastT = 0;
  /** px per ms, positive as the field grows (the finger going up). */
  private speed = 0;
  private hasMoved = false;

  /** A finger down on the grip at `y`, time `t` (ms), the field `height` px tall. */
  start(y: number, t: number, height: number): void {
    this.startY = y;
    this.lastY = y;
    this.lastT = t;
    this.startHeight = height;
    this.height = height;
    this.speed = 0;
    this.hasMoved = false;
  }

  /** The finger moved: the height to show, between `min` (fits the text) and `max` (the tallest), stretching past them. */
  move(y: number, t: number, min: number, max: number): number {
    if (t > this.lastT) this.speed = this.speed * 0.2 + ((this.lastY - y) / (t - this.lastT)) * 0.8;
    this.lastY = y;
    this.lastT = t;
    if (!this.hasMoved && Math.abs(y - this.startY) < GRIP_SLOP) return this.height;
    this.hasMoved = true;
    const wanted = this.startHeight + (this.startY - y);
    if (wanted > max) this.height = max + stretched(wanted - max);
    else if (wanted < min) this.height = min - stretched(min - wanted);
    else this.height = wanted;
    return this.height;
  }

  /** The finger lifted at `t`: grown to the tallest, back to fitting the text, or a tap. */
  end(t: number, min: number, max: number): GripRelease {
    if (!this.hasMoved) return "tap";
    const speed = t - this.lastT > STILL_MS ? 0 : this.speed;
    const range = Math.max(1, max - min);
    const share = (this.height + speed * PROJECT_MS - min) / range;
    const wasExpanded = this.startHeight - min > range / 2;
    if (wasExpanded) return share < 1 - COMMIT_SHARE ? "collapse" : "expand";
    return share > COMMIT_SHARE ? "expand" : "collapse";
  }
}
