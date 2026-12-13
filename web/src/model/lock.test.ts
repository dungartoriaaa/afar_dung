import { describe, expect, it } from "vitest";

import { AWAY_MS, LockClock, isAwayTooLong, isUserVerified } from "./lock";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe("isAwayTooLong", () => {
  it("locks after five minutes away, and when never seen", () => {
    expect(isAwayTooLong(undefined, 1_000)).toBe(true);
    expect(isAwayTooLong(0, AWAY_MS - 1)).toBe(false);
    expect(isAwayTooLong(0, AWAY_MS)).toBe(true);
  });

  it("locks when the clock reads earlier than the last moment seen", () => {
    expect(isAwayTooLong(10 * AWAY_MS, AWAY_MS)).toBe(true);
  });
});

describe("LockClock", () => {
  const T = 1_000_000_000;

  it("lets a reload in use through, but not an app opened after five minutes", () => {
    const clock = new LockClock(memory());
    clock.unlocked(T);
    clock.stillHere(T + 60_000);
    expect(clock.check(T + 90_000)).toBe(false);
    expect(clock.check(T + 60_000 + AWAY_MS)).toBe(true);
  });

  it("stays locked through a reload or a relaunch until the screen lock answers", () => {
    const store = memory();
    const clock = new LockClock(store);
    clock.unlocked(T);
    expect(clock.check(T + AWAY_MS)).toBe(true);
    // Leaving the lock screen and coming back at once: hidden, closed, reopened.
    clock.stillHere(T + AWAY_MS + 1_000);
    expect(new LockClock(store).check(T + AWAY_MS + 2_000)).toBe(true);
    clock.unlocked(T + AWAY_MS + 3_000);
    expect(new LockClock(store).check(T + AWAY_MS + 4_000)).toBe(false);
  });

  it("locks a page that comes back after five minutes even if the wall clock was set back", () => {
    const clock = new LockClock(memory());
    clock.unlocked(T);
    expect(clock.check(T + 1_000, AWAY_MS)).toBe(true);
  });

  it("locks a first launch, and forgets everything when cleared", () => {
    const store = memory();
    expect(new LockClock(store).check(T)).toBe(true);
    new LockClock(store).clear();
    new LockClock(store).stillHere(T);
    expect(new LockClock(store).check(T + 1)).toBe(false);
  });
});

describe("LockClock with a full store", () => {
  it("still locks, without throwing", () => {
    const store = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} };
    const clock = new LockClock(store);
    expect(() => clock.stillHere(1)).not.toThrow();
    expect(clock.check(1)).toBe(true);
  });
});

describe("isUserVerified", () => {
  const data = (flags: number) => {
    const bytes = new Uint8Array(37);
    bytes[32] = flags;
    return bytes;
  };

  it("needs both the presence and the verification flag", () => {
    expect(isUserVerified(data(0x05))).toBe(true);
    expect(isUserVerified(data(0x45))).toBe(true);
    expect(isUserVerified(data(0x01))).toBe(false);
    expect(isUserVerified(data(0x04))).toBe(false);
    expect(isUserVerified(new Uint8Array(32))).toBe(false);
  });
});
