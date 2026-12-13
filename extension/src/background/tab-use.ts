// Which tabs the person used in the last few seconds, so Claude never closes
// one or brings another tab in front of it while they may still be at it
// (docs/chrome-link.md). With no content scripts the extension sees the
// person switch tabs and windows (tabs.onActivated, windows.onFocusChanged)
// and their input in a tab Claude has attached (user-input.ts). A tab counts
// as used when they switch to it, switch away from it to another tab or
// Chrome window, or type or click in it. A switch Claude asks for is claimed
// just before, so it never counts as theirs. Kept in memory: closing reads it
// without asking Chrome, and ordinary steps never read it.
import type { ChromeApi } from "../chrome-api";

/** A tab the person used this recently is not closed, moved to the front or covered. */
export const IN_USE_MS = 10_000;
/** A switch to a tab or window Claude asked for this recently is Claude's own. */
export const CLAIM_MS = 1_000;
/** chrome.windows.WINDOW_ID_NONE: Chrome lost the focus to another app. */
const NO_WINDOW = -1;

export class TabUse {
  private readonly usedAt = new Map<number, number>();
  private readonly claimedTabs = new Map<number, number>();
  private readonly claimedWindows = new Map<number, number>();
  private readonly activeByWindow = new Map<number, number>();
  /** Unknown until Chrome reports it. */
  private focusedWindow: number | undefined;

  constructor(private readonly chrome: ChromeApi) {}

  /** Listeners added at once, as MV3 needs for events that wake the worker; then what is in front now, so the first switch marks the tab left. */
  start(): void {
    this.chrome.tabs.onActivated.addListener(({ tabId, windowId }) => this.onActivated(tabId, windowId));
    this.chrome.windows.onFocusChanged.addListener((windowId) => this.onFocusChanged(windowId));
    void this.seed();
  }

  /** The person typed or clicked in the tab, or pressed Stop on Claude's frame in it. */
  used(tabId: number): void {
    this.usedAt.set(tabId, Date.now());
  }

  /** Claude is about to bring this tab and window to the front: the switch is not the person's. */
  claim(tabId: number, windowId: number): void {
    const until = Date.now() + CLAIM_MS;
    this.claimedTabs.set(tabId, until);
    this.claimedWindows.set(windowId, until);
  }

  /** Claude opened this tab in front; Chrome may have told of the switch before the tab's id was known. */
  claimOpened(tabId: number, windowId: number): void {
    this.claim(tabId, windowId);
    this.usedAt.delete(tabId);
  }

  forget(tabId: number): void {
    this.usedAt.delete(tabId);
    this.claimedTabs.delete(tabId);
    for (const [windowId, active] of this.activeByWindow) if (active === tabId) this.activeByWindow.delete(windowId);
  }

  /** Why Claude may not close the tab now, or null. From memory, with no call to Chrome. */
  closeRefusal(tabId: number): string | null {
    return this.isUsed(tabId) ? "the person used this tab in the last 10 seconds, so Claude leaves it open" : null;
  }

  /**
   * Why Claude may not bring the tab and its window to the front now, or null:
   * the person used it, or it would cover a tab they used, the one in front of
   * its window or of the window they are in, where their keys would then go.
   */
  async focusRefusal(tabId: number, windowId: number): Promise<string | null> {
    if (this.isUsed(tabId)) return "the person used this tab in the last 10 seconds, so Claude does not bring it to the front";
    const covered = [...(await this.frontTabs(windowId))].find((id) => id !== tabId && this.isUsed(id));
    if (covered === undefined) return null;
    return `the person used tab ${covered} in the last 10 seconds: bringing this tab to the front would cover it, and their keystrokes would land in Claude's tab`;
  }

  /** The tab in front of `windowId` and, while Chrome has the focus, the one in front of the focused window: asked live, and as last seen. */
  private async frontTabs(windowId: number): Promise<Set<number>> {
    const [inWindow, last] = await Promise.all([
      this.chrome.tabs.query({ active: true, windowId }).catch(() => []),
      this.chrome.windows.getLastFocused({ populate: true }).catch(() => null),
    ]);
    const front = last?.focused ? last.tabs?.find((tab) => tab.active)?.id : undefined;
    const seen = [this.activeByWindow.get(windowId), this.focusedWindow === undefined ? undefined : this.activeByWindow.get(this.focusedWindow)];
    return new Set([...inWindow.map((tab) => tab.id), front, ...seen].filter((id): id is number => id !== undefined));
  }

  /** Once per worker start; what Chrome reported meanwhile is newer and stays. */
  private async seed(): Promise<void> {
    const [active, last] = await Promise.all([
      this.chrome.tabs.query({ active: true }).catch(() => []),
      this.chrome.windows.getLastFocused().catch(() => null),
    ]);
    for (const tab of active) if (tab.id !== undefined && !this.activeByWindow.has(tab.windowId)) this.activeByWindow.set(tab.windowId, tab.id);
    if (this.focusedWindow === undefined && last) this.focusedWindow = last.focused && last.id !== undefined ? last.id : NO_WINDOW;
  }

  /** The person switched to `tabId`, leaving the tab that was in front of its window, unless Claude asked for it. */
  private onActivated(tabId: number, windowId: number): void {
    const left = this.activeByWindow.get(windowId);
    this.activeByWindow.set(windowId, tabId);
    if (isClaimed(this.claimedTabs, tabId)) return;
    this.mark(tabId);
    if (left !== tabId) this.mark(left);
  }

  /**
   * The person moved to another Chrome window: its front tab and the one they
   * left count as used. Chrome losing the focus to another app marks nothing,
   * as the person then often asks Claude for something from there.
   */
  private onFocusChanged(windowId: number): void {
    const left = this.focusedWindow;
    this.focusedWindow = windowId;
    if (windowId === NO_WINDOW || isClaimed(this.claimedWindows, windowId)) return;
    this.mark(this.activeByWindow.get(windowId));
    if (left !== undefined && left !== NO_WINDOW && left !== windowId) this.mark(this.activeByWindow.get(left));
  }

  private mark(tabId: number | undefined): void {
    if (tabId !== undefined) this.used(tabId);
  }

  private isUsed(tabId: number): boolean {
    return Date.now() - (this.usedAt.get(tabId) ?? -Infinity) < IN_USE_MS;
  }
}

function isClaimed(claims: Map<number, number>, id: number): boolean {
  return (claims.get(id) ?? 0) > Date.now();
}
