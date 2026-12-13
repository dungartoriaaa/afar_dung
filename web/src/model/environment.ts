import { t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { accountLabel, startingAccount } from "./accounts";
import { refusalKey } from "./folder-name";
import type { Account, EnvironmentId, StartEnvironment, StartIn, Surface } from "./types";

// Where a session runs on the computer (Claude Desktop, a terminal, VS Code) and on which Claude account, for its
// row and its sheet, and where a new one starts, for the new session's picker.

const SURFACE_LABELS: Partial<Record<Surface, MessageKey>> = {
  desktop: "environment.desktop", cli: "environment.terminal", vscode: "environment.vscode",
};

/** Where a session runs, in a word; none for one with no window, which its thread says in its own note. */
export function environmentLabel(surface: Surface): string | undefined {
  const key = SURFACE_LABELS[surface];
  return key && t(key);
}

/** A session, or a home row of one: where it runs, the profile it runs under, the email the computer names. */
type Runs = { surface: Surface; accountId?: string | undefined; email?: string | undefined };

/**
 * The computer's account a session runs on: the one with its email, else by its profile. Never for a Claude Desktop
 * session that names no email: Desktop signs in on its own, so the computer's default profile says nothing of it.
 */
function accountOf(session: Runs, accounts: readonly Account[]): Account | undefined {
  if (session.email) return accounts.find(a => a.email === session.email);
  return session.surface === "desktop" ? undefined : accounts.find(a => a.id === session.accountId);
}

/** The account a session runs on, in full: its email, else the account's email or name; none where unknown. */
export function sessionAccountText(session: Runs, accounts: readonly Account[]): string | undefined {
  if (session.email) return session.email;
  const account = accountOf(session, accounts);
  return account && (account.email ?? accountLabel(account));
}

/** The session sheet's line: "Terminal · me@example.com", or the part known; empty when neither is. */
export function sessionWhere(session: Runs, accounts: readonly Account[]): string {
  return [environmentLabel(session.surface), sessionAccountText(session, accounts)].filter(Boolean).join(" · ");
}

/**
 * A row's quiet badge: where it runs, with the account's short name only when the computer has more than one,
 * and the account in full as its tooltip. None for a session with no window.
 */
export function sessionBadge(session: Runs, accounts: readonly Account[]): { text: string; title: string } | undefined {
  const label = environmentLabel(session.surface);
  if (!label) return undefined;
  const account = accountOf(session, accounts);
  const short = account ? accountLabel(account) : session.email;
  return {
    text: accounts.length > 1 && short ? `${label} · ${short}` : label,
    title: sessionWhere(session, accounts),
  };
}

/** One place a new session can start: Claude Desktop, a terminal under one account, or VS Code (shown, never started here). */
export interface EnvironmentChoice {
  key: string;
  environment: EnvironmentId;
  /** The account a terminal session starts under; Desktop signs in on its own. */
  account?: Account;
  /** Why it cannot start now, the computer's word; absent while it can. */
  reason?: string;
}

/**
 * The picker's rows: Claude Desktop, a terminal per account, VS Code, as the computer offers them. VS Code sessions
 * start in VS Code itself, so its row only says so.
 */
export function environmentChoices(environments: readonly StartEnvironment[], accounts: readonly Account[]): EnvironmentChoice[] {
  const find = (id: EnvironmentId) => environments.find(e => e.id === id);
  const why = (e: StartEnvironment, fallback: string) => (e.canStart ? {} : { reason: e.reason ?? fallback });
  const choices: EnvironmentChoice[] = [];
  const desktop = find("desktop");
  if (desktop) choices.push({ key: "desktop", environment: "desktop", ...why(desktop, "no-desktop") });
  const terminal = find("terminal");
  if (terminal) {
    if (!accounts.length) choices.push({ key: "terminal", environment: "terminal", ...why(terminal, "no-cli") });
    for (const account of accounts) {
      choices.push({ key: `terminal:${account.id}`, environment: "terminal", account, ...why(terminal, "no-cli") });
    }
  }
  if (find("vscode")) choices.push({ key: "vscode", environment: "vscode", reason: "vscode" });
  return choices;
}

/**
 * The row picked until the person picks another: the place the computer marks as last used where it can start,
 * else Claude Desktop, else a terminal under the default account. With none able to start, the marked one or the
 * first, so the refusal says why.
 */
export function defaultEnvironment(choices: readonly EnvironmentChoice[], environments: readonly StartEnvironment[],
  accounts: readonly Account[]): EnvironmentChoice | undefined {
  const main = startingAccount(accounts);
  const of = (id: EnvironmentId | undefined) =>
    choices.find(c => c.environment === id && c.environment !== "vscode" && (id !== "terminal" || c.account?.id === main?.id));
  const marked = of(environments.find(e => e.isDefault)?.id);
  const startable = (c: EnvironmentChoice | undefined) => (c && !c.reason ? c : undefined);
  return startable(marked) ?? startable(of("desktop")) ?? startable(of("terminal")) ?? marked ?? choices.find(c => c.environment !== "vscode");
}

/**
 * What the picker names a row: "Claude Desktop", "Terminal · Work" (by the account's name where there are several,
 * by its email where it is the only one), "VS Code".
 */
export function environmentChoiceLabel(choice: EnvironmentChoice, accounts: readonly Account[]): string {
  if (choice.environment === "desktop") return t("environment.claudeDesktop");
  if (choice.environment === "vscode") return t("environment.vscode");
  const terminal = t("environment.terminal");
  const account = choice.account;
  if (!account) return terminal;
  return `${terminal} · ${accounts.length > 1 ? accountLabel(account) : account.email ?? accountLabel(account)}`;
}

const REASONS: Record<string, MessageKey> = { "no-desktop": "newThread.noDesktop", "no-cli": "newThread.noCli", vscode: "newThread.vscodeHere" };

/** Why a row cannot start now, in words; a reason the phone does not know reads as the computer's refusal would. */
export function environmentReason(reason: string, computer: string): string {
  const key = REASONS[reason];
  return key ? t(key, { computer }) : t(refusalKey(reason), { computer });
}

/** Where the picked row starts a session, as the ask names it; VS Code never starts from here. */
export function startIn(choice: EnvironmentChoice | undefined): StartIn | undefined {
  return choice && choice.environment !== "vscode" ? choice.environment : undefined;
}
