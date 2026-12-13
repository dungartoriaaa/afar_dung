import type { Connection, LinkTimes } from "./types";

/** No word from the computer this long, with the relay up: it is asleep, or Claude Code is closed. */
export const ASLEEP_MS = 90_000;

export type ReachState = "live" | "reconnecting" | "asleep" | "offline" | "unreachable" | "elsewhere" | "gone";

/**
 * Which of the ways the computer can be out of reach holds (ux.md, round 1
 * review): this phone offline, the relay down, or the relay up and the
 * computer silent past a ping's answer.
 */
export function reachState(connection: Connection, times: LinkTimes, now: number, isOnline: boolean): ReachState {
  if (connection === "offline") return isOnline ? "unreachable" : "offline";
  if (connection !== "live") return connection;
  const heard = Math.max(times.heardAt ?? 0, times.liveSince ?? 0);
  return heard && now - heard > ASLEEP_MS ? "asleep" : "live";
}

/**
 * Whether the link has just come live, told each reach in turn: a screen asks for its lists again then only. A reach
 * is read again whenever the last word heard moves, as every answer does, so asking on every live reach would ask
 * again on every answer, an endless round of lists for as long as the screen shows.
 */
export function cameLive(): (reach: ReachState) => boolean {
  let wasLive: boolean | undefined;
  return reach => {
    const isLive = reach === "live";
    const came = wasLive === false && isLive;
    wasLive = isLive;
    return came;
  };
}
