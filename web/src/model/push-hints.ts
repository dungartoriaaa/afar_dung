// The one line under Notifications in Settings: why they cannot be turned on
// here, or how to unblock them, in the words of this phone's own settings.
import type { MessageKey } from "../i18n/en";
import type { Platform } from "../app/platform";

export type PushState =
  | "unsupported" // no service worker or Push API here
  | "install" // iPhone in a browser tab: push needs the Home Screen app
  | "updateIos" // iPhone before iOS 16.4: no web push at all
  | "inApp" // an app's built-in browser
  | "off"
  | "denied"
  | "waiting" // on, but the computer has not sent its key yet
  | "on";

/** Whether this browser can have Web Push, and if not, why. */
export function pushSupport(p: Platform, hasPush: boolean): "ok" | "install" | "updateIos" | "inApp" | "unsupported" {
  if (hasPush) return "ok";
  if (p.inApp) return "inApp";
  if (p.os === "ios") {
    const isOld = p.iosVersion !== undefined && p.iosVersion < 16.04;
    if (isOld) return "updateIos";
    return p.isStandalone ? "unsupported" : "install";
  }
  return "unsupported";
}

/** Blocked: where this phone lets them through again. */
function deniedHint(p: Platform): MessageKey {
  if (p.os === "ios") return "settings.notify.deniedIos";
  if (p.os === "android") {
    if (p.isStandalone) return "settings.notify.deniedAndroidApp";
    return p.browser === "samsung" ? "settings.notify.deniedSamsung" : "settings.notify.deniedAndroid";
  }
  return "settings.notify.denied";
}

export function pushHint(state: PushState, p: Platform): MessageKey | undefined {
  switch (state) {
    case "install":
      return "settings.notify.install";
    case "updateIos":
      return "settings.notify.updateIos";
    case "inApp":
      return "settings.notify.inApp";
    case "denied":
      return deniedHint(p);
    case "unsupported":
      return "settings.notify.unsupported";
    case "waiting":
      return "settings.notify.waiting";
    default:
      return undefined;
  }
}
