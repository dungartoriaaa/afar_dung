import { afterEach, describe, expect, it, vi } from "vitest";

import { HAVE_CURRENT_DATA, playCamera } from "./scan";

/** A stand-in video element: play() settles as told, frames arrive when `loadeddata` is fired. */
function fakeVideo(play: () => Promise<void>, readyState = 0) {
  const listeners = new Map<string, () => void>();
  return {
    readyState,
    play,
    addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
    fire: (name: string) => listeners.get(name)?.(),
  };
}

describe("playCamera", () => {
  afterEach(() => vi.useRealTimers());

  it("is false when the phone refuses to play", async () => {
    const video = fakeVideo(() => Promise.reject(new Error("NotAllowedError")));
    expect(await playCamera(video as unknown as HTMLVideoElement, 50)).toBe(false);
  });

  it("is false when play never settles and no frame comes, so the tap button shows", async () => {
    vi.useFakeTimers();
    const video = fakeVideo(() => new Promise<void>(() => {}));
    const result = playCamera(video as unknown as HTMLVideoElement, 1500);
    vi.advanceTimersByTime(1500);
    expect(await result).toBe(false);
  });

  it("is true once the first frame arrives", async () => {
    const video = fakeVideo(() => new Promise<void>(() => {}));
    const result = playCamera(video as unknown as HTMLVideoElement, 5000);
    video.fire("loadeddata");
    expect(await result).toBe(true);
  });

  it("is true when play resolves with frames already there", async () => {
    const video = fakeVideo(() => Promise.resolve(), HAVE_CURRENT_DATA);
    expect(await playCamera(video as unknown as HTMLVideoElement, 5000)).toBe(true);
  });
});
