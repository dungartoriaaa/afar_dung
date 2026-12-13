// The image viewer's gesture math, kept apart from the DOM so it can be tested:
// zoom limits, panning that never shows past the image's edges, pinch around
// the fingers, double tap, and what a released swipe means.

export const MAX_ZOOM = 4;
/** How far a double tap zooms in. */
export const TAP_ZOOM = 2.5;
const TAP_MS = 300;
const TAP_SLOP = 24;

export type Point = { x: number; y: number };
export type Box = { width: number; height: number };
export type View = { zoom: number; pan: Point };
export type Outcome = "next" | "prev" | "close" | "stay";

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(1, zoom));

/** A zoomed image moves at most until its edge meets the screen's; at 1x it stays centred. */
export function clampPan(pan: Point, zoom: number, box: Box): Point {
  const maxX = ((zoom - 1) * box.width) / 2;
  const maxY = ((zoom - 1) * box.height) / 2;
  return { x: Math.min(maxX, Math.max(-maxX, pan.x)), y: Math.min(maxY, Math.max(-maxY, pan.y)) };
}

/** Zooms to `next` keeping the image point under `at` (from the screen's centre) where it is. */
export function zoomAt(view: View, next: number, at: Point, box: Box): View {
  const zoom = clampZoom(next);
  const ratio = zoom / view.zoom;
  const pan = { x: at.x - (at.x - view.pan.x) * ratio, y: at.y - (at.y - view.pan.y) * ratio };
  return { zoom, pan: clampPan(pan, zoom, box) };
}

/** Two fingers: the zoom follows their spread, around where they started; the image moves with their middle. */
export function pinch(start: View & { distance: number; center: Point }, distance: number, center: Point, box: Box): View {
  const zoomed = zoomAt(start, start.zoom * (distance / Math.max(1, start.distance)), start.center, box);
  const pan = { x: zoomed.pan.x + center.x - start.center.x, y: zoomed.pan.y + center.y - start.center.y };
  return { zoom: zoomed.zoom, pan: clampPan(pan, zoomed.zoom, box) };
}

/** A second tap close in time and place to the first. */
export function isDoubleTap(previous: { at: number; point: Point } | undefined, at: number, point: Point): boolean {
  return previous !== undefined && at - previous.at <= TAP_MS &&
    Math.abs(point.x - previous.point.x) <= TAP_SLOP && Math.abs(point.y - previous.point.y) <= TAP_SLOP;
}

/** In to TAP_ZOOM where tapped, or back out whole. */
export function doubleTap(view: View, at: Point, box: Box): View {
  return view.zoom > 1 ? { zoom: 1, pan: { x: 0, y: 0 } } : zoomAt(view, TAP_ZOOM, at, box);
}

/**
 * What a finger lifted after dragging `dx`, `dy` in `ms` means at 1x: past a
 * quarter of the width (or flicked) a sideways drag turns the page, and a drag
 * down past a sixth of the height (or flicked) closes. Zoomed in, it only panned.
 */
export function release(drag: { dx: number; dy: number; ms: number }, zoom: number, box: Box): Outcome {
  if (zoom > 1) return "stay";
  const speed = (d: number) => Math.abs(d) / Math.max(1, drag.ms);
  if (Math.abs(drag.dy) > Math.abs(drag.dx)) {
    return drag.dy > box.height / 6 || (drag.dy > 40 && speed(drag.dy) > 0.5) ? "close" : "stay";
  }
  if (Math.abs(drag.dx) > box.width / 4 || (Math.abs(drag.dx) > 30 && speed(drag.dx) > 0.4)) return drag.dx < 0 ? "next" : "prev";
  return "stay";
}

/** The image shown after an outcome: no wrap past either end. */
export function turn(index: number, outcome: Outcome, count: number): number {
  if (outcome === "next") return Math.min(count - 1, index + 1);
  if (outcome === "prev") return Math.max(0, index - 1);
  return index;
}
