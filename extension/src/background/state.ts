// What the service worker must remember across its own restarts: MV3 workers
// sleep, so sessions, tracked tabs and attached tabs live in
// chrome.storage.session (memory only, cleared when the browser quits).
import type { StorageArea, TabGroupColor } from "../chrome-api";

export interface SessionRecord {
  title: string;
  color: TabGroupColor;
  groupId: number | null;
}

export interface TabRecord {
  sessionId?: string;
  openedByClaude?: boolean;
  handedOver?: boolean;
  /**
   * The person's own tab that a session used without it being handed over:
   * marked here, never moved or closed, so the popup and Stop cover it, and
   * forgotten at the session's end.
   */
  borrowed?: boolean;
  /** The person typed or clicked in it: Claude waits until they hand it back. */
  paused?: boolean;
  /** The person's own group the tab was in before it was handed over. */
  previousGroupId?: number;
}

interface Snapshot {
  sessions: Record<string, SessionRecord>;
  tabs: Record<string, TabRecord>;
  attached: number[];
}

const KEY = "link";
// Session ids come from the host; the prefix keeps one such as "__proto__" an
// ordinary key.
const sessionKey = (id: string) => `s:${id}`;

export class LinkState {
  private data: Snapshot = { sessions: {}, tabs: {}, attached: [] };
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly area: StorageArea) {}

  async load(): Promise<void> {
    const stored = (await this.area.get(KEY))[KEY] as Snapshot | undefined;
    if (stored) this.data = stored;
  }

  session(id: string): SessionRecord | undefined {
    return this.data.sessions[sessionKey(id)];
  }

  sessions(): [string, SessionRecord][] {
    return Object.entries(this.data.sessions).map(([key, record]) => [key.slice(2), record]);
  }

  setSession(id: string, record: SessionRecord): void {
    this.data.sessions[sessionKey(id)] = record;
    this.save();
  }

  tab(tabId: number): TabRecord | undefined {
    return this.data.tabs[String(tabId)];
  }

  tabs(): [number, TabRecord][] {
    return Object.entries(this.data.tabs).map(([id, record]) => [Number(id), record]);
  }

  setTab(tabId: number, record: TabRecord): void {
    this.data.tabs[String(tabId)] = record;
    this.save();
  }

  forgetTab(tabId: number): void {
    delete this.data.tabs[String(tabId)];
    this.save();
  }

  attached(): number[] {
    return [...this.data.attached];
  }

  isAttached(tabId: number): boolean {
    return this.data.attached.includes(tabId);
  }

  setAttached(tabId: number, attached: boolean): void {
    const rest = this.data.attached.filter((id) => id !== tabId);
    this.data.attached = attached ? [...rest, tabId] : rest;
    this.save();
  }

  /** Writes run in order, so a slow write never lands after a newer one. */
  flush(): Promise<void> {
    return this.writes;
  }

  private save(): void {
    const copy = structuredClone(this.data);
    this.writes = this.writes.then(() => this.area.set({ [KEY]: copy })).catch(() => undefined);
  }
}
