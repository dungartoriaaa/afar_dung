import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ANSWER_MS, NOTE_MS, QUIET_SPIN_AFTER_MS, RefreshRunner, SPIN_AT_LEAST_MS, type RefreshView } from "./refresh-runner";

function runner(answer: () => Promise<unknown>) {
  const views: RefreshView[] = [];
  let asks = 0;
  const run = new RefreshRunner(() => (asks++, answer()), view => views.push(view));
  return { run, views, asks: () => asks };
}

const never = () => new Promise<void>(() => {});
const after = (ms: number) => () => new Promise<void>(resolve => setTimeout(resolve, ms));

describe("RefreshRunner", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asked by hand, spins at once and at least a moment, then rests", async () => {
    const { run } = runner(() => Promise.resolve());
    const done = run.run();
    expect(run.view.isBusy).toBe(true);
    await vi.advanceTimersByTimeAsync(SPIN_AT_LEAST_MS - 1);
    expect(run.view.isBusy).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(run.view).toEqual({ isBusy: false, isUnanswered: false });
  });

  it("asked by the app, shows nothing for a quick answer", async () => {
    const { run, views } = runner(after(QUIET_SPIN_AFTER_MS - 100));
    await Promise.all([run.run(true), vi.advanceTimersByTimeAsync(QUIET_SPIN_AFTER_MS)]);
    expect(views.some(view => view.isBusy)).toBe(false);
  });

  it("asked by the app, spins only once the answer is slow, and says when none came", async () => {
    const { run } = runner(never);
    const done = run.run(true);
    await vi.advanceTimersByTimeAsync(QUIET_SPIN_AFTER_MS - 1);
    expect(run.view.isBusy).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(run.view.isBusy).toBe(true);
    await vi.advanceTimersByTimeAsync(ANSWER_MS);
    await done;
    expect(run.view).toEqual({ isBusy: false, isUnanswered: true });
    await vi.advanceTimersByTimeAsync(NOTE_MS);
    expect(run.view.isUnanswered).toBe(false);
  });

  it("joins a refresh under way instead of asking twice, showing the spinner when asked by hand", async () => {
    const { run, asks } = runner(after(1_000));
    const first = run.run(true);
    const second = run.run();
    expect(second).toBe(first);
    expect(run.view.isBusy).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    await second;
    expect(asks()).toBe(1);
    expect(run.isRunning).toBe(false);
  });
});
