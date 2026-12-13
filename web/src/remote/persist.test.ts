import { describe, expect, it } from "vitest";

import { isInstalledApp, keepStorage } from "./persist";

describe("keeping the pairing's storage", () => {
  it("asks for persistent storage in the installed app only", async () => {
    let asked = 0;
    const host = { storage: { persist: async () => (asked++, true) } };
    expect(await keepStorage(host, false)).toBe(false);
    expect(asked).toBe(0);
    expect(await keepStorage(host, true)).toBe(true);
    expect(asked).toBe(1);
  });

  it("says no where the browser has no such request or refuses it", async () => {
    expect(await keepStorage({}, true)).toBe(false);
    expect(await keepStorage({ storage: { persist: () => Promise.reject(new Error("no")) } }, true)).toBe(false);
  });

  it("knows the Home Screen app by its display mode or Safari's own flag", () => {
    expect(isInstalledApp({}, () => ({ matches: true }))).toBe(true);
    expect(isInstalledApp({ standalone: true }, () => ({ matches: false }))).toBe(true);
    expect(isInstalledApp({}, () => ({ matches: false }))).toBe(false);
  });
});
