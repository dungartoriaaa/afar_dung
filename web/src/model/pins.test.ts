import { describe, expect, it } from "vitest";

import { PINS_MOST, keepPins, readPins } from "./pins";

/** In-memory storage, as a device's localStorage keeps the pins. */
function storage(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

describe("pins on this device", () => {
  it("are kept per computer by its room, and none keeps nothing", () => {
    const store = storage();
    keepPins("room-1", ["b", "a"], store);
    expect(store.kept.get("afar:pins:room-1")).toBe('["b","a"]');
    expect(readPins("room-1", store)).toEqual(["b", "a"]);
    expect(readPins("room-2", store)).toEqual([]);
    keepPins("room-1", [], store);
    expect(store.kept.has("afar:pins:room-1")).toBe(false);
  });

  it("read nothing from what is not a list of ids, once each, at most PINS_MOST", () => {
    expect(readPins("r", storage({ "afar:pins:r": "{\"a\":1}" }))).toEqual([]);
    expect(readPins("r", storage({ "afar:pins:r": "not json" }))).toEqual([]);
    expect(readPins("r", storage({ "afar:pins:r": JSON.stringify(["a", "", 3, "a", "b"]) }))).toEqual(["a", "b"]);
    const many = Array.from({ length: PINS_MOST + 5 }, (_, i) => `s${i}`);
    expect(readPins("r", storage({ "afar:pins:r": JSON.stringify(many) }))).toHaveLength(PINS_MOST);
    expect(readPins(undefined, storage())).toEqual([]);
  });

  it("hold in memory where storage is blocked", () => {
    const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); }, removeItem: () => {} };
    expect(readPins("r", blocked)).toEqual([]);
    expect(() => keepPins("r", ["a"], blocked)).not.toThrow();
  });
});
