import { describe, expect, it } from "vitest";

import { clampPan, doubleTap, isDoubleTap, MAX_ZOOM, pinch, release, TAP_ZOOM, turn, zoomAt } from "./viewer-gestures";

const box = { width: 400, height: 800 };
const rest = { zoom: 1, pan: { x: 0, y: 0 } };

describe("viewer gestures", () => {
  it("turns the page past a quarter of the width or on a flick, and closes on a drag down", () => {
    expect(release({ dx: -120, dy: 10, ms: 400 }, 1, box)).toBe("next");
    expect(release({ dx: 120, dy: 0, ms: 400 }, 1, box)).toBe("prev");
    expect(release({ dx: -40, dy: 0, ms: 50 }, 1, box)).toBe("next");
    expect(release({ dx: -40, dy: 0, ms: 400 }, 1, box)).toBe("stay");
    expect(release({ dx: 10, dy: 200, ms: 400 }, 1, box)).toBe("close");
    expect(release({ dx: 0, dy: 60, ms: 60 }, 1, box)).toBe("close");
    // Zoomed in, a drag only panned.
    expect(release({ dx: -300, dy: 0, ms: 100 }, 2, box)).toBe("stay");
  });

  it("does not wrap past either end", () => {
    expect(turn(0, "prev", 3)).toBe(0);
    expect(turn(0, "next", 3)).toBe(1);
    expect(turn(2, "next", 3)).toBe(2);
    expect(turn(1, "close", 3)).toBe(1);
  });

  it("keeps a zoomed image's edges on screen and pins it at 1x", () => {
    expect(clampPan({ x: 500, y: -900 }, 2, box)).toEqual({ x: 200, y: -400 });
    expect(clampPan({ x: 30, y: 30 }, 1, box)).toEqual({ x: 0, y: 0 });
  });

  it("zooms around the point tapped twice, and back out", () => {
    expect(isDoubleTap({ at: 0, point: { x: 10, y: 10 } }, 200, { x: 20, y: 15 })).toBe(true);
    expect(isDoubleTap({ at: 0, point: { x: 10, y: 10 } }, 500, { x: 10, y: 10 })).toBe(false);
    expect(isDoubleTap({ at: 0, point: { x: 10, y: 10 } }, 100, { x: 90, y: 10 })).toBe(false);
    const zoomed = doubleTap(rest, { x: 100, y: 0 }, box);
    expect(zoomed.zoom).toBe(TAP_ZOOM);
    // The tapped point stays under the finger: 100 - (100 - 0) * 2.5.
    expect(zoomed.pan).toEqual({ x: -150, y: 0 });
    expect(doubleTap(zoomed, { x: 0, y: 0 }, box)).toEqual(rest);
  });

  it("pinches between 1x and the most, following the fingers' middle", () => {
    const start = { ...rest, distance: 100, center: { x: 0, y: 0 } };
    expect(pinch(start, 200, { x: 0, y: 0 }, box)).toEqual({ zoom: 2, pan: { x: 0, y: 0 } });
    expect(pinch(start, 2000, { x: 0, y: 0 }, box).zoom).toBe(MAX_ZOOM);
    expect(pinch(start, 10, { x: 0, y: 0 }, box)).toEqual(rest);
    expect(pinch(start, 200, { x: 50, y: 20 }, box).pan).toEqual({ x: 50, y: 20 });
    expect(zoomAt({ zoom: 2, pan: { x: 0, y: 0 } }, 1, { x: 100, y: 100 }, box)).toEqual(rest);
  });
});
