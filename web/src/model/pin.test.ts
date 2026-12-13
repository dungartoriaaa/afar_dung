import { describe, expect, it } from "vitest";

import { FREE_TRIES, PinTries, WAITS_MS, checkPin, hashPin, isPin, pinDigits } from "./pin";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

// Few iterations keep the test fast; the app uses PIN_ITERATIONS.
const FAST = 1_000;

describe("PIN hashing", () => {
  it("checks the right PIN and refuses any other", async () => {
    const record = await hashPin("482913", FAST);
    expect(await checkPin("482913", record)).toBe(true);
    expect(await checkPin("482914", record)).toBe(false);
    expect(await checkPin("48291", record)).toBe(false);
  });

  it("hashes through the protocol's PBKDF2, so a PIN set over https checks the same on plain http", async () => {
    const salt = new Uint8Array(16).fill(3);
    const subtle = async (password: Uint8Array<ArrayBuffer>, s: Uint8Array<ArrayBuffer>, iterations: number) => {
      const key = await crypto.subtle.importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
      return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: s, iterations }, key, 256));
    };
    const record = await hashPin("482913", FAST, salt, subtle);
    expect(await hashPin("482913", FAST, salt)).toEqual(record);
    const used: number[] = [];
    expect(await checkPin("482913", record, async (p, s, n) => (used.push(n), subtle(p, s, n)))).toBe(true);
    expect(used).toEqual([FAST]);
  });

  it("keeps a salted hash, never the digits", async () => {
    const first = await hashPin("123456", FAST);
    const second = await hashPin("123456", FAST);
    expect(JSON.stringify(first)).not.toContain("123456");
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
    expect(first.iterations).toBe(FAST);
  });

  it("gives the same hash for the same salt, and refuses anything but six digits", async () => {
    const salt = new Uint8Array(16).fill(7);
    expect((await hashPin("000000", FAST, salt)).hash).toBe((await hashPin("000000", FAST, salt)).hash);
    await expect(hashPin("12345a", FAST)).rejects.toThrow();
    expect(isPin("123456")).toBe(true);
    expect(isPin("1234567")).toBe(false);
    expect(pinDigits(" 12-34 567")).toBe("123456");
  });

  it("defaults to a slow hash", async () => {
    const { PIN_ITERATIONS } = await import("./pin");
    expect(PIN_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });
});

describe("PinTries", () => {
  const T = 1_000_000_000;

  it("lets the first tries through, then waits longer after each miss", () => {
    const tries = new PinTries(memory());
    for (let i = 0; i < FREE_TRIES; i++) tries.missed(T);
    expect(tries.waitMs(T)).toBe(0);
    tries.missed(T);
    expect(tries.waitMs(T)).toBe(WAITS_MS[0]);
    expect(tries.waitMs(T + WAITS_MS[0]!)).toBe(0);
    tries.missed(T + WAITS_MS[0]!);
    expect(tries.waitMs(T + WAITS_MS[0]!)).toBe(WAITS_MS[1]);
  });

  it("holds the longest wait after many misses, across a reload", () => {
    const store = memory();
    for (let i = 0; i < 20; i++) new PinTries(store).missed(T);
    expect(new PinTries(store).waitMs(T)).toBe(WAITS_MS.at(-1));
  });

  it("waits the whole time when the clock reads before the miss", () => {
    const tries = new PinTries(memory());
    for (let i = 0; i <= FREE_TRIES; i++) tries.missed(T);
    expect(tries.waitMs(T - 10_000_000)).toBe(WAITS_MS[0]);
  });

  it("forgets the misses once the PIN is right", () => {
    const tries = new PinTries(memory());
    for (let i = 0; i < 9; i++) tries.missed(T);
    tries.passed();
    expect(tries.waitMs(T)).toBe(0);
  });
});
