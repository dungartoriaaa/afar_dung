import { beforeEach, describe, expect, it } from "vitest";

import { RECENT_MOST, clearRecentPrompts, recentPrompts, rememberPrompt } from "./recent-prompts";

describe("recent prompts", () => {
  beforeEach(() => clearRecentPrompts());

  it("keeps the newest first, moves one sent again up, and skips blank ones", () => {
    rememberPrompt("Run the tests");
    rememberPrompt("Fix the cart");
    rememberPrompt("  ");
    rememberPrompt("Run the tests ");
    expect(recentPrompts()).toEqual(["Run the tests", "Fix the cart"]);
    expect(JSON.parse(localStorage.getItem("afar:recentPrompts")!)).toEqual(["Run the tests", "Fix the cart"]);
  });

  it("keeps at most twenty, and none once cleared", () => {
    for (let i = 0; i < 25; i++) rememberPrompt(`prompt ${i}`);
    expect(recentPrompts()).toHaveLength(RECENT_MOST);
    expect(recentPrompts()[0]).toBe("prompt 24");
    clearRecentPrompts();
    expect([recentPrompts(), localStorage.getItem("afar:recentPrompts")]).toEqual([[], null]);
  });
});
