// Where the app runs, read once from the user agent and a few flags. Which
// native features work depends on it: an iPhone gets notifications only in the
// Home Screen app, and an app's built-in browser (Zalo, Facebook, Messenger,
// Instagram and the like) usually has no Face ID, camera or notifications for
// web pages. Pure, so each user agent is tested alone.

export type Os = "ios" | "android" | "desktop";
export type Browser = "safari" | "chrome" | "samsung" | "firefox" | "edge" | "other";

/** An app's built-in browser, by the token its user agent carries; "webview" when only the shape says so. */
export type InApp =
  | "zalo" | "messenger" | "facebook" | "instagram" | "threads" | "line" | "tiktok" | "google" | "twitter"
  | "wechat" | "snapchat" | "whatsapp" | "linkedin" | "kakaotalk" | "telegram" | "webview";

export interface Platform {
  os: Os;
  browser: Browser;
  /** Set inside an app's built-in browser. */
  inApp?: InApp;
  /** Opened from the Home Screen (iOS) or installed (Android, desktop). */
  isStandalone: boolean;
  /** iOS major plus minor / 100 (16.4 reads 16.04), from the user agent; Safari 26 and later freeze it at 18.6. */
  iosVersion?: number;
}

export interface PlatformHints {
  /** navigator.maxTouchPoints: an iPad asking for the desktop site says Macintosh but has touch. */
  touchPoints?: number;
  isStandalone?: boolean;
  /** Telegram's webview leaves no token in the user agent, only these globals. */
  hasTelegramProxy?: boolean;
}

// Checked in order: Messenger and Instagram carry Facebook's tokens too.
const IN_APP: [InApp, RegExp][] = [
  ["zalo", /\bZalo/i],
  ["messenger", /FBAN\/Messenger|MessengerForiOS|FB_IAB\/(Orca|MESSENGER)|\bFB[\w_]+\/Messenger/i],
  ["instagram", /\bInstagram/i],
  ["threads", /\bBarcelona/i],
  ["facebook", /\bFBAN\/|\bFBAV\/|\bFB_IAB\/|\bFBIOS\b|\bFB4A\b|\[FB/i],
  ["line", /\bLine\//i],
  ["tiktok", /musical_ly|Bytedance|TikTok/i],
  ["google", /\bGSA\//i],
  ["twitter", /\bTwitter/i],
  ["wechat", /\bMicroMessenger\//i],
  ["snapchat", /Snapchat/i],
  ["whatsapp", /\b(WAiOS|WA4A)\//i],
  ["linkedin", /LinkedInApp/i],
  ["kakaotalk", /KAKAOTALK/i],
];

function osOf(ua: string, touchPoints: number): Os {
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  // iPadOS asks for the desktop site by default, as a Mac with a touch screen.
  if (/Macintosh/.test(ua) && touchPoints > 1) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

function browserOf(ua: string): Browser {
  if (/SamsungBrowser\//.test(ua)) return "samsung";
  if (/EdgiOS\/|EdgA\/|Edg\//.test(ua)) return "edge";
  if (/FxiOS\/|Firefox\//.test(ua)) return "firefox";
  if (/OPR\/|OPiOS\/|YaBrowser\/|CocCoc|UCBrowser\//.test(ua)) return "other";
  if (/CriOS\/|Chrome\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua)) return "safari";
  return "other";
}

function inAppOf(ua: string, os: Os, hints: PlatformHints): InApp | undefined {
  for (const [app, pattern] of IN_APP) if (pattern.test(ua)) return app;
  if (hints.hasTelegramProxy) return "telegram";
  // An iOS web view without Safari's token, or Android's "; wv)" marker: some app's own browser.
  if (os === "ios" && /AppleWebKit/.test(ua) && !/Safari\//.test(ua) && !hints.isStandalone) return "webview";
  if (os === "android" && /;\s?wv\)/.test(ua)) return "webview";
  return undefined;
}

export function readPlatform(ua: string, hints: PlatformHints = {}): Platform {
  const os = osOf(ua, hints.touchPoints ?? 0);
  const version = /OS (\d+)_(\d+)/.exec(ua);
  const inApp = inAppOf(ua, os, hints);
  return {
    os,
    browser: browserOf(ua),
    ...(inApp && { inApp }),
    isStandalone: hints.isStandalone === true,
    ...(os === "ios" && version && { iosVersion: Number(version[1]) + Number(version[2]) / 100 }),
  };
}

/** Whether an iPhone runs at least iOS major.minor; true off iOS and when the version is unknown. */
export const isIosAtLeast = (p: Platform, major: number, minor = 0) =>
  p.os !== "ios" || p.iosVersion === undefined || p.iosVersion >= major + minor / 100;

/** The browser to send someone to from an app's built-in one. */
export const systemBrowser = (os: Os) => (os === "ios" ? "Safari" : "Chrome");

/**
 * The same page as an Android intent for Chrome, which most apps' own browsers
 * (Zalo, Facebook, Messenger, Instagram) hand to Chrome when tapped; where one
 * does not, nothing happens and the copied link still works.
 */
export function chromeIntent(href: string): string {
  const url = new URL(href);
  // No fragment: its # would end the address inside the intent.
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(":", "")};package=com.android.chrome;end`;
}

/** An app's own name for the in-app banner; the plain web view has none. */
export const IN_APP_NAMES: Record<Exclude<InApp, "webview">, string> = {
  zalo: "Zalo", messenger: "Messenger", facebook: "Facebook", instagram: "Instagram", threads: "Threads",
  line: "LINE", tiktok: "TikTok", google: "Google", twitter: "X", wechat: "WeChat", snapchat: "Snapchat",
  whatsapp: "WhatsApp", linkedin: "LinkedIn", kakaotalk: "KakaoTalk", telegram: "Telegram",
};

/** Opened as an installed app: display-mode standalone, or iOS's own flag. */
export function isStandaloneNow(): boolean {
  if (typeof navigator === "undefined") return false;
  const isIosApp = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIosApp || globalThis.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** This page's platform. */
export const platform: Platform =
  typeof navigator === "undefined"
    ? { os: "desktop", browser: "other", isStandalone: false }
    : readPlatform(navigator.userAgent, {
        touchPoints: navigator.maxTouchPoints,
        isStandalone: isStandaloneNow(),
        hasTelegramProxy: typeof window !== "undefined" && ("TelegramWebviewProxy" in window || "TelegramWebview" in window),
      });
