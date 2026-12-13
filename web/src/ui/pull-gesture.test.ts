import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BOTTOM_REST_MS, GLIDE_MS, PULL_MAX, PULL_SLOP, PULL_THRESHOLD, PullGesture, pullEdgeAt, resisted, waitForAnswer, type ListAtTouch } from "./pull-gesture";

/** A pull from the top of a list, straight down by `dy`, released. */
function pull(dy: number) {
  const gesture = new PullGesture();
  gesture.start(100, 200, "top");
  for (let y = 0; y <= dy; y += 10) gesture.move(100, 200 + y, true);
  gesture.move(100, 200 + dy, true);
  return gesture;
}

describe("resisted", () => {
  it("follows the finger, harder further on, never past the most", () => {
    expect(resisted(0)).toBe(0);
    expect(resisted(-20)).toBe(0);
    expect(resisted(40)).toBeGreaterThan(20);
    expect(resisted(80) - resisted(40)).toBeLessThan(resisted(40));
    expect(resisted(10_000)).toBeLessThanOrEqual(PULL_MAX);
  });

  it("reaches the threshold only after a deliberate pull, about 100 px of finger as on iOS", () => {
    expect(resisted(85 - PULL_SLOP)).toBeLessThan(PULL_THRESHOLD);
    expect(resisted(104 - PULL_SLOP)).toBeGreaterThan(PULL_THRESHOLD);
  });
});

describe("PullGesture", () => {
  it("does not refresh when the browser cancels an armed pull", () => {
    const gesture = pull(160);
    expect(gesture.distance).toBeGreaterThanOrEqual(PULL_THRESHOLD);
    expect(gesture.end(true)).toBe("cancel");
    expect(gesture.phase).toBe("idle");
  });

  it("refreshes when released past the threshold, and rests once the refresh is over", () => {
    const gesture = pull(160);
    expect(gesture.distance).toBeGreaterThanOrEqual(PULL_THRESHOLD);
    expect(gesture.end()).toBe("refresh");
    expect(gesture.phase).toBe("refreshing");
    gesture.finish();
    expect(gesture.phase).toBe("idle");
    expect(gesture.distance).toBe(0);
  });

  it("goes back without refreshing when released early", () => {
    const gesture = pull(60);
    expect(gesture.phase).toBe("pulling");
    expect(gesture.end()).toBe("cancel");
    expect(gesture.phase).toBe("idle");
    expect(gesture.distance).toBe(0);
  });

  it("holds the page's own scroll only while the touch is a pull", () => {
    const gesture = new PullGesture();
    gesture.start(100, 200, "top");
    expect(gesture.move(100, 202, true)).toBe(true);
    expect(gesture.move(100, 200 + PULL_SLOP + 20, true)).toBe(true);
    expect(gesture.phase).toBe("pulling");
  });

  it("never starts in the middle of a list, so scrolling content is left alone", () => {
    const gesture = new PullGesture();
    gesture.start(100, 200, undefined);
    expect(gesture.move(100, 400, true)).toBe(false);
    expect(gesture.end()).toBe("none");
    expect(gesture.distance).toBe(0);
  });

  it("lets go when the list leaves its top or text gets selected mid-pull", () => {
    const gesture = new PullGesture();
    gesture.start(100, 200, "top");
    gesture.move(100, 260, true);
    expect(gesture.move(100, 300, false)).toBe(false);
    expect(gesture.phase).toBe("idle");
    expect(gesture.move(100, 400, true)).toBe(false);
    expect(gesture.end()).toBe("none");
  });

  it("lets a first move up, which scrolls the list, go for good", () => {
    const gesture = new PullGesture();
    gesture.start(100, 200, "top");
    expect(gesture.move(100, 180, true)).toBe(false);
    expect(gesture.move(100, 400, true)).toBe(false);
    expect(gesture.end()).toBe("none");
  });

  it("leaves a sideways swipe alone, as on an image", () => {
    const gesture = new PullGesture();
    gesture.start(100, 200, "top");
    expect(gesture.move(160, 210, true)).toBe(false);
    expect(gesture.move(160, 400, true)).toBe(false);
    expect(gesture.phase).toBe("idle");
  });

  it("takes a tap for a tap", () => {
    const gesture = new PullGesture();
    gesture.start(100, 200, "top");
    gesture.move(101, 202, true);
    expect(gesture.end()).toBe("none");
  });

  it("ignores another pull while a refresh runs", () => {
    const gesture = pull(160);
    gesture.end();
    gesture.start(100, 200, "top");
    expect(gesture.move(100, 400, true)).toBe(false);
    expect(gesture.end()).toBe("none");
    expect(gesture.phase).toBe("refreshing");
  });
});

describe("PullGesture, a small or quick drag", () => {
  it("never refreshes from a short drag, however it ends", () => {
    for (const dy of [20, 50, 80]) expect(pull(dy).end()).not.toBe("refresh");
  });

  it("goes back when pulled past the threshold and back under it before the release", () => {
    const gesture = pull(160);
    gesture.move(100, 200 + 40, true);
    expect(gesture.distance).toBeLessThan(PULL_THRESHOLD);
    expect(gesture.end()).toBe("cancel");
  });
});

