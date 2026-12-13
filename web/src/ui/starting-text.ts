import { t } from "../i18n";
import { OPEN_WAIT_MS } from "../remote/new-session";

/** How long a new session may take to show up before the thread says so. */
export const OPENING_LATE_MS = 60_000;
/** Past this, the start line says why the start takes a while: Claude Code itself is starting up. */
export const SLOW_START_MS = 8_000;

/**
 * The start line's words `waited` ms after the tap: "Starting a session on
 * <computer>…" (or "Starting Claude Code…" with no computer named), past
 * SLOW_START_MS that Claude Code is starting, past a minute that it may be
 * asking something on the computer. `waitingFor` names the computer while it
 * has not answered the ask: past a short wait, an idle computer reads asks
 * once a minute. `wakingOn` names the computer a session not running is being
 * woken on: "Opening on <computer>…" until OPENING_LATE_MS, then that it has
 * not opened yet.
 */
export function startingText(waited: number, computer?: string, waitingFor?: string, wakingOn?: string): string {
  if (wakingOn !== undefined) return t(waited >= OPENING_LATE_MS ? "thread.wakingLate" : "thread.waking", { computer: wakingOn });
  if (waitingFor !== undefined && waited >= OPEN_WAIT_MS) return t("thread.waitingAnswer", { computer: waitingFor });
  if (waited >= OPENING_LATE_MS) return t("thread.openingLate");
  if (waited >= SLOW_START_MS) return t("newThread.claudeStarting");
  return computer ? t("newThread.startingOn", { computer }) : t("thread.starting");
}
