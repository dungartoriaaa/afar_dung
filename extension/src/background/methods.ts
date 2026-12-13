// The calls the native host may make (docs/chrome-link.md, methods table).
// Every check that protects the person's own tabs from being closed or moved
// happens here, not in the host or the mod.
import type { ChromeApi, Tab } from "../chrome-api";
import type { Careful } from "./careful";
import { NO_GROUP } from "../chrome-api";
import type { ErrorCode } from "../messages";
import type { DebuggerRelay } from "./debugger";
import { secretPathRefusal } from "./files";
import type { SessionGroups } from "./groups";
import type { FetchGuard } from "./guard";
import { type DevtoolsMonitor, ENTRIES_MAX, isStatusFilter, type Level, type NetworkEntry } from "./monitor";
import { KINDS, type StepCue, type TabOverlay } from "./overlay";
import { cdpRefusal, fullCdpRefusal, isWebUrl } from "./policy";
import type { Settings } from "./settings";
import type { LinkState } from "./state";
import type { TabUse } from "./tab-use";

export const NAVIGATE_TIMEOUT_MS = 20_000;
/** A response body handed up is cut here; Chrome keeps the whole while the tab stays attached. */
export const BODY_MAX = 200_000;
export const DEVTOOLS_OFF = "Full DevTools access is off in this profile; the person can turn it on in the Afar Browser Link popup";
export const NO_FILE_ACCESS =
  'Uploads need "Allow access to file URLs" for Afar Browser Link: the person turns it on once in chrome://extensions, in its Details';

const LEVELS: ReadonlySet<string> = new Set<Level>(["error", "warning", "info", "log", "debug"]);

export class CallError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type Params = Record<string, unknown>;
export type Method = (params: Params) => Promise<unknown>;

export interface MethodDeps {
  chrome: ChromeApi;
  state: LinkState;
  groups: SessionGroups;
  relay: DebuggerRelay;
  settings: Settings;
  monitor: DevtoolsMonitor;
  guard: FetchGuard;
  overlay: Pick<TabOverlay, "cue" | "hidden">;
  careful: Careful;
  /** Which tabs the person used in the last few seconds: none of them is closed or covered. */
  tabUse: TabUse;
  /** The person or the mod switched Careful mode: what was set up under the old setting is let go. */
  setCareful: (on: boolean) => Promise<void>;
  /** The "Always allow" answers changed: every session reads them again. */
  onRemembered: () => void;
}

