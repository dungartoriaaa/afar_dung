import { t } from "../i18n";
import type { Account, Session } from "./types";

/** The account's name as the phone shows it: the default profile in the phone's language, others as the person named them. */
export function accountLabel(account: Account | undefined, fallback = ""): string {
  if (!account) return fallback;
  return account.isDefault ? t("accounts.default") : account.label;
}

/**
 * The account a new session starts under until the person picks one: the one the computer's dashboard set for new
 * sessions, else the computer's default profile, else the first.
 */
export function startingAccount(accounts: readonly Account[]): Account | undefined {
  return accounts.find(a => a.isPreferred) ?? accounts.find(a => a.isDefault) ?? accounts[0];
}

/** What Claude Code recorded of the account's sign-in, as one quiet line: its email and organization; undefined when neither. */
export function accountLine(account: Account): string | undefined {
  return [account.email, account.organization].filter(Boolean).join(" · ") || undefined;
}

/** The organization a conversation leaves when taken out of `account`, named in the warning; undefined when none. */
export function leavingOrganization(account: Account | undefined): string | undefined {
  if (!account?.isOrganization) return undefined;
  return account.organization ?? account.email ?? accountLabel(account);
}

/**
 * Whether Move is offered: only once the session ended. A running session still
 * writes its transcript, so the computer refuses to move it; Copy is always offered.
 */
export function canMove(session: Session | undefined): boolean {
  return session?.state === "ended";
}

/** Why a hand-off did not happen, in words, from the computer's refusal reason. */
export function handOffFailure(reason: string, to: string, computer: string): string {
  if (reason === "exists") return t("handoff.reasonExists", { to });
  if (reason === "running") return t("handoff.running", { computer });
  if (reason === "missing") return t("handoff.reasonMissing", { computer });
  if (reason === "no-answer") return t("handoff.reasonNoAnswer", { computer });
  return t("handoff.reasonOther");
}

/** What a finished hand-off says: running there, or there to resume later, saying so when the restart asked for did not happen. */
export function handOffDone(isRestarted: boolean, wasRestartAsked: boolean, to: string, computer: string): string {
  if (isRestarted) return t("handoff.done", { to });
  return t(wasRestartAsked ? "handoff.notRestarted" : "handoff.saved", { to, computer });
}
