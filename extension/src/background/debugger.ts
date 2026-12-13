// chrome.debugger for the tabs Claude may use. Chrome shows its own debugging
// bar while attached, so the relay detaches after 30 s without a call: the bar
// then means "Claude is acting right now". The toolbar badge says the same.
import type { ChromeApi, Debuggee } from "../chrome-api";
import type { EventName } from "../messages";
import { type FetchGuard, startsWindow } from "./guard";
import type { LinkState } from "./state";
import { isStopPress, isUserInput, SYNTHETIC_GRACE_MS, WATCH_COMMANDS } from "./user-input";

export const IDLE_DETACH_MS = 30_000;
const PROTOCOL_VERSION = "1.3";
/**
 * Sent on attach: a tab in the background (Claude opens its tabs there) draws
 * no frames, and Chrome then holds each mouse event about 5 s before the page
 * gets it. Emulating focus lets the page take input at once (measured in
 * headless Chromium: 5,000 ms to under 10 ms for a click); detaching ends it.
 * A screenshot is taken with it off, then it goes back on: with it on, a
 * background tab's capture waits about 500 ms for a frame.
 */
export const FOCUS_COMMAND = ["Emulation.setFocusEmulationEnabled", { enabled: true }] as const;
const UNFOCUS_COMMAND = ["Emulation.setFocusEmulationEnabled", { enabled: false }] as const;
const BADGE_COLOR = "#0e7c6f";

export type Emit = (event: EventName, data: Record<string, unknown>) => void;

/** What else happens as a tab attaches: the DevTools log (monitor.ts). */
export interface AttachWatcher {
  /** Called once attached, before Runtime.enable replays the page's console. */
  attaching(tabId: number): void;
  /** Commands to send after the input listener is set up. */
  commands(): readonly (readonly [string, object])[];
}

export class DebuggerRelay {
  private readonly idle = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly attaching = new Map<number, Promise<void>>();
  /** Until when input in a tab counts as Claude's own (see SYNTHETIC_GRACE_MS). */
  private readonly synthetic = new Map<number, number>();

  constructor(
    private readonly chrome: ChromeApi,
    private readonly state: LinkState,
    private readonly emit: Emit,
    /** The person used the tab, or pressed Stop on Claude's frame in it (`isStop`). */
    private readonly onUserInput: (tabId: number, isStop: boolean) => void,
    private readonly watcher?: AttachWatcher,
    private readonly guard?: FetchGuard,
    /** Claude's cursor and frame (overlay.ts), taken out of the page before a detach. */
    private readonly overlay?: { remove(tabId: number): Promise<void> },
  ) {}

  /**
   * Attaches on first use, then relays one command and restarts the idle
   * clock. `isOrdinary`: the mod judged the step ordinary (typing, a plain
   * click), so in Careful mode only what is risky by itself is held after it.
   */
  async send(tabId: number, method: string, params: object, isOrdinary = false): Promise<unknown> {
    await this.attach(tabId);
    this.touch(tabId);
    const input = method.startsWith("Input.");
    // In Careful mode a step that can make the page send something holds its requests (guard.ts).
    const guarded = this.guard !== undefined && this.guard.isActive() && startsWindow(method, params);
    if (guarded) await this.guard!.beginStep(tabId, isOrdinary);
    if (input) this.markSynthetic(tabId);
    const isShot = method === "Page.captureScreenshot";
    if (isShot) await this.chrome.debugger.sendCommand({ tabId }, ...UNFOCUS_COMMAND).catch(() => undefined);
    try {
      return await this.chrome.debugger.sendCommand({ tabId }, method, params);
    } finally {
      if (isShot && this.state.isAttached(tabId)) await this.chrome.debugger.sendCommand({ tabId }, ...FOCUS_COMMAND).catch(() => undefined);
      if (guarded) this.guard!.endStep(tabId, method);
      if (input) this.markSynthetic(tabId);
      if (this.state.isAttached(tabId)) this.touch(tabId);
    }
  }

  /**
   * Attaches with no command of the host's, so the tab's console and network
   * are recorded, and restarts the idle clock; true when it attached just now.
   */
  async watch(tabId: number): Promise<boolean> {
    const wasAttached = this.state.isAttached(tabId);
    await this.attach(tabId);
    this.touch(tabId);
    return !wasAttached;
  }

