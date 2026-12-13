// What the toolbar popup can ask of the service worker: its state, "Let Claude
// use this tab", Stop, the "Full DevTools access" switch, and Careful mode with
// the "Always allow" answers it keeps. These come from the person: handing a
// tab over gives it to one session, with its site, and hands back a tab Claude
// paused in. The popup is the only way to the DevTools switch.
import type { ChromeApi } from "../chrome-api";
import { NO_GROUP } from "../chrome-api";
import type { PopupRequest, PopupSession, PopupState } from "../messages";
import type { Careful } from "./careful";
import type { DebuggerRelay, Emit } from "./debugger";
import type { SessionGroups } from "./groups";
import type { DevtoolsMonitor } from "./monitor";
import type { NativeLink } from "./native-link";
import { isWebUrl } from "./policy";
import type { Settings } from "./settings";
import type { LinkState } from "./state";

export interface PopupDeps {
  chrome: ChromeApi;
  state: LinkState;
  groups: SessionGroups;
  relay: DebuggerRelay;
  link: Pick<NativeLink, "settled" | "connected" | "connect">;
  emit: Emit;
  settings: Settings;
  monitor: DevtoolsMonitor;
  careful: Careful;
  setCareful: (on: boolean) => Promise<void>;
}

/** Stop, from the popup or the pill on Claude's frame in a page: every tab is let go and the mod hears it. */
export async function stopClaude(relay: Pick<DebuggerRelay, "detachAll">, emit: Emit): Promise<void> {
  await relay.detachAll();
  emit("stop", {});
}

export function createPopupApi({ chrome, state, groups, relay, link, emit, settings, monitor, careful, setCareful }: PopupDeps) {
  /**
   * The person flipped the switch. Every tab is let go, so nothing set up
   * under the old setting (page scripts, intercepted requests, the DevTools
   * log) outlives it; Claude's next step attaches again under the new one.
   */
  async function setFullDevtools(on: boolean): Promise<void> {
    if (on === settings.fullDevtools) return;
    await settings.setFullDevtools(on);
    await relay.detachAll();
    if (!on) monitor.clear();
    emit("settings", { fullDevtools: on });
  }

  async function handOver(tabId: number, sessionId: string | undefined): Promise<void> {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || tab.id === undefined || !isWebUrl(tab.url)) return;
    const paused = state.tab(tabId);
    if (paused?.paused) {
      // Handing back a tab the person was using: Claude carries on where it was.
      state.setTab(tabId, { ...paused, paused: false });
      emit("handover", paused.sessionId ? { tabId, sessionId: paused.sessionId } : { tabId });
      return;
    }
    const live = await groups.liveSessions();
    // With one session the choice is obvious; with several the popup asks.
    const session = live.find((s) => s.id === sessionId) ?? (live.length === 1 ? live[0] : undefined);
    const ownGroup = tab.groupId !== NO_GROUP && !groups.sessionOf(tab) ? tab.groupId : undefined;
    state.setTab(tabId, { ...state.tab(tabId), handedOver: true, sessionId: session?.id, previousGroupId: ownGroup });
    if (session) await groups.addTab(session.id, { ...tab, id: tab.id });
    emit("handover", session ? { tabId, sessionId: session.id } : { tabId });
  }

  async function snapshot(tabId: number | undefined): Promise<PopupState> {
    const sessions: PopupSession[] = [];
    for (const { id, record, group } of await groups.liveSessions()) {
      const tabs = await chrome.tabs.query({ groupId: group.id });
      sessions.push({ id, title: record.title, color: record.color, tabs: tabs.length });
    }
    // The person's own tabs Claude is using: they stay where they are, so no group counts them.
    const borrowed = state.tabs().filter(([, record]) => record.borrowed).length;
    // Opening the popup tries the helper again at once, so a fix shows without waiting out the backoff.
    if (!link.connected) await link.connect().catch(() => undefined);
    const result: PopupState = {
      connected: await link.settled(),
      sessions,
      borrowed,
      fullDevtools: settings.fullDevtools,
      careful: { on: careful.isOn, ...careful.remembered() },
    };
    const tab = tabId === undefined ? null : await chrome.tabs.get(tabId).catch(() => null);
    if (tab && tabId !== undefined) {
      const record = state.tab(tabId);
      result.tab = {
        tabId,
        web: isWebUrl(tab.url),
        handedOver: record?.handedOver === true,
        borrowed: record?.borrowed === true,
        controlled: record?.handedOver === true || record?.borrowed === true || groups.sessionOf(tab) !== null,
        paused: record?.paused === true,
      };
    }
    return result;
  }

  return async function handle(request: PopupRequest): Promise<PopupState> {
    if (request.kind === "handover") {
      await handOver(request.tabId, request.sessionId);
      return snapshot(request.tabId);
    }
    if (request.kind === "devtools") {
      await setFullDevtools(request.on);
      return snapshot(request.tabId);
    }
    if (request.kind === "careful") {
      await setCareful(request.on);
      return snapshot(request.tabId);
    }
    if (request.kind === "forget") {
      await careful.forget(request.site !== undefined ? { site: request.site } : { kind: request.action, host: request.host }).catch(() => undefined);
      emit("careful", { on: careful.isOn });
      return snapshot(request.tabId);
    }
    if (request.kind === "stop") {
      await stopClaude(relay, emit);
      return snapshot(request.tabId);
    }
    return snapshot(request.tabId);
  };
}
