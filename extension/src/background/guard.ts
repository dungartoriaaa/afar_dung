// Held requests in Careful mode (docs/chrome-link.md, "Careful mode"). With
// it on, a step of Claude's that touches the page (a press, a key, typing,
// page script) opens a window on its tab. After an ordinary step (typing, a
// plain click, a key, scrolling: the mod says so) the window holds only what
// is risky by itself: a form the page submits (a page load that is not a
// GET), an upload and a download, so beacons and autosaves flow. After any
// other step (a risky click, page script, a file attached, a raw CDP step)
// it holds every request that could change something: any method but GET,
// HEAD and OPTIONS, and downloads. The mod asks the person and answers with
// fetch.decide; nothing held goes on without that answer. No answer in
// HOLD_MS, a detach, or the person taking the tab fails the request instead.
//
// Fetch on the tab sees only what its own process loads. Frames in another
// process (a cross-site iframe) and the page's service workers are reached
// through Target.setAutoAttach (flatten, Chrome 125): each child gets Fetch
// before it runs on. A worker of the page's site that cannot be reached (a
// shared worker) refuses the step instead.
import type { ChromeApi, Debuggee } from "../chrome-api";
import { isFixedExpression } from "../expressions";

/** The window closes once the page has been quiet this long after the step: no request starting, none in flight. */
export const QUIET_MS = 3_000;
/** However busy the page, the window closes this long after the step ended. */
export const WINDOW_CAP_MS = 10_000;
/** After page script, the tab stays held this long, or until Claude's next step: a timer can send later. */
export const SCRIPT_HOLD_MS = 30_000;
/** A held request with no answer by then is failed. */
export const HOLD_MS = 120_000;
/** The most fetch.held waits for a window to close. */
export const HELD_WAIT_MAX_MS = 12_000;
/** How often a closing window is looked at again. */
const CLOSE_POLL_MS = 250;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/**
 * CSP reports and CORS preflights carry nothing of the page's own. Beacons
 * (`sendBeacon`, `<a ping>`) are held like any POST: they can carry what the
 * page holds, and they outlive the page.
 */
const UNHELD_TYPES = new Set(["CSPViolationReport", "Preflight"]);
/** Every request at both stages: the response stage tells when it is no longer in flight, and a page load's that it is a download. */
const PATTERNS = [
  { urlPattern: "*", requestStage: "Request" },
  { urlPattern: "*", requestStage: "Response" },
];
/** Methods that only read the page: they open no window, so reading costs nothing. */
const READS =
  /^(?:Accessibility\.|DOM\.(?:get|describe|query|request|push|perform|discard|scrollIntoView|focus|enable|disable)|Page\.(?:get|capture|enable|bringToFront|stopLoading)|Network\.(?:enable|disable|getResponseBody|getCookies)|Emulation\.|Log\.|Performance\.|Profiler\.|HeapProfiler\.|Memory\.|Overlay\.|LayerTree\.|CSS\.(?:get|enable|disable|takeCoverageDelta|startRuleUsageTracking|stopRuleUsageTracking)|DOMStorage\.get|IndexedDB\.request|Runtime\.(?:enable|getProperties|releaseObject|releaseObjectGroup|getHeapUsage)|Debugger\.(?:enable|disable|getScriptSource))/;
/** Page script: what it starts may send long after the step. */
const SCRIPT = /^(?:Runtime|Debugger)\./;
/** Children start paused, so their Fetch is on before they send anything. */
const AUTO_ATTACH = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true };
/** A dedicated worker's requests pass its frame's Fetch; it has no Fetch of its own. */
const FRAME_FETCH_TYPES = new Set(["worker"]);

export type HoldKind = "request" | "form" | "upload" | "download";
export type Outcome = "sent" | "blocked" | "timed-out" | "let-go" | "gone";

/** A held request as the mod sees it. */
export interface HoldView {
  holdId: string;
  method: string;
  url: string;
  kind: HoldKind;
  resourceType?: string;
}

interface Hold extends HoldView {
  tabId: number;
  /** The child target that paused it; none for the tab's own. */
  sessionId?: string;
  requestId: string;
  timer: ReturnType<typeof setTimeout>;
}

interface StepWindow {
  running: number;
  /** A step that was not ordinary joined the window: every request that could change something is held. */
  isStrict: boolean;
  /** Until when the page counts as busy: the step's end or its last request, plus QUIET_MS. */
  quietUntil: number;
  /** The latest the window may close, page busy or not. */
  capAt: number;
  /** After page script: held until then, or until the next step. */
  scriptUntil: number;
  /** Requests seen at the request stage and not yet at the response stage, by session and id. */
  inFlight: Set<string>;
}

