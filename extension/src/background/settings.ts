// The person's "Full DevTools access" switch (docs/chrome-link.md). It lives in
// chrome.storage.local, inside the profile's folder, and only the toolbar
// popup changes it: no host method writes it, and pages cannot reach the
// extension's storage (no content scripts).
import type { StorageArea } from "../chrome-api";

export const FULL_DEVTOOLS_KEY = "fullDevtools";

export class Settings {
  private full = true;

  constructor(private readonly area: StorageArea) {}

  async load(): Promise<void> {
    // On until the person turns it off.
    this.full = (await this.area.get(FULL_DEVTOOLS_KEY))[FULL_DEVTOOLS_KEY] !== false;
  }

  get fullDevtools(): boolean {
    return this.full;
  }

  async setFullDevtools(on: boolean): Promise<void> {
    this.full = on;
    await this.area.set({ [FULL_DEVTOOLS_KEY]: on });
  }
}
