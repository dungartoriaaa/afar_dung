import type { HomeEntry } from "./home";

// The desktop layout's small rules (app/desktop.ts, screens/Desktop.tsx), kept
// apart from the DOM so they can be tested: the side panel's width, the
// keyboard shortcuts and which sessions changed unseen.

/** The side panel's width range, in CSS pixels, and where it starts. */
export const PANEL_MIN = 340;
export const PANEL_MAX = 520;
export const PANEL_DEFAULT = 400;

/** What the side panel shows. */
export type PanelTab = "files" | "agents" | "info" | "changes";

/**
 * The tab a session's panel shows: the one picked for it this visit (undefined
 * when closed there), else Environment when the person keeps the panel open,
 * as Claude Desktop remembers its own.
 */
export function panelTabOf(picked: Record<string, PanelTab | undefined>, sessionId: string, isKeptOpen: boolean): PanelTab | undefined {
  return sessionId in picked ? picked[sessionId] : isKeptOpen ? "info" : undefined;
}

/** A width the panel can take: inside the range, the default for anything unreadable. */
export function clampPanel(width: number): number {
  return Number.isFinite(width) ? Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, width))) : PANEL_DEFAULT;
}

export type DeskShortcut = "search" | "new" | "sidebar" | "panel" | "refresh";

type Keys = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & { code?: string };

/**
 * The shortcut a key press asks for: Cmd on a Mac, Ctrl elsewhere, with K, B or the full stop.
 * A new session is Shift+O, as browsers keep N for a new window; N too in the installed app (`isApp`).
 * Refresh is Alt+R (Option+R), as browsers keep Ctrl/Cmd+R and its Shift for reloading the page.
 */
export function deskShortcut(e: Keys, isMac: boolean, isApp = false): DeskShortcut | undefined {
  // Option+R types "®" on a Mac: the key's place says R.
  const isR = e.code === "KeyR" || e.key.toLowerCase() === "r";
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && isR) return "refresh";
  const hasMod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!hasMod || e.altKey) return undefined;
  const key = e.key.toLowerCase();
  if (e.shiftKey) return key === "o" ? "new" : undefined;
  switch (key) {
    case "k": return "search";
    case "n": return isApp ? "new" : undefined;
    case "b": return "sidebar";
    case ".": return "panel";
    default: return undefined;
  }
}

/** When the person last looked at each session, and since when this record runs. */
export interface Seen {
  since: number;
  at: Record<string, number>;
}

/** Sessions remembered at most; the longest unseen ones go first. */
export const SEEN_MOST = 300;

/**
 * A session at rest that changed since the person last looked at it here or on
 * another device (`seenAt`, the computer's), or, never opened, since the record
 * began. Working and waiting rows show their own mark.
 */
export function isUnread(entry: HomeEntry, seen: Seen): boolean {
  if (entry.state === "working" || entry.state === "waiting") return false;
  return entry.usedAt > Math.max(seen.at[entry.id] ?? seen.since, entry.seenAt ?? 0);
}

/** The record with `id` seen at `at`, kept to the newest SEEN_MOST. */
export function markSeen(seen: Seen, id: string, at: number): Seen {
  if ((seen.at[id] ?? 0) >= at) return seen;
  const rows = Object.entries({ ...seen.at, [id]: at }).sort((a, b) => b[1] - a[1]).slice(0, SEEN_MOST);
  return { since: seen.since, at: Object.fromEntries(rows) };
}

/**
 * The choice a digit picks in the decision shown, 1 for the first, when the
 * key goes to no field and carries no modifier.
 */
export function choiceKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">, isTyping: boolean, count: number, covered = false): number | undefined {
  if (covered || isTyping || e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key)) return undefined;
  const index = Number(e.key) - 1;
  return index < count ? index : undefined;
}
