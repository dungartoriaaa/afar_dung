import { createEffect, createRoot, createSignal } from "solid-js";
import { b64urlDecode, b64urlEncode } from "@afar/protocol";

import { t } from "../i18n";
import { pushSupport, type PushState } from "../model/push-hints";
import { DEFAULT_PREFS, PUSH_WORDS, loadPrefs, savePrefs, type Prefs, type PushKind } from "../remote/prefs";
import { platform } from "./platform";
import { remote } from "./remote";

// The phone's half of Web Push: permission, the browser subscription made with
// the computer's VAPID key, and telling the computer where to push. The
// computer sends the pushes itself (task T11); the service worker shows them.

export type { PushState };

const [prefs, setPrefs] = createSignal<Prefs>(DEFAULT_PREFS);
const [permission, setPermission] = createSignal<NotificationPermission>(
  "Notification" in globalThis ? Notification.permission : "denied",
);
const [subscribed, setSubscribed] = createSignal(false);
const SENT_KEY = "afar.pushSent";

export { prefs };

function support() {
  return pushSupport(platform, "serviceWorker" in navigator && "PushManager" in globalThis && "Notification" in globalThis);
}

export function pushState(): PushState {
  const supported = support();
  if (supported !== "ok") return supported;
  // A blocked site can only be unblocked in the browser's own settings, so say so up front.
  if (permission() === "denied") return "denied";
  if (!prefs().isPushOn) return "off";
  return subscribed() ? "on" : "waiting";
}

async function update(change: Partial<Prefs>): Promise<void> {
  const next = { ...prefs(), ...change };
  setPrefs(next);
  await savePrefs(next).catch(() => undefined);
  await sync();
}

/** Asks for permission and turns notifications on; the subscription follows once the computer's key is here. */
export async function enableNotifications(): Promise<void> {
  if (support() !== "ok") return;
  setPermission(await Notification.requestPermission());
  await update({ isPushOn: permission() === "granted" });
}

export async function disableNotifications(): Promise<void> {
  await update({ isPushOn: false });
}

export function setPushKind(kind: PushKind, isOn: boolean): Promise<void> {
  const kinds = prefs().kinds.filter(k => k !== kind);
  return update({ kinds: isOn ? [...kinds, kind] : kinds });
}

export function setPreviews(hasPreviews: boolean): Promise<void> {
  return update({ hasPreviews });
}

function sameKey(subscription: PushSubscription, key: string): boolean {
  const current = subscription.options.applicationServerKey;
  return current !== null && b64urlEncode(new Uint8Array(current)) === key;
}

/** Brings the browser subscription and the computer's copy in line with the preferences. */
async function sync(): Promise<void> {
  if (support() !== "ok") return;
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  const key = remote.pushKey();
  const isWanted = prefs().isPushOn && Notification.permission === "granted";

  if (!isWanted) {
    if (subscription) await subscription.unsubscribe().catch(() => false);
    setSubscribed(false);
    if (localStorage.getItem(SENT_KEY)) {
      localStorage.removeItem(SENT_KEY);
      await remote.sendPush(undefined, []);
    }
    return;
  }
  if (!key) {
    setSubscribed(Boolean(subscription));
    return;
  }
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe().catch(() => false);
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: b64urlDecode(key) as Uint8Array<ArrayBuffer>,
  });
  setSubscribed(true);

  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) return;
  const kinds = prefs().kinds;
  // Ping brings the key every 30 s; tell the computer only what changed.
  const signature = JSON.stringify([endpoint, kinds, key]);
  if (localStorage.getItem(SENT_KEY) === signature) return;
  await remote.sendPush({ endpoint, p256dh: keys.p256dh, auth: keys.auth }, kinds);
  localStorage.setItem(SENT_KEY, signature);
}

/** Shows a notification from this phone itself, to check that they appear; false when it could not. */
export async function showTestNotification(): Promise<boolean> {
  if (support() !== "ok" || Notification.permission !== "granted") return false;
  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("no service worker")), 5000)),
    ]);
    await registration.showNotification("Afar", { body: t("settings.notify.testBody"), icon: "/icon-192.png", tag: "afar-test" });
    return true;
  } catch {
    return false;
  }
}

/** Starts the service worker and keeps push in step with the key, preferences and language. */
export function startNotifications(): void {
  if (!("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  // A notification tap on an open window that cannot navigate asks the app to.
  navigator.serviceWorker.addEventListener("message", event => {
    const data = event.data as { type?: string; url?: string } | null;
    if (data?.type === "navigate" && data.url?.startsWith("/")) location.assign(data.url);
  });
  void loadPrefs().then(saved =>
    createRoot(() => {
      setPrefs(saved);
      // The shown computer's key: it arrives with a ping, and changes with a switch of computer.
      createEffect(() => {
        remote.pushKey();
        void sync().catch(() => undefined);
      });
      // The service worker words generic notifications in the app's language.
      createEffect(() => {
        const words = Object.fromEntries(PUSH_WORDS.map(key => [key, t(key)]));
        if (PUSH_WORDS.some(key => prefs().words[key] !== words[key])) void update({ words });
      });
    }),
  );
}
