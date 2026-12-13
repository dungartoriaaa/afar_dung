import { describe, expect, it } from "vitest";

import { enterSendsNow } from "./enter-key";

const key = (k: string, mods: Partial<KeyboardEvent> = {}) =>
  ({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: k === "Enter" ? 13 : 65, ...mods });

describe("enterSendsNow", () => {
  it("sends with Enter on a computer, and Shift+Enter starts a new line", () => {
    expect(enterSendsNow(key("Enter"), true)).toBe(true);
    expect(enterSendsNow(key("Enter", { shiftKey: true }), true)).toBe(false);
    expect(enterSendsNow(key("Enter", { altKey: true }), true)).toBe(false);
  });
  it("starts a new line with Return on a touch screen", () => {
    expect(enterSendsNow(key("Enter"), false)).toBe(false);
  });
  it("sends with Ctrl or Cmd+Enter either way", () => {
    expect(enterSendsNow(key("Enter", { ctrlKey: true }), false)).toBe(true);
    expect(enterSendsNow(key("Enter", { metaKey: true }), false)).toBe(true);
  });
  it("never sends while an input method composes a word", () => {
    expect(enterSendsNow(key("Enter", { isComposing: true }), true)).toBe(false);
    expect(enterSendsNow(key("Enter", { keyCode: 229 }), true)).toBe(false);
    expect(enterSendsNow(key("Enter", { isComposing: true, ctrlKey: true }), true)).toBe(false);
  });
  it("leaves other keys alone", () => {
    expect(enterSendsNow(key("a"), true)).toBe(false);
  });
});
