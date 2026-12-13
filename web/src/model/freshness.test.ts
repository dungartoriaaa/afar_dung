import { describe, expect, it } from "vitest";

import { AWAY_MS, CatchUp, QUIET_MS, STALL_MOST_MS, STALL_MS, StallWatch } from "./freshness";

function setup(isDesktop = true) {
  let now = 1_000_000;
  const reads: number[] = [];
  let asks = 0;
  const catchUp = new CatchUp(quietMs => reads.push(quietMs), () => asks++, () => isDesktop, () => now);
  return { catchUp, reads, asks: () => asks, later: (ms: number) => (now += ms) };
}

describe("CatchUp", () => {
  it("asks what changed when the app comes back after a while away, on a computer and a phone alike", () => {
    for (const isDesktop of [true, false]) {
      const { catchUp, asks, later } = setup(isDesktop);
      catchUp.shown(false);
      later(AWAY_MS);
      catchUp.shown(true);
      expect(asks()).toBe(1);
    }
  });

  it("leaves a quick switch between windows alone, and asks once per return", () => {
    const { catchUp, asks, later } = setup();
    catchUp.left();
    later(AWAY_MS - 1);
    catchUp.shown(true);
    expect(asks()).toBe(0);
    catchUp.left();
    later(AWAY_MS + 5_000);
    catchUp.shown(true);
    catchUp.shown(true);
    expect(asks()).toBe(1);
  });

  it("counts the time away from when it first left, hidden then blurred", () => {
    const { catchUp, asks, later } = setup();
    catchUp.shown(false);
    later(AWAY_MS - 1_000);
    catchUp.left();
    later(1_000);
    catchUp.shown(true);
    expect(asks()).toBe(1);
  });

  it("reads again on its ticks only on a computer in view, and only after a quiet link", () => {
    const { catchUp, reads } = setup();
    catchUp.tick(false);
    catchUp.tick(true);
    expect(reads).toEqual([QUIET_MS]);
    const phone = setup(false);
    phone.catchUp.tick(true);
    expect(phone.reads).toEqual([]);
  });
});

describe("StallWatch", () => {
  function watch() {
    let now = 0;
    const asked: number[] = [];
    const stall = new StallWatch(() => asked.push(now), () => now);
    return { stall, asked, at: (ms: number) => (now = ms) };
  }

  it("asks once a working thread has heard nothing for a while, then less and less often", () => {
    const { stall, asked, at } = watch();
    const rows = ["a"];
    for (let ms = 0; ms <= 400_000; ms += 5_000) {
      at(ms);
      stall.seen(true, [rows, 1]);
    }
    expect(asked.slice(0, 4)).toEqual([STALL_MS, STALL_MS * 3, STALL_MS * 7, STALL_MS * 15]);
    const gaps = asked.slice(1).map((ms, i) => ms - asked[i]!);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(STALL_MOST_MS);
  });

  it("starts over whenever a row or the status arrives", () => {
    const { stall, asked, at } = watch();
    stall.seen(true, ["rows-1", 1]);
    at(STALL_MS - 5_000);
    stall.seen(true, ["rows-2", 1]);
    at(STALL_MS + 5_000);
    stall.seen(true, ["rows-2", 1]);
    expect(asked).toEqual([]);
    at(2 * STALL_MS - 5_000);
    stall.seen(true, ["rows-2", 1]);
    expect(asked).toEqual([2 * STALL_MS - 5_000]);
    at(2 * STALL_MS);
    stall.seen(true, ["rows-2", 2]);
    at(3 * STALL_MS);
    stall.seen(true, ["rows-2", 2]);
    expect(asked).toHaveLength(2);
  });

  it("never asks while the session is not working", () => {
    const { stall, asked, at } = watch();
    for (let ms = 0; ms <= 200_000; ms += 5_000) {
      at(ms);
      stall.seen(false, ["rows"]);
    }
    expect(asked).toEqual([]);
  });
});
