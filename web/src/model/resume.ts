import type { OpenResult, Project, SessionState } from "./types";

// What the phone does with the computer's answer to a resume, and where a
// closed conversation can be resumed from the phone at all.

/** Opened; ask the trust question; ask whether to go on with one that may still run outside Afar; or say why not. */
export type ResumeOutcome = "opened" | "ask-trust" | "ask-running" | "refused";

/** Each question is asked once: with the person's answer already sent, the same refusal is final. */
export function resumeOutcome(result: OpenResult, asked: { trust?: boolean; anyway?: boolean }): ResumeOutcome {
  if ("sessionId" in result) return "opened";
  if (result.reason === "not-trusted" && !asked.trust) return "ask-trust";
  if (result.reason === "running" && !asked.anyway) return "ask-running";
  return "refused";
}

/** In the home folder (shown as "~"), where Claude Code does not open from the phone: continued on the computer only. */
export function isInHomeFolder(conversation: { folder: string; path?: string }, home?: Pick<Project, "path">): boolean {
  return conversation.folder === "~" || (home !== undefined && conversation.path !== undefined && conversation.path === home.path);
}

/**
 * Whether a closed conversation continues from the phone: anywhere but the home folder, and there too on a
 * computer that opens it with no window (`home.canOpen`), after the trust question each time.
 */
export function canContinueHere(conversation: { folder: string; path?: string }, home?: Pick<Project, "path" | "canOpen">): boolean {
  return !isInHomeFolder(conversation, home) || home?.canOpen === true;
}

/** A thread's state as its title's dot shows it: a live session's, or "active" while a Claude Code without Afar runs it. */
export type ThreadState = SessionState | "active";

/**
 * The dot for a thread: its live session's state; none while it starts; open (idle) in a session this phone has not
 * heard of yet; else active when a Claude Code without Afar may run it, or closed.
 */
export function threadState(t: { live?: SessionState; isStarting: boolean; isClosed: boolean; isActive: boolean }): ThreadState | undefined {
  if (t.live) return t.live;
  if (t.isStarting) return undefined;
  if (!t.isClosed) return "idle";
  return t.isActive ? "active" : "ended";
}
