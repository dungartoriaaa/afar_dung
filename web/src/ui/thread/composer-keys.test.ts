import { afterEach, describe, expect, it, vi } from "vitest";

import { heldPress, menuStep, slashKey, STOP_RETRY_MS } from "./composer-keys";

describe("a Stop press", () => {
  afterEach(() => vi.useRealTimers());

  it("holds until the turn ends, or lets go after a while so a press the computer ignored can be made again", () => {
    vi.useFakeTimers();
    const seen: boolean[] = [];
    const stop = heldPress(held => seen.push(held));
    stop.press();
    vi.advanceTimersByTime(STOP_RETRY_MS - 1);
    expect(seen).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual([true, false]);
    // Pressed again and the turn ends: let go at once, and not again later.
    stop.press();
    stop.release();
    vi.advanceTimersByTime(STOP_RETRY_MS);
    expect(seen).toEqual([true, false, true, false]);
  });
});

describe("an open slash list", () => {
  const key = (key: string, flags: Partial<KeyboardEvent> = {}) => ({ key, ...flags } as KeyboardEvent);

  it("moves the active option and accepts or dismisses without submitting", () => {
    expect(slashKey(key("ArrowDown"), 0, 2)).toBe(1);
    expect(slashKey(key("ArrowUp"), 0, 2)).toBe(1);
    expect(slashKey(key("Enter"), 1, 2)).toBe("accept");
    expect(slashKey(key("Tab"), 0, 1)).toBe("accept");
    expect(slashKey(key("Escape"), 0, 1)).toBe("dismiss");
  });

  it("leaves composition, modified keys and a closed list to the editor", () => {
    expect(slashKey(key("Enter", { keyCode: 229 }), 0, 2)).toBeUndefined();
    expect(slashKey(key("Enter", { isComposing: true }), 0, 2)).toBeUndefined();
    expect(slashKey(key("Tab", { shiftKey: true }), 0, 2)).toBeUndefined();
    expect(slashKey(key("Enter"), 0, 0)).toBeUndefined();
  });
});

describe("the + menu's keys", () => {
  it("step with the arrows and wrap, jump with Home and End, and leave other keys alone", () => {
    expect([menuStep("ArrowDown", -1, 2), menuStep("ArrowDown", 0, 2), menuStep("ArrowDown", 1, 2)]).toEqual([0, 1, 0]);
    expect([menuStep("ArrowUp", -1, 2), menuStep("ArrowUp", 0, 2), menuStep("ArrowUp", 1, 2)]).toEqual([1, 1, 0]);
    expect([menuStep("Home", 1, 3), menuStep("End", 0, 3)]).toEqual([0, 2]);
    expect([menuStep("Enter", 0, 2), menuStep("ArrowDown", -1, 0)]).toEqual([undefined, undefined]);
  });
});
