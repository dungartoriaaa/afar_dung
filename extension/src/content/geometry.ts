// Shapes for Claude's cursor (overlay.ts): how long a glide takes, where the
// label chip sits next to the cursor, and boxes from CDP's quads. Everything
// is in CSS pixels of the top frame's viewport, as CDP's Input and DOM
// methods give them, so one overlay in the top frame covers its iframes too.

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const GLIDE_MIN_MS = 250;
export const GLIDE_MAX_MS = 330;
/** Ease-out (cubic): fast away from the last spot, settling on the target. */
export const GLIDE_EASING = "cubic-bezier(0.215, 0.61, 0.355, 1)";
/** The chip's gap from the cursor's tip. */
const CHIP_GAP = { x: 18, y: 20 };
const EDGE = 6;

/** A longer way takes a little longer, within 250 to 330 ms; with reduced motion the cursor jumps. */
export function glideMs(from: Point, to: Point, isReduced: boolean): number {
  if (isReduced) return 0;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  return Math.round(GLIDE_MIN_MS + Math.min(GLIDE_MAX_MS - GLIDE_MIN_MS, distance / 12));
}

/**
 * The chip's top-left, relative to the cursor's tip: below and to the right,
 * flipped to the left or above when it would leave the viewport.
 */
export function chipOffset(at: Point, chip: { width: number; height: number }, viewport: { width: number; height: number }): Point {
  const x = at.x + CHIP_GAP.x + chip.width + EDGE > viewport.width ? -CHIP_GAP.x - chip.width + 4 : CHIP_GAP.x;
  const y = at.y + CHIP_GAP.y + chip.height + EDGE > viewport.height ? -CHIP_GAP.y - chip.height + 8 : CHIP_GAP.y;
  return { x, y };
}

/** The bounds of a CDP quad (x1,y1 ... x4,y4), or undefined for a malformed one. */
export function quadBox(quad: readonly number[] | undefined): Box | undefined {
  if (!quad || quad.length < 8 || quad.some((n) => !Number.isFinite(n))) return undefined;
  const xs = [quad[0]!, quad[2]!, quad[4]!, quad[6]!];
  const ys = [quad[1]!, quad[3]!, quad[5]!, quad[7]!];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The centre of a quad, where act.ts presses (the mean of its corners). */
export function quadCentre(quad: readonly number[] | undefined): Point | undefined {
  if (!quadBox(quad)) return undefined;
  const q = quad!;
  return { x: (q[0]! + q[2]! + q[4]! + q[6]!) / 4, y: (q[1]! + q[3]! + q[5]! + q[7]!) / 4 };
}

/** Whether a point falls on a box grown by `margin`: the Stop pill steps aside for Claude's own input there. */
export function covers(box: Box, point: Point, margin = 6): boolean {
  return point.x >= box.x - margin && point.x <= box.x + box.width + margin && point.y >= box.y - margin && point.y <= box.y + box.height + margin;
}

/** Where the typing caret pulses: just inside the field's left edge, two thirds of its height. */
export function caretBox(field: Box): Box {
  const height = Math.max(12, Math.min(28, field.height * 0.6));
  return { x: field.x + Math.min(12, field.width / 4), y: field.y + (field.height - height) / 2, width: 2, height };
}
