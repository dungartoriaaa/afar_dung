import { describe, expect, it } from "vitest";

import { BLACK_HOLD_MS, BlackFrameWatch, isBlackSample, meanLuma } from "./camera-watch";

const rgba = (...pixels: [number, number, number][]) => pixels.flatMap(([r, g, b]) => [r, g, b, 255]);
const picture = { luma: 90, isTrackMuted: false, isTrackEnded: false };

describe("meanLuma", () => {
  it("is 0 for black frames and 255 for white ones", () => {
    expect(meanLuma(rgba([0, 0, 0], [0, 0, 0]))).toBe(0);
    expect(meanLuma(rgba([255, 255, 255]))).toBeCloseTo(255);
    expect(meanLuma([])).toBe(0);
  });

  it("weighs green most, as the eye does", () => {
    expect(meanLuma(rgba([0, 255, 0]))).toBeGreaterThan(meanLuma(rgba([255, 0, 0])));
    expect(meanLuma(rgba([255, 0, 0]))).toBeGreaterThan(meanLuma(rgba([0, 0, 255])));
  });
});

describe("isBlackSample", () => {
  it("takes a picture for a picture, even a dark one with sensor noise", () => {
    expect(isBlackSample(picture)).toBe(false);
    expect(isBlackSample({ ...picture, luma: 6 })).toBe(false);
  });

  it("calls black a black frame, a frame with no size yet, and a muted or ended track", () => {
    expect(isBlackSample({ ...picture, luma: 0 })).toBe(true);
    expect(isBlackSample({ ...picture, luma: undefined })).toBe(true);
    expect(isBlackSample({ ...picture, isTrackMuted: true })).toBe(true);
    expect(isBlackSample({ ...picture, isTrackEnded: true })).toBe(true);
  });
});

/** Feeds one sample a second, as the scanner does, and keeps what the watch said at each. */
function feed(watch: BlackFrameWatch, blacks: boolean[], from = 0): string[] {
  return blacks.map((isBlack, i) => watch.see(from + i * 1_000, isBlack));
}

describe("BlackFrameWatch", () => {
  it("opens the camera again after about 2 s of black, then shows the way out after 2 s more", () => {
    const watch = new BlackFrameWatch();
    expect(feed(watch, [true, true, true, true, true, true, true])).toEqual(["none", "none", "restart", "none", "none", "stuck", "none"]);
  });

  it("does nothing while the picture comes", () => {
    expect(feed(new BlackFrameWatch(), [false, false, false, false])).toEqual(["none", "none", "none", "none"]);
  });

  it("needs black the whole time: one picture starts the count again", () => {
    expect(feed(new BlackFrameWatch(), [true, true, false, true, true, true])).toEqual(["none", "none", "none", "none", "none", "restart"]);
  });

  it("takes the way out away once a picture comes, and a later black spell gets its own restart", () => {
    const watch = new BlackFrameWatch();
    expect(feed(watch, [true, true, true, true, true, true])).toContain("stuck");
    expect(watch.see(6_000, false)).toBe("clear");
    expect(feed(watch, [true, true, true], 7_000)).toEqual(["none", "none", "restart"]);
  });

  it("does not take a return to the page for a long black spell", () => {
    const watch = new BlackFrameWatch();
    expect(watch.see(0, true)).toBe("none");
    // Hidden for a minute: no samples, iOS muted the camera.
    expect(watch.see(60_000, true)).toBe("none");
    expect(watch.see(61_000, true)).toBe("none");
    expect(watch.see(62_000, true)).toBe("restart");
  });

  it("shows the way out at once when the camera cannot be opened again, only once", () => {
    const watch = new BlackFrameWatch();
    expect(feed(watch, [true, true, true])).toEqual(["none", "none", "restart"]);
    expect(watch.giveUp()).toBe("stuck");
    expect(watch.giveUp()).toBe("none");
    expect(watch.see(3_000 + BLACK_HOLD_MS, true)).toBe("none");
  });
});
