import { describe, expect, it } from "vitest";

import { MAX_INTERVAL_MS, revealInterval } from "./smooth-text";

describe("the streaming reveal", () => {
  it("follows the pace text arrives at, and never holds it back more than MAX_INTERVAL_MS", () => {
    // Four bursts a second (the helper's socket): spread over about a quarter second.
    let interval = 250;
    for (let i = 0; i < 10; i++) interval = revealInterval(interval, 250);
    expect(Math.round(interval)).toBe(250);
    // One burst a second (HTTP to a shared relay): shown within MAX_INTERVAL_MS, not a whole second behind.
    for (let i = 0; i < 10; i++) interval = revealInterval(interval, 1000);
    expect(interval).toBe(MAX_INTERVAL_MS);
    expect(MAX_INTERVAL_MS).toBeLessThanOrEqual(300);
    // Bursts close together: never faster than 50 ms per burst.
    for (let i = 0; i < 20; i++) interval = revealInterval(interval, 5);
    expect(interval).toBe(50);
  });
});
