import { describe, expect, it, vi } from "vitest";

// The app lock while it is locked: Settings in another mode can still be
// reached, so neither way of turning the lock on may replace the lock that
// guards the screen. The passkey app and IndexedDB are fakes.
vi.mock("solid-js", () => import("solid-js/dist/solid.js" as string));

const fake = vi.hoisted(() => ({ kept: [] as unknown[], made: 0 }));

vi.mock("../remote/db", () => ({
  CACHE: "cache",
  run: async (_store: string, _mode: string, act: (store: unknown) => unknown) =>
    act({ put: (record: unknown) => void fake.kept.push(record), delete: () => undefined, get: () => undefined }),
}));
vi.mock("./platform", () => ({ platform: { os: "ios", browser: "safari", isStandalone: true } }));

vi.stubGlobal("PublicKeyCredential", { isUserVerifyingPlatformAuthenticatorAvailable: async () => true });
vi.stubGlobal("navigator", {
  credentials: {
    create: async () => {
      fake.made++;
      return { rawId: new Uint8Array([1, 2, 3]).buffer };
    },
  },
});
vi.stubGlobal("isSecureContext", true);
vi.stubGlobal("location", { hostname: "app.example" });

/** The lock module as it loads with the lock on (an app PIN) and locked. */
async function lockedApp() {
  localStorage.setItem("afar.lock.pin", "1");
  localStorage.setItem("afar.lock.locked", "1");
  vi.resetModules();
  return import("./lock");
}

describe("the app lock while locked", () => {
  it("does not turn the lock on with a new PIN or a passkey", async () => {
    const lock = await lockedApp();
    expect(lock.isLocked()).toBe(true);
    expect(await lock.turnPinOn("123456", 1)).toBe(false);
    expect(fake.kept).toEqual([]);
    expect(await lock.turnLockOn("Desk")).toEqual({ ok: false, failure: "failed" });
    expect(fake.made).toBe(0);
    expect(localStorage.getItem("afar.lock.pin")).toBe("1");
    expect(localStorage.getItem("afar.lock")).toBeNull();
    expect(lock.isLocked()).toBe(true);
  });
});
