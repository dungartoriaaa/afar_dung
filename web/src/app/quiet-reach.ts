import type { ReachState } from "../model/reach";

// A relay that went away a moment ago is most likely restarting (an update, a
// computer's relay coming back), and the link dials again by itself: the line says
// "Reconnecting…" then, and "Can't reach the relay" only once that lasts.

/** How long the relay may be out of reach before the line says so. */
export const RESTART_GRACE_MS = 60_000;

/** The state the connection line shows: `unreachable` reads as `reconnecting` for its first minute. */
export function quietReach(state: ReachState, lostAt: number | undefined, now: number): ReachState {
  return state === "unreachable" && lostAt !== undefined && now - lostAt < RESTART_GRACE_MS ? "reconnecting" : state;
}
