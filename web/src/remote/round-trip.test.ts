import { describe, expect, it } from "vitest";

import { IN_A_ROW, RoundTrips, SLOW_MS, STUCK_MS, type Slowness } from "./round-trip";

function trips() {
  let now = 0;
  const due: { at: number; fn: () => void }[] = [];
  const shown: Slowness[] = [];
  const rt = new RoundTrips(slowness => void shown.push(slowness), {
    now: () => now,
    after: (ms, fn) => {
      const timer = { at: now + ms, fn };
      due.push(timer);
      return () => void due.splice(due.indexOf(timer), 1);
    },
  });
  const pass = (ms: number) => {
    now += ms;
    for (const timer of due.filter(t => t.at <= now)) {
      due.splice(due.indexOf(timer), 1);
      timer.fn();
    }
  };
  return { rt, shown, pass };
}

describe("the slow hint", () => {
  /** One round trip of `ms`, the relay storing the ping after `storedMs` when given. */
  function trip(t: ReturnType<typeof trips>, ms: number, seq?: number, storedMs?: number) {
    t.rt.pinged();
    if (seq !== undefined) t.rt.sealed(seq);
    if (storedMs !== undefined) {
      t.pass(storedMs);
      t.rt.stored(seq!);
      t.pass(ms - storedMs);
    } else t.pass(ms);
    t.rt.answered();
  }

  it("reads slow only after IN_A_ROW slow round trips, and fine again only after as many quick ones", () => {
    const t = trips();
    trip(t, 200);
    trip(t, SLOW_MS + 500);
    // One slow answer is normal work: nothing shows.
    expect(t.shown.at(-1)).toBeUndefined();
    trip(t, SLOW_MS + 500);
    expect(t.shown.at(-1)).toBe("link");
    trip(t, 300);
    // One quick answer does not clear it either: no flapping.
    expect(t.shown.at(-1)).toBe("link");
    trip(t, 300);
    expect(t.shown.at(-1)).toBeUndefined();
    expect(IN_A_ROW).toBe(2);
  });

  it("never flaps on slow and quick answers taking turns", () => {
    const t = trips();
    for (let i = 0; i < 6; i++) trip(t, i % 2 ? SLOW_MS + 1000 : 200);
    expect(t.shown.every(s => s === undefined)).toBe(true);
    trip(t, SLOW_MS + 1000);
    trip(t, SLOW_MS + 1000);
    for (let i = 0; i < 6; i++) trip(t, i % 2 ? 200 : SLOW_MS + 1000);
    expect(t.shown.slice(-7).every(s => s === "link")).toBe(true);
  });

  it("reads slow at once when a ping stays unanswered past STUCK_MS; times the first of several pings", () => {
    const t = trips();
    t.rt.pinged();
    t.pass(1000);
    t.rt.pinged();
    t.pass(STUCK_MS - 1000 - 1);
    expect(t.shown).toEqual([]);
    t.pass(1);
    expect(t.shown).toEqual(["link"]);
    t.rt.answered();
    expect(t.shown.at(-1)).toBe("link");
    trip(t, 100);
    trip(t, 100);
    expect(t.shown.at(-1)).toBeUndefined();
  });

  it("blames the computer when the relay took the ping at once and the answers were late", () => {
    const t = trips();
    trip(t, SLOW_MS + 250, 7, 250);
    trip(t, SLOW_MS + 250, 8, 250);
    expect(t.shown.at(-1)).toBe("computer");
  });

  it("blames the link when the relay's receipt took most of the time, or never came, and follows the part that is slow", () => {
    const t = trips();
    trip(t, 3_500, 3, 2_500);
    trip(t, SLOW_MS + 100, 4);
    expect(t.shown.at(-1)).toBe("link");
    // Still slow, now the computer's part: the hint says so at once.
    trip(t, SLOW_MS + 250, 5, 250);
    expect(t.shown.at(-1)).toBe("computer");
  });

  it("times only the ping's own receipt, not another message's", () => {
    const t = trips();
    t.rt.pinged();
    t.rt.sealed(5);
    t.rt.sealed(6);
    t.pass(100);
    t.rt.stored(6);
    t.pass(STUCK_MS);
    expect(t.shown).toEqual(["link"]);
  });

  it("starts afresh when the relay link goes down, and an answer with no ping out changes nothing", () => {
    const t = trips();
    trip(t, SLOW_MS + 1);
    t.rt.pinged();
    t.rt.reset();
    t.pass(STUCK_MS * 2);
    t.rt.answered();
    t.rt.stored(1);
    // The slow answer before the drop does not count toward the next: one more is not enough.
    trip(t, SLOW_MS + 1);
    expect(t.shown.at(-1)).toBeUndefined();
  });
});

describe("timed round trips", () => {
  it("tells the whole trip and the link's share up to the relay's receipt, the whole alone without one", () => {
    let now = 0;
    const timed: [number, number | undefined][] = [];
    const rt = new RoundTrips(() => undefined, { now: () => now, after: () => () => undefined }, (whole, link) => void timed.push([whole, link]));
    rt.pinged();
    rt.sealed(7);
    now += 120;
    rt.stored(7);
    now += 380;
    rt.answered();
    rt.pinged();
    now += 900;
    rt.answered();
    expect(timed).toEqual([[500, 120], [900, undefined]]);
  });
});
