import { createSignal } from "solid-js";

import { isStandaloneNow, platform, type Platform } from "./platform";

// Adding Afar to the Home Screen. Android's browsers offer their own install
// prompt (beforeinstallprompt), kept here until the person asks; iPhone has
// none, so the app shows the taps in Safari's Share menu. On iPhone only the
// Home Screen app gets notifications.

type InstallPromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** How this phone adds Afar: already done, the browser's own prompt, or the steps for its browser. */
export type InstallWay = "installed" | "prompt" | "ios" | "android" | "samsung" | "inApp" | "none";

export function installWay(p: Platform, hasPrompt: boolean, isInstalled: boolean): InstallWay {
  if (isInstalled) return "installed";
  // An app's built-in browser cannot add to the Home Screen: open the system browser first.
  if (p.inApp) return "inApp";
  if (hasPrompt) return "prompt";
  if (p.os === "ios") return "ios";
  if (p.os === "android") return p.browser === "samsung" ? "samsung" : "android";
  return "none";
}

const [deferred, setDeferred] = createSignal<InstallPromptEvent>();
const [isInstalled, setInstalled] = createSignal(platform.isStandalone);

/** Call once at start, before the browser fires its prompt. */
export function watchInstall(): void {
  addEventListener("beforeinstallprompt", event => {
    // Kept for the Settings row instead of the browser's own mini bar.
    event.preventDefault();
    setDeferred(event as InstallPromptEvent);
  });
  addEventListener("appinstalled", () => {
    setDeferred(undefined);
    setInstalled(true);
  });
  globalThis.matchMedia?.("(display-mode: standalone)").addEventListener("change", () => setInstalled(isStandaloneNow()));
}

export const installNow = () => installWay(platform, deferred() !== undefined, isInstalled());

/** Shows the browser's install prompt; true when the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred();
  if (!event) return false;
  setDeferred(undefined);
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
}
