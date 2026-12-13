// One tab group per Claude Code session ("Claude · <title>"), each in a colour
// of its own, so the person can see at a glance which tabs Claude may use.
import type { ChromeApi, Tab, TabGroup, TabGroupColor } from "../chrome-api";
import { NO_GROUP } from "../chrome-api";
import type { LinkState, SessionRecord } from "./state";

/** Grey is left out: it reads as "inactive" next to the person's own groups. */
export const SESSION_COLORS: readonly TabGroupColor[] = ["blue", "purple", "cyan", "green", "orange", "pink", "red", "yellow"];

/** Long enough for a real session title, short enough to keep the tab strip usable. */
const TITLE_MAX = 60;

export function groupTitle(title: string): string {
  const trimmed = title.trim();
  const short = trimmed.length > TITLE_MAX ? `${trimmed.slice(0, TITLE_MAX - 1)}…` : trimmed;
  return short ? `Claude · ${short}` : "Claude";
}

/** The first colour no live session uses; past eight sessions, a stable one per id. */
export function pickColor(used: ReadonlySet<TabGroupColor>, sessionId: string): TabGroupColor {
  const free = SESSION_COLORS.find((color) => !used.has(color));
  if (free) return free;
  let hash = 0;
  for (const char of sessionId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return SESSION_COLORS[hash % SESSION_COLORS.length] ?? "blue";
}

export class SessionGroups {
  constructor(
    private readonly chrome: ChromeApi,
    private readonly state: LinkState,
  ) {}

  /** Records the session (keeping its colour) and renames its group if the title changed. */
  async remember(id: string, title: string): Promise<SessionRecord> {
    const known = this.state.session(id);
    if (known) {
      if (known.title !== title) {
        this.state.setSession(id, { ...known, title });
        const group = await this.liveGroup(id);
        if (group) await this.chrome.tabGroups.update(group.id, { title: groupTitle(title) });
      }
      return this.state.session(id) ?? known;
    }
    const record: SessionRecord = { title, color: pickColor(await this.usedColors(), id), groupId: null };
    this.state.setSession(id, record);
    return record;
  }

  /** The session's group if Chrome still has it (Chrome drops a group once its last tab goes). */
  async liveGroup(sessionId: string): Promise<TabGroup | null> {
    const groupId = this.state.session(sessionId)?.groupId;
    if (groupId === null || groupId === undefined) return null;
    return this.chrome.tabGroups.get(groupId).catch(() => null);
  }

  /** Puts a tab into the session's group, creating the group in the tab's window if needed. */
  async addTab(sessionId: string, tab: Tab & { id: number }): Promise<void> {
    const record = this.state.session(sessionId);
    if (!record) return;
    const group = await this.liveGroup(sessionId);
    if (group) {
      await this.chrome.tabs.group({ tabIds: tab.id, groupId: group.id });
      return;
    }
    const groupId = await this.chrome.tabs.group({ tabIds: tab.id, createProperties: { windowId: tab.windowId } });
    await this.chrome.tabGroups.update(groupId, { title: groupTitle(record.title), color: record.color, collapsed: false });
    this.state.setSession(sessionId, { ...record, groupId });
  }

  /** The session whose group holds this tab, read from the live tab: the person can drag tabs out. */
  sessionOf(tab: Tab): string | null {
    if (tab.groupId === NO_GROUP) return null;
    const found = this.state.sessions().find(([, record]) => record.groupId === tab.groupId);
    return found ? found[0] : null;
  }

  /** Sessions whose group is open now. */
  async liveSessions(): Promise<{ id: string; record: SessionRecord; group: TabGroup }[]> {
    const live = [];
    for (const [id, record] of this.state.sessions()) {
      const group = await this.liveGroup(id);
      if (group) live.push({ id, record, group });
    }
    return live;
  }

  private async usedColors(): Promise<Set<TabGroupColor>> {
    return new Set((await this.liveSessions()).map((session) => session.record.color));
  }
}
