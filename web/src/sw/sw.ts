/// <reference lib="webworker" />
// Afar's service worker: the app shell for offline launches, and Web Push.
// Pushes come straight from the computer (never through the relay) and carry a
// sealed envelope that only this phone's pair key opens (architecture.md, "Push").
import { open, parseMessage, type Envelope } from "@afar/protocol";

import { en } from "../i18n/en";
import { COMPUTERS, run } from "../remote/db";
import type { PairedComputer } from "../remote/device-store";
import { loadPrefs, type Prefs, type PushWord } from "../remote/prefs";
import { noticeTag } from "../remote/settled-notices";
import { assetAnswer } from "./assets";
import { answerNavigation, navigationChoice, standInPage } from "./navigation";

declare const self: ServiceWorkerGlobalScope;
declare const SW_VERSION: string;
/** The build's scripts and styles, kept at install so a restart or a lost link never leaves a screen without its code. */
declare const SW_ASSETS: string[];

const SHELL = `afar-shell-${SW_VERSION}`;
const APP_PAGE = "/";

self.addEventListener("install", event => {
  event.waitUntil(
    caches
      .open(SHELL)
      // The app page must be kept; each asset is kept as it can be, the rest as they load.
      .then(cache => cache.add(APP_PAGE).then(() => Promise.allSettled(SW_ASSETS.map(asset => cache.add(asset)))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("afar-shell-") && key !== SHELL).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/v1")) return;
  if (request.mode === "navigate") {
    // Fresh page when the network brings it; the kept one when offline, slow, or while the host
    // restarts and answers with something else (navigation.ts). Only the app page itself is kept.
    const network = fetch(request).then(response => {
      const choice = navigationChoice(response, url.pathname);
      if (choice.use === "network" && choice.isKept) {
        const copy = response.clone();
        void caches.open(SHELL).then(cache => cache.put(APP_PAGE, copy));
      }
      return { response, choice };
    });
    event.waitUntil(network.catch(() => undefined));
    event.respondWith(caches.match(APP_PAGE).then(kept => answerNavigation(network, kept, () => standInPage(en["conn.reconnecting"]))));
    return;
  }
  // Built assets carry a content hash, so a cached copy never goes stale; the
  // app page sent in place of one gone after a deploy is never kept (assets.ts).
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        hit =>
          hit ??
          fetch(request).then(fetched => {
            const { response, isKept } = assetAnswer(fetched);
            if (isKept) {
              const copy = response.clone();
              void caches.open(SHELL).then(cache => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});

type Note = Extract<ReturnType<typeof parseMessage>, { ok: true }>["message"] & { type: "push.note" };

async function readNote(data: PushMessageData | null): Promise<{ note: Note; computer: string } | undefined> {
  try {
    const envelope = data?.json() as Envelope;
    const computers = await run<PairedComputer[]>(COMPUTERS, "readonly", store => store.getAll());
    const paired = computers.find(c => c.room === envelope.room && c.deviceId === envelope.to);
    if (!paired) return undefined;
    const payload = await open({ key: paired.pairKey, envelope, expectedFrom: "computer", self: paired.deviceId });
    const parsed = parseMessage(payload);
    if (!parsed.ok || parsed.message.type !== "push.note") return undefined;
    return { note: parsed.message, computer: paired.computer };
  } catch {
    return undefined;
  }
}

// The app writes these lines in its language; English until it has.
function words(prefs: Prefs) {
  return (key: PushWord, computer: string) => (prefs.words[key] ?? en[key]).replace("{computer}", computer);
}

// Every push must show a notification (browsers revoke silent subscriptions),
// so anything this phone cannot open still shows a plain one.
self.addEventListener("push", event => {
  event.waitUntil(
    (async () => {
      const [prefs, read] = await Promise.all([loadPrefs(), readNote(event.data)]);
      const say = words(prefs);
      if (!read) {
        await self.registration.showNotification("Afar", { body: say("push.generic", ""), icon: "/icon-192.png", tag: "afar" });
        return;
      }
      const { note, computer } = read;
      const isUsage = note.kind === "usage";
      const generic = note.kind === "decision" ? "push.decision" : note.kind === "error" ? "push.error"
        : isUsage ? "push.usage" : "push.done";
      // The lock screen stays generic unless the person turned previews on (ux.md, flow 1).
      // A usage line ("5-hour limit at 83%") holds nothing from a session, so it always shows.
      const title = prefs.hasPreviews && !isUsage ? note.title : computer;
      const body = (prefs.hasPreviews || isUsage) && note.text ? note.text : say(generic, computer);
      // A decision waiting: a dot on the Home Screen icon where there is one; the app sets the count when opened.
      if (note.kind === "decision") void (self.navigator as WorkerNavigator & { setAppBadge?: () => Promise<void> }).setAppBadge?.().catch(() => undefined);
      await self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        tag: noticeTag(note.sessionId, note.kind),
        renotify: note.kind === "decision",
        requireInteraction: note.kind === "decision",
        data: { url: isUsage ? "/" : `/s/${encodeURIComponent(note.sessionId)}` },
      } as NotificationOptions);
    })(),
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = (event.notification.data as { url?: string } | null)?.url ?? APP_PAGE;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find(client => new URL(client.url).origin === self.location.origin);
      if (!open) {
        await self.clients.openWindow(target);
        return;
      }
      await open.focus();
      await open.navigate(target).catch(() => open.postMessage({ type: "navigate", url: target }));
    })(),
  );
});
