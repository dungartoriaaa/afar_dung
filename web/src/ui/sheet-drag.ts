// Dragging a bottom sheet down by touch, kept apart from the DOM so it can be
// tested. As an iOS sheet does: the grabber and anything that does not scroll
// drag the sheet at once; on content that scrolls, a swipe down first scrolls it
// back to its top and only then takes the sheet along. The sheet follows the
// finger, resists being pulled up past where it rests, and on release closes
// past a distance or after a quick flick down, else springs back.

/** Finger travel before the gesture decides: under it a tap stays a tap. */
export const SHEET_SLOP = 6;
/** A release past this share of the sheet's height closes it... */
const CLOSE_SHARE = 0.35;
/** ...or past this many px, for a tall sheet, whichever comes first; never under CLOSE_MIN_PX. */
const CLOSE_MAX_PX = 160;
const CLOSE_MIN_PX = 64;
/** A flick down at least this fast (px per ms) closes the sheet once it moved FLICK_MIN_PX. */
export const FLICK_SPEED = 0.5;
const FLICK_MIN_PX = 20;
/** A finger held this long before it lifts has no speed left: the release is a drop, not a flick. */
const STILL_MS = 80;
/** How hard a pull up past the resting place resists (iOS's rubber band constant). */
const RUBBER = 0.55;
/** The most a pull up moves the sheet past where it rests. */
const RUBBER_MAX_PX = 40;

/** Where the finger landed: on the grabber or anything still (drags at once), or on content that scrolls. */
export type SheetGrip = "handle" | "content";
/**
 * What the caller does with a move: `drag` moves the sheet (and holds the page),
 * `hold` holds the page while the gesture decides, `scroll` leaves it to the
 * content's own scroll, `none` lets the touch go.
 */
export type SheetMove = "drag" | "hold" | "scroll" | "none";
export type SheetRelease = "close" | "back" | "none";
type Phase = "idle" | "deciding" | "dragging" | "scrolling";

/** How far the sheet travels for a finger pulled `px` up past its rest: less and less, never past RUBBER_MAX_PX. */
export function rubberBand(px: number): number {
  if (px <= 0) return 0;
  return RUBBER_MAX_PX * (1 - 1 / ((px * RUBBER) / RUBBER_MAX_PX + 1));
}

/** The travel past which a release closes a sheet `height` px tall. */
export function closeDistance(height: number): number {
  return Math.max(CLOSE_MIN_PX, Math.min(CLOSE_MAX_PX, height * CLOSE_SHARE));
}

export class SheetDrag {
  /** The sheet's travel down from where it rests, in px; negative when pulled up past it. */
  offset = 0;
  private phase: Phase = "idle";
  private grip: SheetGrip = "handle";
  private startX = 0;
  private startY = 0;
  /** Where the finger was when the sheet began to follow it. */
  private originY = 0;
  private lastY = 0;
  private lastT = 0;
  /** px per ms, positive down. */
  private speed = 0;

  get isDragging(): boolean {
    return this.phase === "dragging";
  }

  /** A finger down at (`x`, `y`) at time `t` (ms). */
  start(x: number, y: number, t: number, grip: SheetGrip): void {
    this.phase = "deciding";
    this.grip = grip;
    this.startX = x;
    this.startY = y;
    this.lastY = y;
    this.lastT = t;
    this.speed = 0;
    this.offset = 0;
  }

  /**
   * The finger moved. `contentAtTop`: the content under the finger sits at its
   * top (always true on the grabber). `canTake`: the browser still lets the
   * gesture be taken from its scroll (a touchmove still cancelable).
   */
  move(x: number, y: number, t: number, contentAtTop: boolean, canTake: boolean): SheetMove {
    if (t > this.lastT) {
      const now = (y - this.lastY) / (t - this.lastT);
      this.speed = this.speed * 0.2 + now * 0.8;
    }
    const goesDown = y > this.lastY;
    this.lastY = y;
    this.lastT = t;
    switch (this.phase) {
      case "dragging":
        this.follow(y);
        return "drag";
      case "scrolling":
        // The content reached its top with the finger still going down: the sheet takes over from here.
        if (goesDown && contentAtTop && canTake) return this.begin(y);
        return "scroll";
      case "deciding":
        if (!canTake) {
          this.phase = "scrolling";
          return "scroll";
        }
        return this.decide(x, y, contentAtTop);
      default:
        // Let go sideways: off the content the page behind still stays put.
        return this.grip === "handle" ? "hold" : "none";
    }
  }

  /** The finger lifted at time `t` from a sheet `height` px tall: close, spring back, or nothing was dragged. */
  end(t: number, height: number): SheetRelease {
    const wasDragging = this.phase === "dragging";
    this.phase = "idle";
    if (!wasDragging) return "none";
    if (this.offset > closeDistance(height)) return "close";
    if (this.speedDown(t) > FLICK_SPEED && this.offset > FLICK_MIN_PX) return "close";
    return "back";
  }

  /** The finger's speed down as it lifts at time `t`, in px per ms: none if it held still a moment first. */
  speedDown(t: number): number {
    return t - this.lastT > STILL_MS ? 0 : Math.max(0, this.speed);
  }

  /** The touch was taken away (a second finger, the system): back to rest. */
  cancel(): SheetRelease {
    const wasDragging = this.phase === "dragging";
    this.phase = "idle";
    return wasDragging ? "back" : "none";
  }

  private decide(x: number, y: number, contentAtTop: boolean): SheetMove {
    const dx = x - this.startX;
    const dy = y - this.startY;
    const isHandle = this.grip === "handle";
    if (Math.abs(dx) < SHEET_SLOP && Math.abs(dy) < SHEET_SLOP) {
      // Undecided: a move that may drag is held, so the page's own bounce never starts under the finger.
      if (isHandle) return "hold";
      return dy > 0 && contentAtTop ? "hold" : "scroll";
    }
    if (Math.abs(dx) > Math.abs(dy)) {
      this.phase = "idle";
      return isHandle ? "hold" : "none";
    }
    if (isHandle || (dy > 0 && contentAtTop)) return this.begin(this.startY + Math.sign(dy) * SHEET_SLOP);
    this.phase = "scrolling";
    return "scroll";
  }

  private begin(originY: number): SheetMove {
    this.phase = "dragging";
    this.originY = originY;
    this.follow(this.lastY);
    return "drag";
  }

  private follow(y: number) {
    const travel = y - this.originY;
    this.offset = travel >= 0 ? travel : -rubberBand(-travel);
  }
}
