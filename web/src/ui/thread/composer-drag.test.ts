import { describe, expect, it } from "vitest";

import { ComposerDrag, GRIP_SLOP, stretched } from "./composer-drag";

const MIN = 44;
const MAX = 544;

/** A finger on the grip from y 700 moved to `y` in steps, `msPerPx` slow, released `restMs` later. */
function drag(fromHeight: number, toY: number, opts: { msPerPx?: number; restMs?: number } = {}) {
  const grip = new ComposerDrag();
  const msPerPx = opts.msPerPx ?? 4;
  grip.start(700, 0, fromHeight);
  const step = toY < 700 ? -5 : 5;
  let t = 0;
  for (let y = 700 + step; step < 0 ? y >= toY : y <= toY; y += step) {
    t += Math.abs(step) * msPerPx;
    grip.move(y, t, MIN, MAX);
  }
  return { grip, release: () => grip.end(t + (opts.restMs ?? 0), MIN, MAX) };
}

describe("stretched", () => {
  it("gives less and less past an end, within a bound", () => {
    expect(stretched(0)).toBe(0);
    expect(stretched(30)).toBeLessThan(30);
    expect(stretched(10_000)).toBeLessThanOrEqual(24);
  });
});

describe("ComposerDrag", () => {
  it("grows with the finger going up", () => {
    const { grip } = drag(MIN, 500);
    expect(grip.height).toBe(MIN + 200);
  });

  it("grows to the tallest when let go a third of the way up, and back when let go short of it", () => {
    expect(drag(MIN, 520, { restMs: 200 }).release()).toBe("expand");
    expect(drag(MIN, 600, { restMs: 200 }).release()).toBe("collapse");
  });

  it("follows a quick flick up past where the finger stopped", () => {
    expect(drag(MIN, 560, { msPerPx: 0.3 }).release()).toBe("expand");
  });

  it("shrinks back when the grown field is dragged a third of the way down or flicked down", () => {
    expect(drag(MAX, 880, { restMs: 200 }).release()).toBe("collapse");
    expect(drag(MAX, 820, { msPerPx: 0.2 }).release()).toBe("collapse");
    expect(drag(MAX, 760, { restMs: 200 }).release()).toBe("expand");
  });

  it("stretches only a little past the tallest and the shortest", () => {
    expect(drag(MIN, 0).grip.height).toBeLessThanOrEqual(MAX + 24);
    expect(drag(MIN, 900).grip.height).toBeGreaterThanOrEqual(MIN - 24);
  });

  it("takes a press that never moved past the slop for a tap", () => {
    const grip = new ComposerDrag();
    grip.start(700, 0, MIN);
    grip.move(700 - GRIP_SLOP + 1, 16, MIN, MAX);
    expect(grip.height).toBe(MIN);
    expect(grip.end(32, MIN, MAX)).toBe("tap");
  });
});
