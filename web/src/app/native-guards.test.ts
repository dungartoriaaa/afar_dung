import { describe, expect, it, vi } from "vitest";

import { showBadge } from "./badge";
import { buzz } from "./haptics";

describe("showBadge", () => {
  it("sets the count, and clears it at zero", () => {
    const host = { setAppBadge: vi.fn(() => Promise.resolve()), clearAppBadge: vi.fn(() => Promise.resolve()) };
    expect(showBadge(3, host)).toBe(true);
    expect(host.setAppBadge).toHaveBeenCalledWith(3);
    showBadge(0, host);
    expect(host.clearAppBadge).toHaveBeenCalled();
  });

  it("does nothing where the browser has no badge", () => {
    expect(showBadge(2, {})).toBe(false);
  });

  it("swallows a refusal outside an installed app", async () => {
    const host = { setAppBadge: vi.fn(() => Promise.reject(new DOMException("no", "NotAllowedError"))) };
    expect(showBadge(1, host)).toBe(true);
    await Promise.resolve();
  });
});

describe("buzz", () => {
  it("vibrates only on Android", () => {
    const host = { vibrate: vi.fn(() => true) };
    expect(buzz(12, host, "android")).toBe(true);
    expect(host.vibrate).toHaveBeenCalledWith(12);
    expect(buzz(12, host, "ios")).toBe(false);
    expect(buzz(12, host, "desktop")).toBe(false);
    expect(host.vibrate).toHaveBeenCalledTimes(1);
  });

  it("is quiet where there is no Vibration API or it throws", () => {
    expect(buzz(12, {}, "android")).toBe(false);
    expect(buzz(12, { vibrate: () => { throw new Error("blocked"); } }, "android")).toBe(false);
  });
});
