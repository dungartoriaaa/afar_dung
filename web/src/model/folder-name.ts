import type { FoldersState, Project } from "./types";

// What the phone checks before asking for a new project folder; the computer checks again.

const MAX_LENGTH = 80;
const FORBIDDEN = /[/\:*?"<>|]/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

export type FolderNameProblem = "empty" | "dots" | "long" | "chars";

export function folderNameProblem(raw: string): FolderNameProblem | undefined {
  const name = raw.trim();
  if (!name) return "empty";
  if (name === "." || name === "..") return "dots";
  if (name.length > MAX_LENGTH) return "long";
  if (FORBIDDEN.test(name) || CONTROL.test(name)) return "chars";
  return undefined;
}

const REFUSALS = new Set(["not-offered", "exists", "not-folder", "bad-name", "no-claude", "no-terminal", "no-answer", "root", "home-folder", "missing", "gone",
  "bad-request", "no-account", "bad-setting", "signed-out", "onboarding", "claude-old", "not-started", "desktop-unavailable",
  "desktop-unlinked", "desktop-account", "desktop-resume", "needs-prompt", "no-desktop", "no-cli",
  "desktop-unknown", "desktop-late", "afar-off", "prompt-too-long"]);

/** The message key for why a session could not be opened; anything unknown reads as a plain failure. */
export function refusalKey(reason: string) {
  return (REFUSALS.has(reason) ? `newSession.refused.${reason}` : "newSession.refused.failed") as
    | "newSession.refused.not-offered" | "newSession.refused.exists" | "newSession.refused.not-folder" | "newSession.refused.bad-name"
    | "newSession.refused.no-claude" | "newSession.refused.no-terminal" | "newSession.refused.no-answer"
    | "newSession.refused.root" | "newSession.refused.home-folder" | "newSession.refused.missing" | "newSession.refused.gone"
    | "newSession.refused.bad-request" | "newSession.refused.no-account" | "newSession.refused.bad-setting" | "newSession.refused.failed"
    | "newSession.refused.signed-out" | "newSession.refused.onboarding" | "newSession.refused.claude-old" | "newSession.refused.not-started"
    | "newSession.refused.desktop-unavailable" | "newSession.refused.desktop-unlinked" | "newSession.refused.desktop-account"
    | "newSession.refused.desktop-resume" | "newSession.refused.needs-prompt" | "newSession.refused.no-desktop"
    | "newSession.refused.no-cli" | "newSession.refused.desktop-unknown" | "newSession.refused.desktop-late"
    | "newSession.refused.afar-off" | "newSession.refused.prompt-too-long";
}

/**
 * A title that is only a folder's absolute path ("/home/dev/code/shop", "C:\Work\shop"), as a session
 * started without a prompt can carry: two separators at least, so a slash command ("/review") is not one.
 */
export function isBarePath(title: string): boolean {
  const text = title.trim();
  return !/[\r\n]/.test(text) && /^(~|[A-Za-z]:)?[\\/]/.test(text) && (text.match(/[\\/]/g)?.length ?? 0) >= 2;
}

const lastPart = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? "";

/**
 * What a session is called: its title, or before Claude Code has given it one
 * (a session just opened from the phone) the last part of its folder. A title
 * that is only a path reads as that path's last folder.
 */
export function sessionName(session: { title: string; folder?: string }): string {
  if (isBarePath(session.title)) return lastPart(session.title);
  if (session.title.trim()) return session.title;
  return lastPart(session.folder ?? "");
}

/** The listed folder as a project row: what the trust question and the opening placeholder name. */
export function browsedProject(state: FoldersState): Project | undefined {
  if (state.status !== "ready" || state.path === undefined) return undefined;
  return {
    path: state.path, folder: state.folder, name: sessionName({ title: "", folder: state.folder }) || state.path,
    ...(state.isTrusted !== undefined && { isTrusted: state.isTrusted }),
  };
}

/** A folder inside `folder` as it shows before the computer answers, with the separator the folder already uses. */
export function insideFolder(folder: string, name: string): string {
  const separator = folder.includes("\\") && !folder.includes("/") ? "\\" : "/";
  return folder.endsWith(separator) ? folder + name : `${folder}${separator}${name}`;
}