/** A frame or worker of the tab, auto-attached while Fetch is on. */
interface Child {
  tabId: number;
  type: string;
  url: string;
}

/** Whether a CDP step of Claude's touches the page, so it may make the page send something: typing and the pointer do, only reading does not. */
export function startsWindow(method: string, params: unknown): boolean {
  const p = (params ?? {}) as Record<string, unknown>;
  if (method === "Runtime.evaluate" && isFixedExpression(p.expression)) return false;
  return !READS.test(method);
}

export class FetchGuard {
  private readonly windows = new Map<number, StepWindow>();
  private readonly enabled = new Set<number>();
  private readonly holds = new Map<string, Hold>();
  /** Why a hold went without the mod's answer, for a late fetch.decide. The last 100. */
  private readonly settled = new Map<string, Outcome>();
  private readonly closers = new Map<number, ReturnType<typeof setTimeout>>();
  /** By session id. */
  private readonly children = new Map<string, Child>();
  /** Child set-ups still running, per tab: a step waits for them. */
  private readonly setups = new Map<number, Set<Promise<void>>>();
  /** Why a tab's requests cannot all be held: its steps are refused. */
  private readonly uncovered = new Map<number, string>();
  /** Tabs whose children are auto-attached: from their first window until the tab is detached. */
  private readonly following = new Set<number>();
  private next = 1;

  /** `isActive`: Careful mode is on in this profile; off, no step opens a window and nothing is held. */
  constructor(
    private readonly chrome: ChromeApi,
    readonly isActive: () => boolean = () => true,
  ) {}

  /**
   * Before a step that can send: Fetch on for the tab and its children (or
   * the step is refused), window open while it runs. `isOrdinary`: the mod
   * judged the step ordinary, so only what is risky by itself is held.
   */
  async beginStep(tabId: number, isOrdinary = false): Promise<void> {
    if (!this.enabled.has(tabId)) {
      try {
        await this.chrome.debugger.sendCommand({ tabId }, "Fetch.enable", { patterns: PATTERNS });
      } catch {
        throw new Error("Afar could not hold this page's requests, so the step did not run");
      }
      this.enabled.add(tabId);
      if (this.following.has(tabId)) {
        await Promise.all(this.childrenOf(tabId).map(([sessionId, child]) => this.childFetch({ tabId, sessionId }, child.type)));
      } else {
        // Followed before asking: Chrome reports the existing children before it answers.
        this.following.add(tabId);
        if (await this.send({ tabId }, "Target.setAutoAttach", AUTO_ATTACH)) return this.openStep(tabId, isOrdinary);
        this.forgetChildren(tabId);
        this.closeLater(tabId, 0);
        throw new Error("Afar could not hold the requests of this page's frames and workers, so the step did not run");
      }
    }
    await this.openStep(tabId, isOrdinary);
  }

  /** Once every child is set up: refused when some of the page cannot be held, else the window opens. */
  private async openStep(tabId: number, isOrdinary: boolean): Promise<void> {
    await this.childrenReady(tabId);
    const why = this.uncovered.get(tabId) ?? (await this.unreachedWorker(tabId));
    if (why) {
      this.closeLater(tabId, 0);
      throw new Error(`${why}, so the step did not run`);
    }
    const window = this.windows.get(tabId) ?? { running: 0, isStrict: false, quietUntil: 0, capAt: 0, scriptUntil: 0, inFlight: new Set<string>() };
    window.running += 1;
    if (!isOrdinary) window.isStrict = true;
    // Claude's next step ends the hold after page script; this step's own window takes over.
    window.scriptUntil = 0;
    this.windows.set(tabId, window);
  }

  /** The step ended: its window stays open until the page is quiet (at most WINDOW_CAP_MS), and after page script longer. */
  endStep(tabId: number, method = ""): void {
    const window = this.windows.get(tabId);
    if (!window) return;
    const now = Date.now();
    window.running = Math.max(0, window.running - 1);
    window.quietUntil = now + QUIET_MS;
    window.capAt = now + WINDOW_CAP_MS;
    if (SCRIPT.test(method)) window.scriptUntil = now + SCRIPT_HOLD_MS;
    this.closeLater(tabId, CLOSE_POLL_MS);
  }