export function createMethods({ chrome, state, groups, relay, settings, monitor, guard, overlay, careful, tabUse, setCareful, onRemembered }: MethodDeps): Map<string, Method> {
  /**
   * A tab Claude may act in: any tab of the profile the person is not using
   * right now. One of the person's own must be a web page; it is marked as the
   * session's (never moved into its group) so the popup, Stop and the
   * session's end cover it. Which sites a session may use is the mod's
   * question to the person.
   */
  async function usableTab(tabId: number, sessionId: string | undefined): Promise<Tab> {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new CallError("not-found", `no tab ${tabId}`);
    const record = state.tab(tabId);
    if (record?.paused) throw new CallError("not-allowed", "the person is using this tab; Claude waits until they hand it back");
    if (record?.openedByClaude || record?.handedOver || groups.sessionOf(tab)) return tab;
    if (!isWebUrl(tab.url)) throw new CallError("not-allowed", "Claude can use only web pages (http and https)");
    if (!record?.borrowed || record.sessionId !== sessionId) {
      state.setTab(tabId, { borrowed: true, ...(sessionId !== undefined && { sessionId }) });
    }
    return tab;
  }

  /** Claude works in the background unless asked: the tab opens without taking focus. */
  async function openTab(url: string, windowId: number | undefined, background: boolean): Promise<Tab & { id: number }> {
    const tab = await chrome.tabs.create({ url, active: !background, windowId }).catch(async () => {
      const opened = await chrome.windows.create({ url, focused: !background });
      return opened.tabs?.[0];
    });
    if (tab?.id === undefined) throw new CallError("failed", "Chrome did not open the tab");
    if (!background) {
      // Claude's own switch, not the person's use of the tab.
      tabUse.claimOpened(tab.id, tab.windowId);
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
    }
    return tab as Tab & { id: number };
  }

  /** Before Claude brings a tab to the front: never over a tab the person used in the last 10 s, and the switch claimed as Claude's. */
  async function toFront(tab: Tab & { id: number }): Promise<void> {
    const inUse = await tabUse.focusRefusal(tab.id, tab.windowId);
    if (inUse) throw new CallError("not-allowed", inUse);
    tabUse.claim(tab.id, tab.windowId);
  }

  /**
   * A tab whose DevTools log Claude may read: full DevTools access on, and a
   * tab Claude may use. Attaches, so recording starts if it had not; true
   * when it attached just now.
   */
  async function watchedTab(p: Params): Promise<{ tabId: number; isFresh: boolean }> {
    if (!settings.fullDevtools) throw new CallError("devtools-off", DEVTOOLS_OFF);
    const tabId = tabIdParam(p.tabId);
    await usableTab(tabId, sessionIdParam(p.sessionId));
    return { tabId, isFresh: await relay.watch(tabId) };
  }

  /** The body Chrome still holds for a finished request, cut at BODY_MAX; binary bodies by size only. */
  async function responseBody(tabId: number, entry: NetworkEntry): Promise<Record<string, unknown>> {
    if (!entry.done) return { unavailable: "the response has not finished loading" };
    if (entry.failed !== undefined) return { unavailable: "the request failed, so there is no body" };
    try {
      const got = (await relay.send(tabId, "Network.getResponseBody", { requestId: entry.requestId })) as { body?: unknown; base64Encoded?: unknown };
      const body = typeof got.body === "string" ? got.body : "";
      if (got.base64Encoded === true) return { binary: true, size: Math.floor((body.length * 3) / 4) };
      return { text: body.slice(0, BODY_MAX), size: body.length, isCut: body.length > BODY_MAX };
    } catch (error) {
      return { unavailable: errorText(error) };
    }
  }

  return new Map<string, Method>([
    [
      "tabs.list",
      async () => {
        const tabs = await chrome.tabs.query({});
        return { tabs: tabs.filter((tab) => tab.id !== undefined).map((tab) => describeTab(tab, state, groups)) };
      },
    ],
    [
      "tabs.open",
      async (p) => {
        const url = webUrl(p.url);
        const session = sessionParam(p.session);
        await groups.remember(session.id, session.title);
        const group = await groups.liveGroup(session.id);
        if (p.background !== undefined && typeof p.background !== "boolean") throw new CallError("bad-request", "background must be true or false");
        const tab = await openTab(url, group?.windowId, p.background !== false);
        state.setTab(tab.id, { sessionId: session.id, openedByClaude: true });
        await groups.addTab(session.id, tab);
        return { tabId: tab.id };
      },
    ],
    [
      "tabs.navigate",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        const url = webUrl(p.url);
        await usableTab(tabId, sessionIdParam(p.sessionId));
        await navigateAndWait(chrome, tabId, url);
        return {};
      },
    ],
    [
      // Any tab: the mod's skill keeps the person's own for when they ask. Never one they are using or used in the last 10 s.
      "tabs.close",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        if (!(await chrome.tabs.get(tabId).catch(() => null))) throw new CallError("not-found", `no tab ${tabId}`);
        if (state.tab(tabId)?.paused) throw new CallError("not-allowed", "the person is using this tab");
        const inUse = tabUse.closeRefusal(tabId);
        if (inUse) throw new CallError("not-allowed", inUse);
        await relay.detach(tabId);
        await chrome.tabs.remove(tabId).catch(() => undefined);
        state.forgetTab(tabId);
        monitor.forget(tabId);
        return {};
      },
    ],
    [
      // The tab in front of its window, and the window in front, so the person can watch; never over a tab they used in the last 10 s.
      "tabs.focus",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        const tab = await chrome.tabs.get(tabId).catch(() => null);
        if (!tab) throw new CallError("not-found", `no tab ${tabId}`);
        await toFront({ ...tab, id: tabId });
        await chrome.tabs.update(tabId, { active: true });
        await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
        return {};
      },
    ],
    [
      "cdp.send",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        const isFull = settings.fullDevtools;
        const refusal = isFull ? fullCdpRefusal(p.method, p.params) : cdpRefusal(p.method, p.params);
        if (refusal) {
          // Said apart, so Claude and the person learn it is the switch, not a rule.
          const needsFull = !isFull && fullCdpRefusal(p.method, p.params) === null;
          throw needsFull ? new CallError("devtools-off", `${DEVTOOLS_OFF} (without it, ${refusal})`) : new CallError("not-allowed", refusal);
        }
        const tab = await usableTab(tabId, sessionIdParam(p.sessionId));
        // Page.bringToFront is tabs.focus by another name.
        if (p.method === "Page.bringToFront") await toFront({ ...tab, id: tabId });
        // "ordinary": the mod judged the step ordinary, so Careful mode holds only what is risky by itself after it.
        const run = () => relay.send(tabId, p.method as string, (p.params as object | undefined) ?? {}, p.step === "ordinary");
        // Claude's cursor and frame never show in what Claude sees of the page.
        return p.method === "Page.captureScreenshot" ? overlay.hidden(tabId, run) : run();
      },
    ],
    [
      // Claude's cursor glides to the step's target (overlay.ts); answers once it is there, before the mod sends the input.
      "overlay.step",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        const step = stepParam(p);
        await usableTab(tabId, sessionIdParam(p.sessionId));
        await relay.watch(tabId);
        return overlay.cue(tabId, step);
      },
    ],
    [
      // The tab's held requests once the window after Claude's last step closed (guard.ts).
      "fetch.held",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        const waitMs = p.waitMs === undefined ? 2_500 : p.waitMs;
        if (!Number.isSafeInteger(waitMs) || (waitMs as number) < 0) throw new CallError("bad-request", "waitMs must be a whole number");
        return { held: await guard.held(tabId, waitMs as number) };
      },
    ],
    [
      // The person's answer, from the mod: each held request sent or failed.
      "fetch.decide",
      async (p) => {
        const ids = Array.isArray(p.holdIds) ? p.holdIds.filter((id): id is string => typeof id === "string") : [];
        if (!ids.length || typeof p.allow !== "boolean") throw new CallError("bad-request", "holdIds and allow are needed");
        return { outcomes: await guard.decide(ids, p.allow) };
      },
    ],
    [
      // A file on the computer into a page's file field, after the person's yes in the mod (docs/chrome-link.md).
      "files.attach",
      async (p) => {
        const tabId = tabIdParam(p.tabId);
        if (!Number.isSafeInteger(p.backendNodeId)) throw new CallError("bad-request", "backendNodeId must be a node id");
        if (typeof p.path !== "string" || p.path === "") throw new CallError("bad-request", "path must be text");
        const refusal = secretPathRefusal(p.path);
        if (refusal) throw new CallError("not-allowed", refusal);
        if (!(await chrome.extension.isAllowedFileSchemeAccess().catch(() => false))) throw new CallError("no-file-access", NO_FILE_ACCESS);
        await usableTab(tabId, sessionIdParam(p.sessionId));
        const described = (await relay.send(tabId, "DOM.describeNode", { backendNodeId: p.backendNodeId })) as { node?: { nodeName?: string; attributes?: string[] } };
        if (!isFileInput(described.node)) throw new CallError("not-allowed", "that element is not a file field (input type=file)");
        await relay.send(tabId, "DOM.setFileInputFiles", { files: [p.path], backendNodeId: p.backendNodeId });
        return {};
      },
    ],
    ["settings.get", async () => ({ fullDevtools: settings.fullDevtools, careful: careful.isOn })],
    [
      // Careful mode and the person's "Always allow" answers in this profile.
      "careful.get",
      async () => ({ on: careful.isOn, ...careful.remembered() }),
    ],
    [
      // Switched on the computer only: /afar chrome careful, the dashboard (the mod never takes it from a phone).
      "careful.set",
      async (p) => {
        if (typeof p.on !== "boolean") throw new CallError("bad-request", "on must be true or false");
        await setCareful(p.on);
        return { on: careful.isOn };
      },
    ],
    [
      // "Always allow <site>", or "Always allow <kind> on <host>"; never for payments or account security.
      "careful.remember",
      async (p) => {
        await careful.remember(p).catch((error: unknown) => {
          throw new CallError("bad-request", errorText(error));
        });
        onRemembered();
        return careful.remembered();
      },
    ],
    [
      "careful.forget",
      async (p) => {
        await careful.forget(p).catch((error: unknown) => {
          throw new CallError("bad-request", errorText(error));
        });
        onRemembered();
        return careful.remembered();
      },
    ],
    [
      "devtools.console",
      async (p) => {
        const level = p.level === undefined ? "debug" : p.level;
        if (typeof level !== "string" || !LEVELS.has(level)) throw new CallError("bad-request", "level is error, warning, info, log or debug");
        const limit = limitParam(p.limit);
        const { tabId, isFresh } = await watchedTab(p);
        return { ...monitor.console(tabId, level as Level, limit), isFresh };
      },
    ],
    [
      "devtools.network",
      async (p) => {
        if (p.url !== undefined && typeof p.url !== "string") throw new CallError("bad-request", "url must be text");
        if (p.status !== undefined && !isStatusFilter(p.status)) throw new CallError("bad-request", "status is like 404, 4xx, 5xx, failed or errors");
        const limit = limitParam(p.limit);
        const { tabId, isFresh } = await watchedTab(p);
        return { ...monitor.network(tabId, { url: p.url as string | undefined, status: p.status as string | undefined }, limit), isFresh };
      },
    ],
    [
      "devtools.request",
      async (p) => {
        if (typeof p.requestId !== "string" || p.requestId === "") throw new CallError("bad-request", "requestId must be text");
        const { tabId } = await watchedTab(p);
        const entry = monitor.request(tabId, p.requestId);
        if (!entry) throw new CallError("not-found", `no request ${p.requestId} in this tab's log`);
        const { loaderId: _loader, ...request } = entry;
        return { request, body: await responseBody(tabId, entry) };
      },
    ],
    [
      "cdp.detach",
      async (p) => {
        await relay.detach(tabIdParam(p.tabId));
        return {};
      },
    ],
    [
      "session.end",
      async (p) => {
        if (typeof p.sessionId !== "string") throw new CallError("bad-request", "sessionId must be a string");
        const keep = new Set(Array.isArray(p.keep) ? p.keep.filter(Number.isSafeInteger) : []);
        await endSession(p.sessionId, keep as Set<number>);
        return {};
      },
    ],
  ]);

  /**
   * End of a turn: detach everything of the session, close the tabs Claude
   * opened except those it keeps or the person used in the last 10 s (kept
   * like the others), give handed-over tabs back, as well as any tab the
   * person started using, and leave the person's tabs it used where they
   * are. The DevTools log of every tab let go is forgotten.
   */
  async function endSession(sessionId: string, keep: Set<number>): Promise<void> {
    const group = await groups.liveGroup(sessionId);
    const inGroup = group ? (await chrome.tabs.query({ groupId: group.id })).flatMap((tab) => tab.id ?? []) : [];
    const tracked = state
      .tabs()
      .filter(([, record]) => record.sessionId === sessionId || ((record.handedOver || record.borrowed) && !record.sessionId));
    const tabIds = new Set([...inGroup, ...tracked.map(([tabId]) => tabId)]);
    await Promise.all([...tabIds].map((tabId) => relay.detach(tabId)));
    for (const [tabId, record] of tracked) {
      if (record.borrowed) {
        state.forgetTab(tabId);
        monitor.forget(tabId);
      } else if (record.openedByClaude && !record.paused && !keep.has(tabId) && !tabUse.closeRefusal(tabId)) {
        await chrome.tabs.remove(tabId).catch(() => undefined);
        state.forgetTab(tabId);
        monitor.forget(tabId);
      } else if (record.handedOver || record.paused) {
        await releaseTab(tabId, record.previousGroupId);
        state.forgetTab(tabId);
        monitor.forget(tabId);
      }
    }
  }

  /** Back where the person had it: their own group if it still exists, else out of Claude's. */
  async function releaseTab(tabId: number, previousGroupId: number | undefined): Promise<void> {
    if (previousGroupId !== undefined && previousGroupId !== NO_GROUP) {
      const back = await chrome.tabs.group({ tabIds: tabId, groupId: previousGroupId }).then(
        () => true,
        () => false,
      );
      if (back) return;
    }
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab && groups.sessionOf(tab)) await chrome.tabs.ungroup(tabId).catch(() => undefined);
  }
}