  /** A CDP event from an attached tab; only the input listener's calls matter. */
  onEvent(source: Debuggee, method: string, params: unknown): void {
    const { tabId } = source;
    if (tabId === undefined || !this.state.isAttached(tabId) || !isUserInput(method, params)) return;
    // A press on the Stop pill is always the person's: the pill steps aside for Claude's own input.
    if (isStopPress(params)) return this.onUserInput(tabId, true);
    if (Date.now() < (this.synthetic.get(tabId) ?? 0)) return;
    this.onUserInput(tabId, false);
  }

  async detach(tabId: number): Promise<void> {
    await this.attaching.get(tabId)?.catch(() => undefined);
    this.clearIdle(tabId);
    if (!this.state.isAttached(tabId)) return;
    // Detaching would let a held request go: it is failed first.
    await this.guard?.release(tabId);
    await this.overlay?.remove(tabId);
    this.state.setAttached(tabId, false);
    this.updateBadge();
    await this.chrome.debugger.detach({ tabId }).catch(() => undefined);
  }

  async detachAll(): Promise<void> {
    const tabIds = new Set([...this.state.attached(), ...this.attaching.keys()]);
    await Promise.all([...tabIds].map((tabId) => this.detach(tabId)));
  }

  /**
   * Chrome detached on its own: the person cancelled the debugging bar, or the
   * tab closed. Our own detach calls do not reach here.
   */
  onDetached(source: Debuggee, reason: string): void {
    const { tabId } = source;
    if (tabId === undefined || !this.state.isAttached(tabId)) return;
    this.clearIdle(tabId);
    this.guard?.forget(tabId);
    this.state.setAttached(tabId, false);
    this.updateBadge();
    this.emit("detached", { tabId, reason });
  }

  /**
   * After the worker restarts, the idle timers are gone: detach whatever the
   * last run left attached so no debugging bar stays up with nobody acting.
   */
  async detachLeftovers(): Promise<void> {
    await this.detachAll();
    this.updateBadge();
  }

  private async attach(tabId: number): Promise<void> {
    if (this.state.isAttached(tabId)) return;
    const pending = this.attaching.get(tabId);
    if (pending) return pending;
    const attempt = this.chrome.debugger
      .attach({ tabId }, PROTOCOL_VERSION)
      .then(async () => {
        this.state.setAttached(tabId, true);
        this.updateBadge();
        this.watcher?.attaching(tabId);
        // Best effort: if the listener cannot be set up, Claude still works, unpaused.
        for (const [method, params] of [...WATCH_COMMANDS, FOCUS_COMMAND, ...(this.watcher?.commands() ?? [])]) {
          await this.chrome.debugger.sendCommand({ tabId }, method, params).catch(() => undefined);
        }
      })
      .finally(() => this.attaching.delete(tabId));
    this.attaching.set(tabId, attempt);
    return attempt;
  }

  private touch(tabId: number): void {
    this.clearIdle(tabId);
    this.idle.set(
      tabId,
      setTimeout(() => {
        this.idle.delete(tabId);
        if (!this.state.isAttached(tabId)) return;
        // A request waiting on the person keeps the tab attached until it is answered or times out.
        if (this.guard?.isHolding(tabId)) return this.touch(tabId);
        void this.detach(tabId).then(() => this.emit("detached", { tabId, reason: "idle" }));
      }, IDLE_DETACH_MS),
    );
  }

  private markSynthetic(tabId: number): void {
    this.synthetic.set(tabId, Date.now() + SYNTHETIC_GRACE_MS);
  }

  private clearIdle(tabId: number): void {
    const timer = this.idle.get(tabId);
    if (timer !== undefined) clearTimeout(timer);
    this.idle.delete(tabId);
  }

  private updateBadge(): void {
    const acting = this.state.attached().length > 0;
    // A blank badge shows as a small dot in the accent colour.
    void this.chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR }).catch(() => undefined);
    void this.chrome.action.setBadgeText({ text: acting ? " " : "" }).catch(() => undefined);
  }
}