  /** The window right after a step: it runs, or the page has not been quiet since, and the cap has not passed. */
  isSettling(tabId: number): boolean {
    const window = this.windows.get(tabId);
    if (!window) return false;
    const now = Date.now();
    return window.running > 0 || (now < window.capAt && (window.inFlight.size > 0 || now < window.quietUntil));
  }

  isOpen(tabId: number): boolean {
    return this.isSettling(tabId) || Date.now() < (this.windows.get(tabId)?.scriptUntil ?? 0);
  }

  /** Anything held or a window open on any tab: reloading the extension now would let requests go unasked (reload.ts). */
  isBusy(): boolean {
    return this.holds.size > 0 || [...this.windows.keys()].some((tabId) => this.isOpen(tabId));
  }

  isHolding(tabId: number): boolean {
    return [...this.holds.values()].some((hold) => hold.tabId === tabId);
  }

  /** A CDP event of an attached tab or one of its children: paused requests, children coming and going. */
  onEvent(source: Debuggee, method: string, params: unknown): void {
    const { tabId, sessionId } = source;
    if (tabId === undefined) return;
    if (method === "Target.attachedToTarget") return this.attachChild(tabId, params);
    if (method === "Target.detachedFromTarget") return this.detachChild((params as { sessionId?: unknown }).sessionId);
    // Only this extension turns Fetch on (the host never may), so every pause is ours: none is left waiting.
    if (method !== "Fetch.requestPaused") return;
    const p = params as { requestId?: unknown; request?: { url?: unknown; method?: unknown; headers?: Record<string, unknown> }; resourceType?: unknown; responseStatusCode?: unknown; responseErrorReason?: unknown; responseHeaders?: { name: string; value: string }[] };
    if (typeof p.requestId !== "string") return;
    const isOpen = this.enabled.has(tabId) && this.isOpen(tabId);
    const kind = isOpen ? kindOf(p, this.windows.get(tabId)?.isStrict === true) : null;
    if (isOpen) this.noteActivity(tabId, `${sessionId ?? ""} ${p.requestId}`, isResponse(p) || kind !== null);
    if (!kind) {
      void this.send({ tabId, sessionId }, "Fetch.continueRequest", { requestId: p.requestId });
      return;
    }
    const holdId = `h${this.next++}`;
    const hold: Hold = {
      holdId,
      tabId,
      ...(sessionId !== undefined && { sessionId }),
      requestId: p.requestId,
      method: String(p.request?.method ?? "GET"),
      url: String(p.request?.url ?? ""),
      kind,
      ...(typeof p.resourceType === "string" && { resourceType: p.resourceType }),
      timer: setTimeout(() => void this.finish(holdId, false, "timed-out"), HOLD_MS),
    };
    this.holds.set(holdId, hold);
  }

  /** The tab's held requests with no answer yet, once the window right after the step has closed (waiting at most `waitMs`). */
  async held(tabId: number, waitMs: number): Promise<HoldView[]> {
    const deadline = Date.now() + Math.min(Math.max(0, waitMs), HELD_WAIT_MAX_MS);
    while (this.isSettling(tabId) && Date.now() < deadline) await sleep(Math.min(50, Math.max(1, deadline - Date.now())));
    return [...this.holds.values()].filter((hold) => hold.tabId === tabId).map(view);
  }

  /** The mod's answer: each request sent or failed; one already gone says why. */
  async decide(holdIds: string[], allow: boolean): Promise<Record<string, Outcome>> {
    const outcomes: Record<string, Outcome> = {};
    for (const holdId of holdIds) {
      outcomes[holdId] = this.holds.has(holdId) ? await this.finish(holdId, allow, allow ? "sent" : "blocked") : (this.settled.get(holdId) ?? "gone");
    }
    return outcomes;
  }

  /** Before the extension detaches a tab: every request it holds is failed, as detaching would let it go. */
  async release(tabId: number): Promise<void> {
    const mine = [...this.holds.values()].filter((hold) => hold.tabId === tabId);
    await Promise.all(mine.map((hold) => this.finish(hold.holdId, false, "let-go")));
    this.forget(tabId);
  }

  /** A request seen in the window: the page is busy, and stays so while it is in flight (`isDone` when it ended or is held). */
  private noteActivity(tabId: number, key: string, isDone: boolean): void {
    const window = this.windows.get(tabId);
    if (!window) return;
    window.quietUntil = Math.max(window.quietUntil, Date.now() + QUIET_MS);
    if (isDone) window.inFlight.delete(key);
    else window.inFlight.add(key);
  }