function describeTab(tab: Tab, state: LinkState, groups: SessionGroups) {
  const record = tab.id === undefined ? undefined : state.tab(tab.id);
  return {
    tabId: tab.id,
    windowId: tab.windowId,
    // Only web pages carry a URL: chrome://, extension and file pages are left out.
    ...(isWebUrl(tab.url) ? { url: tab.url } : {}),
    title: tab.title,
    active: tab.active,
    // When the person last switched to it: Claude's side picks the profile they used most recently with no question.
    ...(typeof tab.lastAccessed === "number" ? { lastAccessed: tab.lastAccessed } : {}),
    inGroup: groups.sessionOf(tab) !== null,
    handedOver: record?.handedOver === true,
    openedByClaude: record?.openedByClaude === true,
  };
}

/** Resolves once the tab reports `complete` after loading the new URL, or after 20 s. */
function navigateAndWait(chrome: ChromeApi, tabId: number, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let loading = false;
    const done = (error?: CallError) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      if (error) reject(error);
      else resolve();
    };
    const onUpdated = (id: number, change: { status?: string }) => {
      if (id !== tabId) return;
      if (change.status === "loading") loading = true;
      else if (change.status === "complete" && loading) done();
    };
    const onRemoved = (id: number) => {
      if (id === tabId) done(new CallError("not-found", "the tab was closed"));
    };
    const timer = setTimeout(() => done(), NAVIGATE_TIMEOUT_MS);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    chrome.tabs.update(tabId, { url }).catch((error: unknown) => done(new CallError("failed", errorText(error))));
  });
}

