import { describe, expect, it } from "vitest";

import { activeComputer, PickedComputer } from "./active-computer";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

const laptop = { room: "laptop", pairedAt: 1_000 };
const server = { room: "server", pairedAt: 2_000 };

describe("activeComputer", () => {
  it("shows the newest pairing when nothing was picked", () => {
    expect(activeComputer([laptop, server], undefined)).toBe(server);
    expect(activeComputer([server, laptop], undefined)).toBe(server);
    expect(activeComputer([], undefined)).toBeUndefined();
  });

  it("keeps the last pick over an older pairing", () => {
    expect(activeComputer([laptop, server], { room: "laptop", at: 3_000 })).toBe(laptop);
  });

  it("moves to a computer paired after the pick", () => {
    const desktop = { room: "desktop", pairedAt: 4_000 };
    expect(activeComputer([laptop, server, desktop], { room: "laptop", at: 3_000 })).toBe(desktop);
  });

  it("falls back to the newest pairing left once the picked computer is gone", () => {
    const desktop = { room: "desktop", pairedAt: 500 };
    expect(activeComputer([desktop, server], { room: "laptop", at: 3_000 })).toBe(server);
  });
});

describe("PickedComputer", () => {
  it("remembers the pick across launches", () => {
    const storage = memory();
    new PickedComputer(storage).choose("laptop", [laptop, server], 3_000);
    const again = new PickedComputer(storage);
    expect(again.read()).toEqual({ room: "laptop", at: 3_000 });
    expect(activeComputer([laptop, server], again.read())).toBe(laptop);
  });

  it("counts a pick as after every pairing, even on a clock set back", () => {
    const picked = new PickedComputer(memory());
    picked.choose("laptop", [laptop, server], 10);
    expect(activeComputer([laptop, server], picked.read())).toBe(laptop);
  });

  it("reads nothing from an empty or damaged entry", () => {
    const storage = memory();
    expect(new PickedComputer(storage).read()).toBeUndefined();
    storage.setItem("afar.computer", "{not json");
    expect(new PickedComputer(storage).read()).toBeUndefined();
    storage.setItem("afar.computer", JSON.stringify({ room: 7 }));
    expect(new PickedComputer(storage).read()).toBeUndefined();
  });
});