  /** Chrome detached the tab itself: nothing is left to answer. */
  forget(tabId: number): void {
    for (const hold of [...this.holds.values()].filter((h) => h.tabId === tabId)) this.drop(hold);
    this.windows.delete(tabId);
    this.enabled.delete(tabId);
    this.forgetChildren(tabId);
    const closer = this.closers.get(tabId);
    if (closer !== undefined) clearTimeout(closer);
    this.closers.delete(tabId);
  }

  /** A new child of a followed tab: Fetch on for it too while a window is open, its own children followed, then it runs on. */
  private attachChild(tabId: number, params: unknown): void {
    const p = params as { sessionId?: unknown; targetInfo?: { type?: unknown; url?: unknown } };
    if (typeof p.sessionId !== "string") return;
    const child: Debuggee = { tabId, sessionId: p.sessionId };
    if (!this.following.has(tabId)) {
      void this.send(child, "Runtime.runIfWaitingForDebugger", {});
      return;
    }
    const type = String(p.targetInfo?.type ?? "");
    this.children.set(p.sessionId, { tabId, type, url: String(p.targetInfo?.url ?? "") });
    const setup = (async () => {
      if (this.enabled.has(tabId)) await this.childFetch(child, type);
      await this.send(child, "Target.setAutoAttach", AUTO_ATTACH);
      await this.send(child, "Runtime.runIfWaitingForDebugger", {});
    })();
    const pending = this.setups.get(tabId) ?? new Set();
    pending.add(setup);
    this.setups.set(tabId, pending);
    void setup.finally(() => pending.delete(setup));
  }

  /** Fetch on for a child; one that cannot have it makes the tab's steps refused. */
  private async childFetch(child: Debuggee, type: string): Promise<void> {
    if (FRAME_FETCH_TYPES.has(type) || (await this.send(child, "Fetch.enable", { patterns: PATTERNS }))) return;
    this.uncovered.set(child.tabId!, `Afar could not hold the requests of ${childName(type)} on this page`);
  }

  private childrenOf(tabId: number): [string, Child][] {
    return [...this.children].filter(([, child]) => child.tabId === tabId);
  }

  private detachChild(sessionId: unknown): void {
    if (typeof sessionId !== "string") return;
    this.children.delete(sessionId);
    for (const hold of [...this.holds.values()].filter((h) => h.sessionId === sessionId)) this.drop(hold);
  }

  /**
   * Children attached as Fetch went on are set up before the step runs. Chrome
   * sends their events before it answers setAutoAttach; the listener reaches
   * the guard a few microtasks later.
   */
  private async childrenReady(tabId: number): Promise<void> {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    for (let pending = this.setups.get(tabId); pending?.size; pending = this.setups.get(tabId)) await Promise.all([...pending]);
  }

  /**
   * A worker of the page's sites that auto-attach did not reach (a shared
   * worker, a service worker of another scope): the page can make it send,
   * and Afar cannot hold what it sends.
   */
  private async unreachedWorker(tabId: number): Promise<string | null> {
    const targets = await this.chrome.debugger.getTargets().catch(() => null);
    if (!targets) return "Afar could not check this page's workers";
    const mine = [...this.children.values()].filter((child) => child.tabId === tabId);
    const sites = new Set([targets.find((t) => t.tabId === tabId)?.url, ...mine.map((child) => child.url)].map(siteOf).filter((site) => site !== null));
    const reached = new Set(mine.map((child) => child.url));
    const worker = targets.find((t) => t.type === "worker" && !reached.has(t.url) && sites.has(siteOf(t.url) ?? ""));
    return worker ? `This page runs a worker (${shortUrl(worker.url)}) whose requests Afar cannot hold` : null;
  }

  private forgetChildren(tabId: number): void {
    for (const [sessionId] of this.childrenOf(tabId)) this.children.delete(sessionId);
    this.setups.delete(tabId);
    this.uncovered.delete(tabId);
    this.following.delete(tabId);
  }

  private drop(hold: Hold): void {
    clearTimeout(hold.timer);
    this.holds.delete(hold.holdId);
    this.remember(hold.holdId, "gone");
  }

  private async finish(holdId: string, allow: boolean, outcome: Outcome): Promise<Outcome> {
    const hold = this.holds.get(holdId);
    if (!hold) return this.settled.get(holdId) ?? "gone";
    clearTimeout(hold.timer);
    this.holds.delete(holdId);
    if (outcome !== "sent" && outcome !== "blocked") this.remember(holdId, outcome);
    const target = { tabId: hold.tabId, ...(hold.sessionId !== undefined && { sessionId: hold.sessionId }) };
    const sent = allow
      ? await this.send(target, "Fetch.continueRequest", { requestId: hold.requestId })
      : await this.send(target, "Fetch.failRequest", { requestId: hold.requestId, errorReason: "BlockedByClient" });
    this.closeLater(hold.tabId, 0);
    return sent ? outcome : "gone";
  }

