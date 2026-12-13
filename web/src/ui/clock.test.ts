import { createRoot } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { clockTimers, secondClock } from "./clock";

afterEach(() => vi.useRealTimers());

describe("secondClock", () => {
  it("runs one timer however many read it, and stops once the last is gone", () => {
    vi.useFakeTimers({ now: 1_000 });
    const readers = Array.from({ length: 50 }, () => createRoot(dispose => ({ now: secondClock(), dispose })));
    expect(clockTimers()).toBe(1);
    vi.advanceTimersByTime(3_000);
    expect(readers.every(reader => reader.now() === 4_000)).toBe(true);
    for (const reader of readers.slice(1)) reader.dispose();
    expect(clockTimers()).toBe(1);
    readers[0]!.dispose();
    expect(clockTimers()).toBe(0);
  });
});
