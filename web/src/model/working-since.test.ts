import { describe, expect, it } from "vitest";

import type { ThreadItem } from "./types";
import { workingSince } from "./working-since";

const prompt = (at: number): ThreadItem => ({ kind: "user", id: "u" + at, text: "go", at, from: "phone" });
const reply = (at: number): ThreadItem => ({ kind: "claude", id: "c" + at, markdown: "ok", at });

describe("workingSince", () => {
  const now = 10_000_000;

  it("counts from the prompt that started the turn, even for a thread opened mid-turn", () => {
    expect(workingSince([prompt(now - 40_000), reply(now - 30_000)], now - 5_000, now)).toBe(now - 40_000);
  });

  it("counts from when the phone saw the work start when no recent prompt began it", () => {
    expect(workingSince([prompt(now - 3_600_000), reply(now - 3_500_000)], now - 5_000, now)).toBe(now - 5_000);
    expect(workingSince([reply(now - 1_000)], now - 2_000, now)).toBe(now - 2_000);
    // A prompt that arrived after the work was seen starting is a queued one, not this turn's start.
    expect(workingSince([prompt(now - 1_000)], now - 2_000, now)).toBe(now - 2_000);
  });

  it("is nothing while the session is not working", () => {
    expect(workingSince([prompt(now - 1_000)], undefined, now)).toBeUndefined();
  });
});
