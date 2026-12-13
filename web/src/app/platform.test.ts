import { describe, expect, it } from "vitest";

import { chromeIntent, isIosAtLeast, readPlatform, systemBrowser } from "./platform";

const IOS_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IOS_OLD_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1";
const IOS_HOME_SCREEN = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IOS_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
const IOS_FACEBOOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/441.0.0.23.105;FBBV/553383735;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.1;FBSS/3;FBID/phone;FBLC/vi_VN;FBOP/5]";
const IOS_MESSENGER = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 LightSpeed [FBAN/MessengerLiteForiOS;FBAV/441.0.0.23.105;FBBV/553383735;FBDV/iPhone15,2]";
const IOS_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.32.112 (iPhone15,2; iOS 17_4; vi_VN; vi; scale=3.00; 1179x2556; 552268420)";
const IOS_ZALO = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/526 ZaloTheme/light ZaloLanguage/vn";
const IOS_GOOGLE_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/300.0.598994205 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_SAMSUNG = "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36";
const ANDROID_ZALO = "Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 Zalo android/12100658 ZaloTheme/light ZaloLanguage/vi";
const ANDROID_FACEBOOK = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240305.019; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.6261.105 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/454.0.0.44.108;]";
const ANDROID_MESSENGER = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240305.019; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.6261.105 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/454.0.0.44.108;]";
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36";
const WINDOWS_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const MAC_SAFARI = IPAD_DESKTOP;

describe("readPlatform", () => {
  it("reads an iPhone's Safari tab, its version and its Home Screen app", () => {
    expect(readPlatform(IOS_SAFARI)).toEqual({ os: "ios", browser: "safari", isStandalone: false, iosVersion: 17.04 });
    expect(readPlatform(IOS_OLD_SAFARI).iosVersion).toBeLessThan(16.04);
    // The Home Screen app drops Safari's token; it is not some app's web view.
    expect(readPlatform(IOS_HOME_SCREEN, { isStandalone: true })).toEqual({ os: "ios", browser: "other", isStandalone: true, iosVersion: 17.04 });
  });

  it("takes an iPad asking for the desktop site as iOS, and a Mac as a computer", () => {
    expect(readPlatform(IPAD_DESKTOP, { touchPoints: 5 }).os).toBe("ios");
    expect(readPlatform(MAC_SAFARI, { touchPoints: 0 })).toEqual({ os: "desktop", browser: "safari", isStandalone: false });
  });

  it("reads Chrome on iPhone as a browser, not an app", () => {
    expect(readPlatform(IOS_CHROME)).toMatchObject({ os: "ios", browser: "chrome" });
    expect(readPlatform(IOS_CHROME).inApp).toBeUndefined();
  });

  it("names the apps whose built-in browser opened the page", () => {
    expect(readPlatform(IOS_FACEBOOK).inApp).toBe("facebook");
    expect(readPlatform(IOS_MESSENGER).inApp).toBe("messenger");
    expect(readPlatform(IOS_INSTAGRAM).inApp).toBe("instagram");
    expect(readPlatform(IOS_ZALO).inApp).toBe("zalo");
    expect(readPlatform(IOS_GOOGLE_APP).inApp).toBe("google");
    expect(readPlatform(ANDROID_ZALO)).toMatchObject({ os: "android", inApp: "zalo" });
    expect(readPlatform(ANDROID_FACEBOOK).inApp).toBe("facebook");
    expect(readPlatform(ANDROID_MESSENGER).inApp).toBe("messenger");
  });

  it("knows a plain web view by its shape, and Telegram by its globals", () => {
    expect(readPlatform(IOS_HOME_SCREEN).inApp).toBe("webview");
    expect(readPlatform(ANDROID_WEBVIEW).inApp).toBe("webview");
    expect(readPlatform(IOS_SAFARI, { hasTelegramProxy: true }).inApp).toBe("telegram");
  });

  it("reads Android's browsers and a computer's", () => {
    expect(readPlatform(ANDROID_CHROME)).toEqual({ os: "android", browser: "chrome", isStandalone: false });
    expect(readPlatform(ANDROID_SAMSUNG)).toEqual({ os: "android", browser: "samsung", isStandalone: false });
    expect(readPlatform(ANDROID_CHROME, { isStandalone: true }).isStandalone).toBe(true);
    expect(readPlatform(WINDOWS_EDGE)).toEqual({ os: "desktop", browser: "edge", isStandalone: false });
  });
});

describe("systemBrowser", () => {
  it("sends iPhone to Safari and Android to Chrome", () => {
    expect(systemBrowser("ios")).toBe("Safari");
    expect(systemBrowser("android")).toBe("Chrome");
  });
});

describe("isIosAtLeast", () => {
  it("compares the minor version as a number, not a decimal", () => {
    expect(isIosAtLeast(readPlatform(IOS_SAFARI), 16, 4)).toBe(true);
    expect(isIosAtLeast(readPlatform(IOS_OLD_SAFARI), 16, 4)).toBe(false);
    expect(isIosAtLeast(readPlatform(ANDROID_CHROME), 16, 4)).toBe(true);
  });
});

describe("chromeIntent", () => {
  it("hands the same address to Chrome on Android", () => {
    expect(chromeIntent("https://app.example.com/settings?x=1#k")).toBe(
      "intent://app.example.com/settings?x=1#Intent;scheme=https;package=com.android.chrome;end",
    );
  });
});
