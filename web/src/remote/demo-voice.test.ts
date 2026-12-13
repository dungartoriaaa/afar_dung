import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DEMO_DOWNLOAD, DEMO_VOICE_MS, DEMO_WORDS, demoVoice } from "./demo-voice";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("has voice typing on, and answers a recording with made-up words", async () => {
  const voice = demoVoice(undefined);
  expect(voice.offer()).toEqual({ isOn: true });
  const heard = voice.hear([new Blob(["x"])]);
  await vi.advanceTimersByTimeAsync(2 * DEMO_VOICE_MS);
  expect(await heard).toEqual({ text: DEMO_WORDS });
});

it("is turned on from the phone with `&voice=off`, and fails as the address says", async () => {
  const voice = demoVoice("off");
  expect(voice.offer()).toEqual({ isOn: false, download: DEMO_DOWNLOAD });
  voice.turnOn();
  await vi.advanceTimersByTimeAsync(2 * DEMO_VOICE_MS);
  expect(voice.setup()).toMatchObject({ step: "getting", total: DEMO_DOWNLOAD });
  await vi.advanceTimersByTimeAsync(5 * DEMO_VOICE_MS);
  expect(voice.offer()).toEqual({ isOn: true });
  const full = demoVoice("no-space");
  full.turnOn();
  await vi.advanceTimersByTimeAsync(7 * DEMO_VOICE_MS);
  expect(full.setup()).toEqual({ step: "failed", reason: "no-space" });
});
