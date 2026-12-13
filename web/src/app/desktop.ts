import { createSignal } from "solid-js";

import { clampPanel, markSeen, PANEL_DEFAULT, panelTabOf, type PanelTab, type Seen } from "../model/desk";
import type { ChangedFile } from "../model/types";
import { isStandaloneNow } from "./platform";

// The desktop layout's state (screens/Desktop.tsx): whether the window is wide
// enough for it, the sidebar and side panel as the person left them, and when
// each session was last looked at, for the sidebar's unread marks.

/** From this width a paired computer shows as a desktop app: sidebar, transcript, side panel. */
export const DESKTOP_QUERY = "(min-width: 1024px)";

const media = typeof matchMedia === "function" ? matchMedia(DESKTOP_QUERY) : undefined;
const [isDesktop, setDesktop] = createSignal(media?.matches === true);
media?.addEventListener("change", () => setDesktop(media.matches));
export { isDesktop };

/** Cmd on a Mac, Ctrl elsewhere, for the shortcuts and the hints that name them. */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const modKey = isMac ? "⌘" : "Ctrl";

/** The refresh shortcut (model/desk.ts), as `aria-keyshortcuts` and as shown. */
export const refreshKeys = { aria: "Alt+R", shown: isMac ? "⌥+R" : "Alt+R" } as const;

/** Running as the installed app: its window has no browser shortcuts to keep, so Ctrl/Cmd+N is free. */
export const isInstalledApp = () => isStandaloneNow();
/** The keys that start a new session here, for hints, as `aria-keyshortcuts` and as shown. */
export function newSessionKeys(): { aria: string; shown: string } {
  const mod = isMac ? "Meta" : "Control";
  return isInstalledApp() ? { aria: `${mod}+N`, shown: `${modKey} N` } : { aria: `${mod}+Shift+O`, shown: `${modKey} ${isMac ? "⇧" : "Shift"} O` };
}

const SIDEBAR_KEY = "afar.desk.sidebar";
const PANEL_KEY = "afar.desk.panel";
const SEEN_KEY = "afar.desk.seen";
const PANEL_OPEN_KEY = "afar.desk.panelOpen";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private windows may refuse storage: the layout still works, unremembered.
  }
}

const [isSidebarOpen, setSidebar] = createSignal(read(SIDEBAR_KEY) !== "closed");
export { isSidebarOpen };
export function setSidebarOpen(isOpen: boolean): void {
  setSidebar(isOpen);
  write(SIDEBAR_KEY, isOpen ? "open" : "closed");
}

const [panelWidth, setWidth] = createSignal(clampPanel(Number(read(PANEL_KEY) ?? PANEL_DEFAULT)));
export { panelWidth };
/** Sets the panel's width; `keep` saves it, once a drag ends. */
export function setPanelWidth(width: number, keep = false): void {
  setWidth(clampPanel(width));
  if (keep) write(PANEL_KEY, String(panelWidth()));
}

// The tab each session's panel had open, for this visit; a session not opened yet shows the panel
// as the person last left one: open on Environment, or closed (kept across visits).
const [panels, setPanels] = createSignal<Record<string, PanelTab | undefined>>({});
const [isPanelKept, setPanelKept] = createSignal(read(PANEL_OPEN_KEY) === "open");
export const panelOf = (sessionId: string) => panelTabOf(panels(), sessionId, isPanelKept());
/** Whether the person opened or closed this session's panel this visit: if not, a session using it may open it. */
export const hasPanelChoice = (sessionId: string) => sessionId in panels();
/** `isChoice`: the person opened or closed it, so later sessions show the panel the same way. */
export function setPanelOf(sessionId: string, tab: PanelTab | undefined, isChoice = true): void {
  setPanels(all => ({ ...all, [sessionId]: tab }));
  if (!isChoice) return;
  setPanelKept(tab !== undefined);
  write(PANEL_OPEN_KEY, tab ? "open" : "closed");
}

// The file each session's Changes tab shows, for this visit.
const [diffs, setDiffs] = createSignal<Record<string, ChangedFile | undefined>>({});
export const diffOf = (sessionId: string) => diffs()[sessionId];
/** Opens a file's changes in the session's side panel, as Claude Desktop opens a diff beside the chat. */
export function openDiff(sessionId: string, file: ChangedFile): void {
  setDiffs(all => ({ ...all, [sessionId]: file }));
  setPanelOf(sessionId, "changes");
}

/** The look record of each computer, by room. */
function readSeen(): Record<string, Seen> {
  try {
    const value = JSON.parse(read(SEEN_KEY) ?? "{}") as unknown;
    return value && typeof value === "object" ? (value as Record<string, Seen>) : {};
  } catch {
    return {};
  }
}
const [seenRooms, setSeenRooms] = createSignal(readSeen());
const startedAt = Date.now();

/** When the person last looked at each session of the computer in `room`. */
export function seenIn(room: string | undefined): Seen {
  return (room && seenRooms()[room]) || { since: startedAt, at: {} };
}

/** The session was looked at, up to `at`. */
export function markSeenIn(room: string | undefined, sessionId: string, at: number): void {
  if (!room) return;
  const before = seenIn(room);
  const after = markSeen(before, sessionId, at);
  if (after === before && seenRooms()[room]) return;
  setSeenRooms(all => ({ ...all, [room]: after }));
  write(SEEN_KEY, JSON.stringify(seenRooms()));
}
