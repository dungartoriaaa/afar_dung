// Wires the service worker together. Listeners are added synchronously in
// start(), as MV3 requires for events that wake a sleeping worker.
import type { ChromeApi, StorageArea } from "../chrome-api";
import { isPopupRequest } from "../messages";
import { Careful } from "./careful";
import { DebuggerRelay, type Emit } from "./debugger";
import { SessionGroups } from "./groups";
import { FetchGuard } from "./guard";
import { createMethods } from "./methods";
import { DevtoolsMonitor } from "./monitor";
import { NativeLink } from "./native-link";
import { TabOverlay } from "./overlay";
import { createPopupApi, stopClaude } from "./popup-api";
import { Reloader } from "./reload";
import { Settings } from "./settings";
import { LinkState } from "./state";
import { TabUse } from "./tab-use";

/** The host names a discovery file after the id, so it takes only these (docs/chrome-link.md). */
const INSTANCE_ID = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * A random id made once per profile and kept in chrome.storage.local, which
 * Chrome stores inside the profile's folder: the native host finds the profile
 * (and its name) by looking for these bytes. A stored value the host would
 * refuse is replaced.
 */
export async function loadInstanceId(local: StorageArea): Promise<string> {
  const stored = (await local.get("instanceId")).instanceId;
  if (typeof stored === "string" && INSTANCE_ID.test(stored)) return stored;
  const id = crypto.randomUUID();
  await local.set({ instanceId: id });
  return id;
}

export function createBackground(chrome: ChromeApi, userAgent: string) {
  const state = new LinkState(chrome.storage.session);
  const settings = new Settings(chrome.storage.local);
  const monitor = new DevtoolsMonitor(settings);
  const emit: Emit = (event, data) => link.emit(event, data);
  const groups = new SessionGroups(chrome, state);
  const careful = new Careful(chrome.storage.local);
  const guard = new FetchGuard(chrome, () => careful.isOn);
  const overlay = new TabOverlay(chrome);
  const tabUse = new TabUse(chrome);
  const onUserInput = (tabId: number, isStop: boolean): void => {
    tabUse.used(tabId);
    void (isStop ? stopClaude(relay, emit) : pauseTab(tabId));
  };
  const relay = new DebuggerRelay(chrome, state, emit, onUserInput, monitor, guard, overlay);
  let instanceId: Promise<string> | null = null;
  const getInstanceId = () => (instanceId ??= loadInstanceId(chrome.storage.local));
  const onRemembered = () => emit("careful", { on: careful.isOn });
  const methods = createMethods({ chrome, state, groups, relay, settings, monitor, guard, overlay, careful, tabUse, setCareful, onRemembered });
  const reloader = new Reloader(chrome, guard);
  methods.set("extension.reload", reloader.method);
  const link = new NativeLink({ chrome, methods, instanceId: getInstanceId, userAgent, reload: (buildId) => reloader.request(buildId) });
  const popup = createPopupApi({ chrome, state, groups, relay, link, emit, settings, monitor, careful, setCareful });
  const ready = Promise.all([state.load(), settings.load(), careful.load()]).then(() => relay.detachLeftovers());

  /**
   * Careful mode switched (the popup, or the mod for /afar chrome careful and
   * the dashboard). Every tab is let go, so no request held under the old
   * setting outlives it; the mod hears the settings event.
   */
  async function setCareful(on: boolean): Promise<void> {
    if (on === careful.isOn) return;
    await careful.setOn(on);
    await relay.detachAll();
    emit("settings", { fullDevtools: settings.fullDevtools, careful: on });
  }

  /** The person typed or clicked in a tab Claude was using: stop acting there and tell the mod. */
  async function pauseTab(tabId: number): Promise<void> {
    const record = state.tab(tabId);
    if (record?.paused) return;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    const sessionId = record?.sessionId ?? (tab ? groups.sessionOf(tab) : null) ?? undefined;
    state.setTab(tabId, { ...record, sessionId, paused: true });
    await relay.detach(tabId);
    emit("userInput", { tabId });
  }

  function onTabRemoved(tabId: number): void {
    monitor.forget(tabId);
    overlay.forget(tabId);
    tabUse.forget(tabId);
    void ready.then(() => {
      const tracked = state.tab(tabId) !== undefined || state.isAttached(tabId);
      if (!tracked) return;
      relay.onDetached({ tabId }, "target_closed");
      state.forgetTab(tabId);
      emit("tabClosed", { tabId });
    });
  }

  function start(): void {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      // Only this extension's own popup; there are no content scripts.
      if (sender.id !== chrome.runtime.id || sender.tab || !isPopupRequest(message)) return undefined;
      ready.then(() => popup(message)).then(sendResponse, () => sendResponse(undefined));
      return true;
    });
    chrome.tabs.onRemoved.addListener(onTabRemoved);
    tabUse.start();
    chrome.debugger.onDetach.addListener((source, reason) => void ready.then(() => relay.onDetached(source, reason)));
    chrome.debugger.onEvent.addListener(
      (source, method, params) =>
        void ready.then(() => {
          guard.onEvent(source, method, params);
          // A child target's events (frames, workers) are the guard's alone.
          if (source.sessionId !== undefined) return;
          relay.onEvent(source, method, params);
          monitor.onEvent(source.tabId, method, params);
        }),
    );
    chrome.runtime.onInstalled.addListener(() => void getInstanceId());
    // Wakes the worker when the browser starts; connecting happens below.
    chrome.runtime.onStartup.addListener(() => undefined);
    void ready.then(() => link.connect());
  }

  return { start, ready, state, link, settings, monitor, careful, methods };
}
