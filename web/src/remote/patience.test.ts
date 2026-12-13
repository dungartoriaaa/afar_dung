import { describe, expect, it } from "vitest";
import { ANSWER_WAIT_MS, ASK_AGAIN_MS, askPatiently } from "./patience";

function fakeTimers() {
  let now = 0;
  const timers: { at: number; run: () => void; isOff: boolean }[] = [];
  return {
    timers: {
      after(ms: number, run: () => void) {
        const timer = { at: now + ms, run, isOff: false };
        timers.push(timer);
        return () => { timer.isOff = true; };
      },
    },
    advance(ms: number) {
      now += ms;
      for (const timer of timers.filter(t => !t.isOff && t.at <= now)) {
        timer.isOff = true;
        timer.run();
      }
    },
  };
}

describe("askPatiently", () => {
  it("asks at once and again while unanswered, then gives up once at the longer wait", () => {
    const clock = fakeTimers();
    let asks = 0, gaveUp = 0;
    askPatiently(() => asks++, () => true, () => gaveUp++, clock.timers);
    expect(asks).toBe(1);
    clock.advance(ASK_AGAIN_MS[0]);
    expect(asks).toBe(2);
    clock.advance(ASK_AGAIN_MS[1] - ASK_AGAIN_MS[0]);
    expect(asks).toBe(3);
    expect(gaveUp).toBe(0);
    clock.advance(ANSWER_WAIT_MS - ASK_AGAIN_MS[1]);
    expect(gaveUp).toBe(1);
  });

  it("neither asks again nor gives up once answered, nor after a cancel", () => {
    const clock = fakeTimers();
    let asks = 0, gaveUp = 0, isWaiting = true;
    askPatiently(() => asks++, () => isWaiting, () => gaveUp++, clock.timers);
    isWaiting = false;
    clock.advance(ANSWER_WAIT_MS);
    expect([asks, gaveUp]).toEqual([1, 0]);
    const cancel = askPatiently(() => asks++, () => true, () => gaveUp++, clock.timers);
    cancel();
    clock.advance(ANSWER_WAIT_MS);
    expect([asks, gaveUp]).toEqual([2, 0]);
  });
});
