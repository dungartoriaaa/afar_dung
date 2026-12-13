import { describe, expect, it } from "vitest";

import { readPlatform } from "../app/platform";
import { pushHint, pushSupport } from "./push-hints";

const ua = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  oldIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1",
  homeScreen: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  zalo: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/526",
  android: "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
  computer: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("pushSupport", () => {
  it("sends an iPhone tab to the Home Screen, and an old iOS to an update", () => {
    expect(pushSupport(readPlatform(ua.iphone), false)).toBe("install");
    expect(pushSupport(readPlatform(ua.oldIphone), false)).toBe("updateIos");
    expect(pushSupport(readPlatform(ua.iphone), true)).toBe("ok");
  });

  it("tells an app's browser from a browser without push", () => {
    expect(pushSupport(readPlatform(ua.zalo), false)).toBe("inApp");
    expect(pushSupport(readPlatform(ua.android), false)).toBe("unsupported");
    expect(pushSupport(readPlatform(ua.homeScreen, { isStandalone: true }), false)).toBe("unsupported");
  });
});

describe("pushHint", () => {
  it("points a blocked phone at its own settings", () => {
    expect(pushHint("denied", readPlatform(ua.homeScreen, { isStandalone: true }))).toBe("settings.notify.deniedIos");
    expect(pushHint("denied", readPlatform(ua.android))).toBe("settings.notify.deniedAndroid");
    expect(pushHint("denied", readPlatform(ua.android, { isStandalone: true }))).toBe("settings.notify.deniedAndroidApp");
    expect(pushHint("denied", readPlatform(ua.samsung))).toBe("settings.notify.deniedSamsung");
    expect(pushHint("denied", readPlatform(ua.computer))).toBe("settings.notify.denied");
  });

  it("says nothing once they are on or simply off", () => {
    expect(pushHint("on", readPlatform(ua.android))).toBeUndefined();
    expect(pushHint("off", readPlatform(ua.android))).toBeUndefined();
    expect(pushHint("inApp", readPlatform(ua.zalo))).toBe("settings.notify.inApp");
  });
});
