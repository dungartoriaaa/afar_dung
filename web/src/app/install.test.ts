import { describe, expect, it } from "vitest";

import { installWay } from "./install";
import { readPlatform } from "./platform";

const IPHONE = readPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1");
const ANDROID = readPlatform("Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36");
const SAMSUNG = readPlatform("Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36");
const MESSENGER = readPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/454.0.0.44.108;]");
const COMPUTER = readPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");

describe("installWay", () => {
  it("shows Safari's taps on iPhone, where there is no prompt", () => {
    expect(installWay(IPHONE, false, false)).toBe("ios");
    expect(installWay(IPHONE, false, true)).toBe("installed");
  });

  it("uses the browser's own prompt when it offered one, else its menu", () => {
    expect(installWay(ANDROID, true, false)).toBe("prompt");
    expect(installWay(ANDROID, false, false)).toBe("android");
    expect(installWay(SAMSUNG, false, false)).toBe("samsung");
    expect(installWay(COMPUTER, true, false)).toBe("prompt");
    expect(installWay(COMPUTER, false, false)).toBe("none");
  });

  it("sends an app's built-in browser to the system browser first", () => {
    expect(installWay(MESSENGER, false, false)).toBe("inApp");
  });
});