function isFileInput(node: { nodeName?: string; attributes?: string[] } | undefined): boolean {
  const flat = node?.attributes ?? [];
  const type = flat.findIndex((name, i) => i % 2 === 0 && name.toLowerCase() === "type");
  return node?.nodeName?.toUpperCase() === "INPUT" && type >= 0 && flat[type + 1]?.toLowerCase() === "file";
}

function webUrl(url: unknown): string {
  if (!isWebUrl(url)) throw new CallError("not-allowed", "only http and https URLs");
  return url;
}

/** How many entries to give, 50 unless asked, at most what is kept. */
function limitParam(limit: unknown): number {
  if (limit === undefined) return 50;
  if (!Number.isSafeInteger(limit) || (limit as number) < 1) throw new CallError("bad-request", "limit must be a positive whole number");
  return Math.min(limit as number, ENTRIES_MAX);
}

function tabIdParam(tabId: unknown): number {
  if (!Number.isSafeInteger(tabId) || (tabId as number) < 0) throw new CallError("bad-request", "tabId must be a tab id");
  return tabId as number;
}

/** The session a call is for; optional, so an older mod's calls still work. */
function sessionIdParam(sessionId: unknown): string | undefined {
  if (sessionId === undefined) return undefined;
  if (typeof sessionId !== "string" || sessionId === "") throw new CallError("bad-request", "sessionId must be a string");
  return sessionId;
}

