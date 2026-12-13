import type { Room } from "./room"
import type { Budget } from "./budget"

export interface Env {
  ROOMS: DurableObjectNamespace<Room>
  BUDGET: DurableObjectNamespace<Budget>
  /** The relay's day in requests; 0 turns it off (a relay of your own, load.ts). */
  DAILY_REQUEST_BUDGET: string
  /** Each room's share of the day in the same units; unset or 0 turns it off. */
  ROOM_DAILY_BUDGET?: string
  ALLOWED_APP_ORIGINS?: string
  /**
   * Set as a secret on a relay a team keeps to itself: creating a room then
   * needs it (index.ts). Unset or empty, anyone may create one, as before.
   */
  RELAY_ACCESS_KEY?: string
  /** Rooms one source address may make an hour; 0 is no limit (load.ts, `roomsPerHour`). */
  RELAY_ROOMS_PER_HOUR?: string
  TURN_MONTHLY_GB_STOP?: string
  TURN_ACCOUNT_ID?: string
  TURN_ANALYTICS_API_TOKEN?: string
  TURN_KEY_ID?: string
  TURN_KEY_API_TOKEN?: string
  /** The phone app's built files, on a relay of a person's own only (src/app.ts). */
  ASSETS?: Fetcher
}

export function meter(env: Env) {
  return env.BUDGET.getByName("global")
}

