import { afterEach, describe, expect, it, vi } from "vitest";

import { DEMO_UPDATE, demoAfarUpdate } from "./demo-afar-update";

afterEach(() => vi.useRealTimers());

describe("the demo computer's update", () => {
  it("offers nothing without `&update`", () => {
    const update = demoAfarUpdate(undefined);
    expect(update.offer()).toBeUndefined();
    update.update();
    expect(update.progress()).toBeUndefined();
  });

  it("installs the offered release when asked, then lists no offer", () => {
    vi.useFakeTimers();
    const update = demoAfarUpdate("", 300, 1_500);
    expect(update.offer()).toEqual(DEMO_UPDATE);
    update.update();
    expect(update.progress()).toEqual({ step: "asking" });
    vi.advanceTimersByTime(300);
    expect(update.progress()).toEqual({ step: "updating" });
    vi.advanceTimersByTime(1_500);
    expect(update.progress()).toEqual({ step: "reloading", version: DEMO_UPDATE.latest });
    vi.advanceTimersByTime(1_500);
    expect(update.offer()).toBeUndefined();
    expect(update.progress()).toEqual({ step: "reloading", version: DEMO_UPDATE.latest });
  });

  it("answers with the reason the address names", () => {
    vi.useFakeTimers();
    const busy = demoAfarUpdate("busy", 300);
    busy.update();
    vi.advanceTimersByTime(300);
    expect(busy.progress()).toEqual({ step: "failed", reason: "busy" });

    const current = demoAfarUpdate("current", 300);
    current.update();
    vi.advanceTimersByTime(300);
    expect(current.progress()).toEqual({ step: "current" });
  });
});