describe("PullGesture past the bottom edge", () => {
  /** A pull from the end of a thread, straight up by `dy`. */
  function pullUp(dy: number) {
    const gesture = new PullGesture();
    gesture.start(100, 600, "bottom");
    for (let y = 0; y <= dy; y += 10) gesture.move(100, 600 - y, true);
    gesture.move(100, 600 - dy, true);
    return gesture;
  }

  it("needs a longer, harder pull than the top: about 160 px of finger", () => {
    expect(resisted(150 - PULL_SLOP, "bottom")).toBeLessThan(PULL_THRESHOLD);
    expect(resisted(166 - PULL_SLOP, "bottom")).toBeGreaterThan(PULL_THRESHOLD);
    expect(resisted(100, "bottom")).toBeLessThan(resisted(100, "top"));
  });

  it("refreshes after a long pull up past the end, and goes back from a small or medium one", () => {
    const far = pullUp(200);
    expect(far.edge).toBe("bottom");
    expect(far.end()).toBe("refresh");
    expect(pullUp(50).end()).toBe("cancel");
    expect(pullUp(120).end()).toBe("cancel");
  });

  it("goes back when pulled past the point and back under it before the release", () => {
    const gesture = pullUp(220);
    gesture.move(100, 600 - 100, true);
    expect(gesture.end()).toBe("cancel");
  });

  it("lets a first move down, which scrolls back through the thread, go for good", () => {
    const gesture = new PullGesture();
    gesture.start(100, 600, "bottom");
    expect(gesture.move(100, 620, true)).toBe(false);
    expect(gesture.move(100, 300, true)).toBe(false);
    expect(gesture.end()).toBe("none");
  });
});

describe("pullEdgeAt", () => {
  const still: ListAtTouch = { scrollTop: 0, scrollHeight: 2_000, clientHeight: 600, fingers: 1, isOnText: false, sinceScrollMs: 1_000, isCovered: false };
  const both = { top: true, bottom: true };
  const end = { ...still, scrollTop: 1_400 };

  it("pulls from the edge the list sits at, within a pixel", () => {
    expect(pullEdgeAt(still, both)).toBe("top");
    expect(pullEdgeAt({ ...still, scrollTop: 0.5 }, both)).toBe("top");
    expect(pullEdgeAt(end, both)).toBe("bottom");
    expect(pullEdgeAt({ ...still, scrollTop: 1_399.4 }, both)).toBe("bottom");
    expect(pullEdgeAt({ ...still, scrollTop: 700 }, both)).toBeUndefined();
  });

  it("counts iOS's bounce past either edge as there", () => {
    expect(pullEdgeAt({ ...still, scrollTop: -30 }, both)).toBe("top");
    expect(pullEdgeAt({ ...still, scrollTop: 1_440 }, both)).toBe("bottom");
  });

  it("only pulls from the edges asked for: a list has no bottom pull, a thread's top waits for its older pages", () => {
    expect(pullEdgeAt(end, { top: true, bottom: false })).toBeUndefined();
    expect(pullEdgeAt(still, { top: false, bottom: true })).toBeUndefined();
    const short = { ...still, scrollHeight: 500, clientHeight: 600 };
    expect(pullEdgeAt(short, both)).toBe("top");
    expect(pullEdgeAt(short, { top: false, bottom: true })).toBe("bottom");
  });

  it("pulls from a thread's end only once it has rested there, never straight out of a glide", () => {
    expect(pullEdgeAt({ ...end, sinceScrollMs: GLIDE_MS + 50 }, both)).toBeUndefined();
    expect(pullEdgeAt({ ...end, sinceScrollMs: BOTTOM_REST_MS - 1 }, both)).toBeUndefined();
    expect(pullEdgeAt({ ...end, sinceScrollMs: BOTTOM_REST_MS }, both)).toBe("bottom");
    expect(pullEdgeAt({ ...still, sinceScrollMs: GLIDE_MS }, both)).toBe("top");
  });

  it("never pulls while the list still glides, with two fingers, with text in play, or under a sheet or the grown box", () => {
    expect(pullEdgeAt({ ...still, sinceScrollMs: GLIDE_MS - 1 }, both)).toBeUndefined();
    expect(pullEdgeAt({ ...still, fingers: 2 }, both)).toBeUndefined();
    expect(pullEdgeAt({ ...still, isOnText: true }, both)).toBeUndefined();
    expect(pullEdgeAt({ ...still, isCovered: true }, both)).toBeUndefined();
    expect(pullEdgeAt({ ...end, isCovered: true }, both)).toBeUndefined();
  });
});

describe("waitForAnswer", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("resolves true once the answer is in, not before the shortest wait", async () => {
    let answer!: () => void;
    const result = waitForAnswer(new Promise<void>(resolve => (answer = resolve)), 8_000, 500);
    await vi.advanceTimersByTimeAsync(300);
    answer();
    let settled: boolean | undefined;
    void result.then(value => (settled = value));
    await vi.advanceTimersByTimeAsync(100);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(100);
    expect(settled).toBe(true);
  });

  it("ends on the first answer, however long the shortest wait has been over", async () => {
    let answer!: () => void;
    const result = waitForAnswer(new Promise<void>(resolve => (answer = resolve)), 8_000, 500);
    await vi.advanceTimersByTimeAsync(1_234);
    let settled: boolean | undefined;
    void result.then(value => (settled = value));
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
  });

  it("resolves false when no answer comes in time", async () => {
    const result = waitForAnswer(new Promise(() => {}), 8_000, 500);
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(result).resolves.toBe(false);
  });
});