function stepParam(p: Params): StepCue {
  if (!KINDS.includes(p.kind as StepCue["kind"])) throw new CallError("bad-request", `kind is one of ${KINDS.join(", ")}`);
  const hasPoint = p.x !== undefined || p.y !== undefined;
  if (hasPoint && !(Number.isFinite(p.x) && Number.isFinite(p.y))) throw new CallError("bad-request", "x and y must be numbers");
  if (p.backendNodeId !== undefined && !Number.isSafeInteger(p.backendNodeId)) throw new CallError("bad-request", "backendNodeId must be a node id");
  if (p.name !== undefined && typeof p.name !== "string") throw new CallError("bad-request", "name must be text");
  return {
    kind: p.kind as StepCue["kind"],
    ...(hasPoint && { point: { x: p.x as number, y: p.y as number } }),
    ...(p.backendNodeId !== undefined && { backendNodeId: p.backendNodeId as number }),
    ...(p.name !== undefined && { name: (p.name as string).slice(0, 500) }),
  };
}

function sessionParam(session: unknown): { id: string; title: string } {
  const s = (session ?? {}) as Record<string, unknown>;
  if (typeof s.id !== "string" || s.id === "") throw new CallError("bad-request", "session.id must be a string");
  return { id: s.id, title: typeof s.title === "string" ? s.title : "" };
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