  /** Fetch off once the window has closed and nothing is held, so the tab's requests stop passing through here. */
  private closeLater(tabId: number, ms: number): void {
    const old = this.closers.get(tabId);
    if (old !== undefined) clearTimeout(old);
    this.closers.set(
      tabId,
      setTimeout(() => {
        this.closers.delete(tabId);
        if (!this.enabled.has(tabId) || this.isHolding(tabId)) return;
        if (this.isOpen(tabId)) return this.closeLater(tabId, CLOSE_POLL_MS);
        this.enabled.delete(tabId);
        this.windows.delete(tabId);
        void this.turnOff(tabId);
      }, ms),
    );
  }

  /**
   * Fetch off for the children and the tab. The children stay attached and
   * followed (Chrome does not report them again), so the next window turns
   * their Fetch back on.
   */
  private async turnOff(tabId: number): Promise<void> {
    this.uncovered.delete(tabId);
    const fetching = this.childrenOf(tabId).filter(([, child]) => !FRAME_FETCH_TYPES.has(child.type));
    await Promise.all(fetching.map(([sessionId]) => this.send({ tabId, sessionId }, "Fetch.disable", {})));
    await this.send({ tabId }, "Fetch.disable", {});
  }

  private remember(holdId: string, outcome: Outcome): void {
    this.settled.set(holdId, outcome);
    if (this.settled.size > 100) this.settled.delete(this.settled.keys().next().value as string);
  }

  private send(target: Debuggee, method: string, params: object): Promise<boolean> {
    return this.chrome.debugger.sendCommand(target, method, params).then(
      () => true,
      () => false,
    );
  }
}

/** What a paused request is when held, or null when it goes on; after an ordinary step only a form, an upload or a download. */
function kindOf(p: {
  request?: { method?: unknown; headers?: Record<string, unknown> };
  resourceType?: unknown;
  responseStatusCode?: unknown;
  responseErrorReason?: unknown;
  responseHeaders?: { name: string; value: string }[];
}, isStrict: boolean): HoldKind | null {
  if (isResponse(p)) {
    // Only a page load is a download; a script may fetch a file marked as one.
    if (p.resourceType !== "Document") return null;
    const disposition = (p.responseHeaders ?? []).find((h) => h.name.toLowerCase() === "content-disposition")?.value ?? "";
    return /^\s*attachment/i.test(disposition) ? "download" : null;
  }
  const method = String(p.request?.method ?? "GET").toUpperCase();
  if (SAFE_METHODS.has(method) || UNHELD_TYPES.has(String(p.resourceType))) return null;
  const type = Object.entries(p.request?.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1];
  if (typeof type === "string" && /multipart\/form-data/i.test(type)) return "upload";
  // A page load that is not a GET is a form the page submits.
  if (p.resourceType === "Document") return "form";
  return isStrict ? "request" : null;
}

/** Paused at the response stage (or failed before a response). */
function isResponse(p: { responseStatusCode?: unknown; responseErrorReason?: unknown }): boolean {
  return p.responseStatusCode !== undefined || p.responseErrorReason !== undefined;
}

function view(hold: Hold): HoldView {
  return { holdId: hold.holdId, method: hold.method, url: hold.url, kind: hold.kind, ...(hold.resourceType && { resourceType: hold.resourceType }) };
}

function childName(type: string): string {
  if (type === "iframe") return "a frame";
  if (type === "service_worker") return "a service worker";
  return "a worker";
}

/** The site a URL belongs to, roughly: its last two host labels (an IP or a one-label host whole); null for non-web URLs. */
function siteOf(url: string | undefined): string | null {
  try {
    const { protocol, hostname } = new URL(url ?? "");
    if (protocol !== "http:" && protocol !== "https:") return null;
    if (/^[\d.]+$/.test(hostname) || hostname.startsWith("[")) return hostname;
    return hostname.split(".").slice(-2).join(".");
  } catch {
    return null;
  }
}

function shortUrl(url: string): string {
  try {
    const { host, pathname } = new URL(url);
    return host + pathname;
  } catch {
    return "an address Afar cannot read";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
