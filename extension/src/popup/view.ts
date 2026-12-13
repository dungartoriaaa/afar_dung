// What the popup shows for a state, apart from the DOM so tests can check it:
// the line under this tab's title, its glyph and tone, the action, and which
// sessions to choose from.
import type { TabGroupColor } from "../chrome-api";
import type { PopupSession, PopupState } from "../messages";

export type Tone = "neutral" | "accent" | "warn";

export interface TabView {
  /** Message key of the line under the title; null shows the page's host there instead. */
  note: string | null;
  /** Sprite glyph of the tile (popup.html, `#i-<name>`). */
  icon: string;
  tone: Tone;
  /** The button's message key, or null when Claude already has the tab or cannot use it. */
  action: "handOver" | "handBack" | null;
  /** With several sessions and a tab to hand over, the person picks which session gets it. */
  choices: PopupSession[];
}

/** Chrome's tab group colours; popup.css holds each one's light and dark shade, as the tab strip draws them. */
const GROUP_COLORS: ReadonlySet<string> = new Set<TabGroupColor>(["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"]);

export function tabView({ tab, sessions }: PopupState): TabView | null {
  if (!tab) return null;
  const canHandOver = tab.web && (!tab.controlled || tab.paused);
  const action = canHandOver ? (tab.paused ? "handBack" : "handOver") : null;
  const choices = action === "handOver" && sessions.length > 1 ? sessions : [];
  if (!tab.web) return { note: "notWeb", icon: "prohibit", tone: "neutral", action, choices };
  if (tab.paused) return { note: "pausedNote", icon: "pause-circle", tone: "warn", action, choices };
  if (canHandOver) return { note: null, icon: "globe", tone: "neutral", action, choices };
  if (tab.handedOver) return { note: "handedOver", icon: "check-circle", tone: "accent", action, choices };
  if (tab.borrowed) return { note: "inUse", icon: "cursor-click", tone: "accent", action, choices };
  return { note: "inClaudeGroup", icon: "check-circle", tone: "accent", action, choices };
}

/** The page's host for a web URL, else "". */
export function host(url: string | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.host : "";
  } catch {
    return "";
  }
}

/** The session's own title: the row's colour already ties it to its "Claude · " group. */
export function sessionName(session: PopupSession): string {
  return session.title.trim() || "Claude";
}

/** The CSS colour of a tab group, grey for anything Chrome does not name. */
export function groupColor(color: string | undefined): string {
  return `var(--group-${color !== undefined && GROUP_COLORS.has(color) ? color : "grey"})`;
}
