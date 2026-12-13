import { resetDay, t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import type { UsageLimit } from "../model/types";

const LABELS: Partial<Record<string, MessageKey>> = {
  five_hour: "usage.fiveHour",
  seven_day: "usage.week",
  spend_limit: "usage.spend",
};

/** A window's name as Claude's usage page gives it; a kind Afar does not know yet, in plain words ("Seven day opus"). */
export function limitLabel(kind: string): string {
  const key = LABELS[kind];
  if (key) return t(key);
  const words = kind.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "46%", or on a full window that its limit is reached. */
export function limitFigure(limit: UsageLimit): string {
  return limit.percentUsed >= 100 ? t("usage.reached") : `${limit.percentUsed}%`;
}

/** "Resets Wednesday 12:00", "Resets today 14:30", or nothing when the computer gave no reset time. */
export function limitReset(limit: UsageLimit, now = Date.now()): string {
  return limit.resetsAt ? t("usage.resets", { when: resetDay(limit.resetsAt, now) }) : "";
}

/** Status of a turn that stopped at a plan limit, in the thread. */
export function stoppedLimitText(kind: string, resetsAt: number, now: number): string {
  const limit = t(kind === "seven_day" ? "limit.weekly" : kind === "five_hour" ? "limit.fiveHour" : "limit.other");
  return now >= resetsAt ? t("limit.reset", { limit }) : t("limit.stopped", { limit, when: resetDay(resetsAt, now, "weekday") });
}
