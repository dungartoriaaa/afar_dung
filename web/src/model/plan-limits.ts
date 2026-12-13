import type { UsageLimit } from "./types";

/** Claude's order for the plan windows, as its usage page lists them: the 5-hour, the week, then a gateway's spend limit. */
const ORDER = ["five_hour", "seven_day", "spend_limit"];

const rank = (kind: string) => {
  const at = ORDER.indexOf(kind);
  return at < 0 ? ORDER.length : at;
};

/**
 * The windows still running, in Claude's order, any other kind after them as
 * the computer sent it. A window whose reset time has passed is over, whatever
 * the last reading said, so it is left out.
 */
export function liveLimits(limits: readonly UsageLimit[], now = Date.now()): UsageLimit[] {
  return limits
    .filter(limit => limit.resetsAt === undefined || limit.resetsAt > now)
    .map(limit => ({ ...limit }))
    .sort((a, b) => rank(a.kind) - rank(b.kind));
}
