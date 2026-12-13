// Rename, delete, archive and restore a session from a device (packages/protocol `session.change`): what each ask may carry, how an
// answer reads on the device, and the pinned sessions listed first (pins are the device's own: pins.ts). Pure, so
// the lists and both clients share it.

export type SessionAction = "rename" | "delete" | "archive" | "unarchive";

/**
 * Why a change did not happen: the computer's reasons, and `timeout` when it never answered (an older Afar does not
 * know the ask). Any reason this device does not know reads as `failed`.
 */
export type ChangeReason =
  | "running" | "bad-request" | "missing" | "unsafe" | "no-desktop" | "desktop-unmatched" | "no-answer" | "desktop-refused" | "failed"
  | "end-first" | "no-archive" | "timeout";

/**
 * Where an ask stands: sent, `waiting` while the person at the computer has to confirm it there (Claude Desktop's
 * approval card), then done (`isArchived` when Claude Desktop archived it instead of deleting), refused, or
 * unknown when the computer could not verify a terminal exit or a Desktop restore.
 */
export type ChangeProgress =
  | { step: "asking" }
  | { step: "waiting" }
  | { step: "done"; isArchived?: boolean }
  | { step: "unknown" }
  | { step: "refused"; reason: ChangeReason };

/** The longest name the computer takes, as Claude Code keeps a session title. */
export const TITLE_MAX = 200;

const REASONS = new Set<string>(["running", "bad-request", "missing", "unsafe", "no-desktop", "desktop-unmatched", "no-answer", "desktop-refused",
  "failed", "end-first", "no-archive"]);

/** The computer's reason as this device knows it; anything new reads as a plain failure. */
export const changeReason = (reason: string | undefined): ChangeReason =>
  (reason !== undefined && REASONS.has(reason) ? reason as ChangeReason : "failed");

/** A new name as the computer takes it: one line, trimmed, not empty and at most TITLE_MAX characters; else none. */
export function cleanTitle(raw: string): string | undefined {
  const title = raw.replace(/\s*[\r\n]+\s*/g, " ").trim();
  return title && title.length <= TITLE_MAX ? title : undefined;
}

/** Whether the ask has its final answer. */
export const isSettled = (progress: ChangeProgress) => progress.step !== "asking" && progress.step !== "waiting";

/**
 * The pinned sessions first, newest pin first, and the rest as they were. Only pins this device has a row for show:
 * the others are past what the computer listed here.
 */
export function pinnedFirst<T extends { id: string }>(entries: readonly T[], pins: readonly string[]): { pinned: T[]; rest: T[] } {
  if (pins.length === 0) return { pinned: [], rest: [...entries] };
  const order = new Map(pins.map((id, at) => [id, at]));
  const pinned = entries.filter(e => order.has(e.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return { pinned, rest: entries.filter(e => !order.has(e.id)) };
}

/** A pin list with `id` put first (pinned) or taken out (unpinned). */
export function withPin(pins: readonly string[], id: string, isPinned: boolean): string[] {
  const rest = pins.filter(p => p !== id);
  return isPinned ? [id, ...rest] : rest;
}

/** A Claude Desktop session archived on the computer (protocol `archived.list`), by Desktop's own id. */
export interface ArchivedSession {
  id: string;
  title: string;
  /** The computer's path of its folder, when Desktop gave one. */
  path?: string;
  /** Its last activity, by the computer's clock (epoch ms). */
  activeAt?: number;
}

/**
 * The archived list as last asked: `loading` until the computer answers, `ready` with its sessions, `no-desktop` when no
 * session there runs in Claude Desktop to ask, `failed` when it could not read them or did not answer.
 */
export interface ArchivedState {
  status: "idle" | "loading" | "ready" | "no-desktop" | "failed";
  sessions: ArchivedSession[];
}

/** Why the computer could not list them, as this device knows it: anything else reads as `failed`. */
export const archivedStatus = (reason: string | undefined): ArchivedState["status"] =>
  (reason === undefined ? "ready" : reason === "no-desktop" ? "no-desktop" : "failed");

/**
 * Whether a row may offer Archive: a Claude Desktop session (live there, or closed and Desktop ran it). A terminal
 * session has no archive, so it is not offered there.
 */
export const canArchive = (entry: { surface?: string; isDesktop?: boolean }) =>
  entry.surface === "desktop" || (entry.surface === undefined && entry.isDesktop === true);
