import { describe, expect, it } from "vitest";
import { FRESH_MS, PAUSE_MS, QuickPath, SETTLE_MS } from "./quick-path";

const A = "https://pc.example.ts.net";
const B = "https://relay.example.com";
const C = "http://10.0.0.5:8787";

function setup() {
  let now = 1_000_000;
  const quick = new QuickPath(() => now);
  return { quick, pass: (ms: number) => { now += ms; } };
}

describe("QuickPath", () => {
  it("stays until a path answers clearly quicker on more than one answer", () => {
    const { quick } = setup();
    quick.answered(A, 900);
    quick.answered(B, 100);
    expect(quick.pick(A, [A, B])).toBeUndefined();
    quick.answered(A, 950);
    expect(quick.pick(A, [A, B])).toBeUndefined();
    quick.answered(B, 120);
    expect(quick.pick(A, [A, B])).toEqual({ relay: B, because: "quicker" });
  });

  it("never moves between two paths that are about as quick", () => {
    const { quick } = setup();
    for (const ms of [200, 220, 210]) quick.answered(A, ms);
    for (const ms of [60, 70, 65]) quick.answered(B, ms);
    // Less than half the time, but less than MARGIN_MS quicker.
    expect(quick.pick(A, [A, B])).toBeUndefined();
    for (const ms of [700, 720, 710]) quick.answered(A, ms);
    // More than 300 ms quicker, but more than half the time.
    for (const ms of [380, 370, 375]) quick.answered(B, ms);
    expect(quick.pick(A, [A, B])).toBeUndefined();
  });

  it("judges on the median, so one odd answer moves nothing", () => {
    const { quick } = setup();
    for (const ms of [100, 3_000, 110]) quick.answered(A, ms);
    for (const ms of [80, 90, 85]) quick.answered(B, ms);
    expect(quick.timeOf(A)).toBe(110);
    expect(quick.pick(A, [A, B])).toBeUndefined();
  });

  it("uses the midpoint with two fresh answers before moving the link", () => {
    const { quick } = setup();
    for (const ms of [100, 700]) quick.answered(A, ms);
    for (const ms of [200, 200]) quick.answered(B, ms);
    expect(quick.timeOf(A)).toBe(400);
    expect(quick.pick(A, [A, B])).toBeUndefined();
  });

  it("picks the quickest of several quicker paths", () => {
    const { quick } = setup();
    for (const ms of [1_000, 1_100]) quick.answered(A, ms);
    for (const ms of [300, 310]) quick.answered(B, ms);
    for (const ms of [120, 130]) quick.answered(C, ms);
    expect(quick.pick(A, [A, B, C])).toEqual({ relay: C, because: "quicker" });
  });

  it("passes over a path that failed until it answers again", () => {
    const { quick } = setup();
    for (const ms of [900, 950]) quick.answered(A, ms);
    for (const ms of [100, 110]) quick.answered(B, ms);
    quick.failed(B);
    expect(quick.pick(A, [A, B])).toBeUndefined();
    quick.answered(B, 100);
    expect(quick.pick(A, [A, B])).toBeUndefined();
    quick.answered(B, 105);
    expect(quick.pick(A, [A, B])).toEqual({ relay: B, because: "quicker" });
  });

  it("forgets answers older than FRESH_MS", () => {
    const { quick, pass } = setup();
    for (const ms of [100, 110]) quick.answered(B, ms);
    pass(FRESH_MS);
    for (const ms of [900, 950]) quick.answered(A, ms);
    expect(quick.pick(A, [A, B])).toEqual({ relay: B, because: "quicker" });
    pass(1);
    quick.answered(B, 100);
    expect(quick.pick(A, [A, B])).toBeUndefined();
    quick.answered(B, 110);
    expect(quick.pick(A, [A, B])).toEqual({ relay: B, because: "quicker" });
  });

  it("settles on a new relay for two minutes even when a third path is already much faster", () => {
    const { quick, pass } = setup();
    quick.landed(B);
    for (const ms of [900, 950]) quick.answered(B, ms);
    for (const ms of [100, 110]) quick.answered(C, ms);
    pass(SETTLE_MS - 1);
    expect(quick.pick(B, [A, B, C])).toBeUndefined();
    pass(1);
    expect(quick.pick(B, [A, B, C])).toEqual({ relay: C, because: "quicker" });
  });

  it("settles after a move, then does not take back the slow path during its pause, doubled each time", () => {
    const { quick, pass } = setup();
    for (const ms of [900, 950]) quick.answered(A, ms);
    for (const ms of [100, 110]) quick.answered(B, ms);
    expect(quick.pick(A, [A, B])?.relay).toBe(B);
    quick.leftSlow(A);
    quick.landed(B);
    // Even quicker on A now: the phone stays on B while settling, then while A is paused.
    for (const ms of [500, 520]) quick.answered(B, ms);
    for (const ms of [50, 60]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])).toBeUndefined();
    pass(SETTLE_MS);
    for (const ms of [50, 60]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])).toBeUndefined();
    pass(PAUSE_MS - SETTLE_MS);
    for (const ms of [500, 520]) quick.answered(B, ms);
    for (const ms of [50, 60]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])).toEqual({ relay: A, because: "quicker" });
    // Left slow a second time: twice the pause.
    quick.landed(A);
    quick.leftSlow(A);
    quick.landed(B);
    pass(PAUSE_MS + SETTLE_MS);
    for (const ms of [500, 520]) quick.answered(B, ms);
    for (const ms of [50, 60]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])).toBeUndefined();
    pass(PAUSE_MS);
    for (const ms of [500, 520]) quick.answered(B, ms);
    for (const ms of [50, 60]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])?.relay).toBe(A);
  });

  it("goes back to an earlier path once it answers as quick again, never forward to a later one", () => {
    const { quick, pass } = setup();
    quick.landed(B);
    pass(SETTLE_MS);
    for (const ms of [120, 130]) quick.answered(B, ms);
    for (const ms of [260, 270]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])).toBeUndefined();
    for (const ms of [140, 150]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B])).toEqual({ relay: A, because: "back" });
    // On A, B about as quick is no reason to move forward.
    for (const ms of [140, 150]) quick.answered(A, ms);
    for (const ms of [120, 130]) quick.answered(B, ms);
    expect(quick.pick(A, [A, B])).toBeUndefined();
  });

  it("with the round trip slow, compares against the whole trip and skips the settle pause", () => {
    const { quick } = setup();
    quick.landed(A);
    // The relay's receipt comes quick: the slow part is after it.
    for (const ms of [150, 160]) quick.answered(A, ms);
    for (const ms of [200, 210]) quick.answered(B, ms);
    expect(quick.pick(A, [A, B])).toBeUndefined();
    expect(quick.pick(A, [A, B], 4_000)).toEqual({ relay: B, because: "quicker" });
    // No other path timed yet: nothing to move to, the hint stays.
    expect(quick.pick(A, [A], 4_000)).toBeUndefined();
  });

  it("does not compare while the path in use has no time of its own and the trip is not slow", () => {
    const { quick } = setup();
    for (const ms of [100, 110]) quick.answered(B, ms);
    expect(quick.pick(A, [A, B])).toBeUndefined();
  });

  it("does not use a slow computer reply to reclaim an earlier but slower relay", () => {
    const { quick } = setup();
    for (const ms of [50, 50]) quick.answered(B, ms);
    for (const ms of [3_100, 3_100]) quick.answered(A, ms);
    expect(quick.pick(B, [A, B], 3_050)).toBeUndefined();
  });
});
