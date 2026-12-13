import { describe, expect, it } from "vitest";

import { WakeHolder, type WakeLockApi } from "./wake-lock";

function fakeLock() {
  const asked: string[] = [];
  const released: number[] = [];
  const listeners: (() => void)[] = [];
  let next = 0;
  const api: WakeLockApi = {
    async request(type) {
      asked.push(type);
      const id = ++next;
      return {
        release: async () => { released.push(id); },
        addEventListener: (_type, listener) => { listeners.push(listener); },
      };
    },
  };
  /** The browser lets the lock go, as it does when the page is hidden. */
  const drop = () => listeners.splice(0).forEach(l => l());
  return { api, asked, released, drop };
}

describe("WakeHolder", () => {
  it("holds the screen on while wanted and lets it go when turned off", async () => {
    const lock = fakeLock();
    const holder = new WakeHolder(lock.api, () => true);
    await holder.want(true);
    await holder.want(true);
    expect([lock.asked, holder.isHeld]).toEqual([["screen"], true]);
    await holder.want(false);
    expect([lock.released, holder.isHeld]).toEqual([[1], false]);
  });

  it("asks again once the page shows after the browser let the lock go", async () => {
    const lock = fakeLock();
    let isVisible = true;
    const holder = new WakeHolder(lock.api, () => isVisible);
    await holder.want(true);
    isVisible = false;
    lock.drop();
    await holder.visibilityChanged();
    expect([lock.asked.length, holder.isHeld]).toEqual([1, false]);
    isVisible = true;
    await holder.visibilityChanged();
    expect([lock.asked.length, holder.isHeld]).toEqual([2, true]);
  });

  it("asks nothing where the browser has no wake lock or the person never turned it on", async () => {
    const lock = fakeLock();
    await new WakeHolder(undefined, () => true).want(true);
    await new WakeHolder(lock.api, () => true).visibilityChanged();
    expect(lock.asked).toEqual([]);
  });
});
