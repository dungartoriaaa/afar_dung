import { createEffect, createSignal, onCleanup } from "solid-js";

// Keep screen on (ux.md): the Screen Wake Lock held while a thread is open and
// the person turned it on in the session sheet. The browser lets the lock go
// whenever the page is hidden, so it is taken again once the page shows.

type Sentinel = { release(): Promise<void>; addEventListener?(type: "release", listener: () => void): void };
export type WakeLockApi = { request(type: "screen"): Promise<Sentinel> };

const KEY = "afar:keepAwake";

function wakeLockApi(): WakeLockApi | undefined {
  return typeof navigator === "undefined" ? undefined : (navigator as { wakeLock?: WakeLockApi }).wakeLock;
}

/** False where the browser has no Screen Wake Lock: the toggle then does not show. */
export const canKeepAwake = () => wakeLockApi() !== undefined;

const [isKeptAwake, setKeptAwake] = createSignal(localStorage.getItem(KEY) === "1");
export { isKeptAwake };

export function setKeepAwake(isOn: boolean): void {
  if (isOn) localStorage.setItem(KEY, "1");
  else localStorage.removeItem(KEY);
  setKeptAwake(isOn);
}

/** Holds one screen wake lock while wanted and the page shows; asks again after the browser let it go. */
export class WakeHolder {
  private sentinel: Sentinel | undefined;
  private isWanted = false;
  private isAsking = false;

  constructor(private readonly api: WakeLockApi | undefined, private readonly isVisible: () => boolean) {}

  async want(isWanted: boolean): Promise<void> {
    this.isWanted = isWanted;
    if (isWanted) return this.take();
    const held = this.sentinel;
    this.sentinel = undefined;
    await held?.release().catch(() => undefined);
  }

  /** Called when the page's visibility changes: back in view, the lock the browser dropped is taken again. */
  visibilityChanged(): Promise<void> {
    return this.isWanted ? this.take() : Promise.resolve();
  }

  get isHeld(): boolean {
    return this.sentinel !== undefined;
  }

  private async take(): Promise<void> {
    if (!this.api || this.sentinel || this.isAsking || !this.isVisible()) return;
    this.isAsking = true;
    try {
      const sentinel = await this.api.request("screen");
      // Turned off, or the thread closed, while the browser answered.
      if (!this.isWanted) return void (await sentinel.release().catch(() => undefined));
      this.sentinel = sentinel;
      sentinel.addEventListener?.("release", () => {
        if (this.sentinel === sentinel) this.sentinel = undefined;
      });
    } catch {
      // Refused (low battery, no user gesture yet): asked again at the next change of visibility.
    } finally {
      this.isAsking = false;
    }
  }
}

/** For the open thread: holds the lock while `isWanted()`, and lets it go when the thread closes. */
export function keepAwakeWhile(isWanted: () => boolean): void {
  const holder = new WakeHolder(wakeLockApi(), () => document.visibilityState === "visible");
  const onVisibility = () => void holder.visibilityChanged();
  document.addEventListener("visibilitychange", onVisibility);
  createEffect(() => void holder.want(isWanted()));
  onCleanup(() => {
    document.removeEventListener("visibilitychange", onVisibility);
    void holder.want(false);
  });
}
