/**
 * How full a day's allowance is: `busy` from 80%, `full` past it. The relay
 * reports one level for its whole day (`load`) and one for this computer's
 * share of it (`share`), so a computer can warn early and pause what costs most.
 */
export type Load = "ok" | "busy" | "full"

export const BUSY_AT = 0.8

export function level(used: number, limit: number): Load {
  return used > limit ? "full" : used >= limit * BUSY_AT ? "busy" : "ok"
}

/** A room's daily share; 0, empty or invalid turns it off (a relay of your own). */
export function roomLimit(configured: string | undefined) {
  const limit = Number(configured ?? "")
  return Number.isSafeInteger(limit) && limit > 0 ? limit : Infinity
}

/**
 * The relay's day: 0 turns it off (a relay of your own, where no provider
 * counts requests); anything else unreadable is `undefined`, which counts as
 * full, so a misconfigured hosted relay stops rather than overspends.
 */
export function dayLimit(configured: string | undefined) {
  if (configured?.trim() === "0") return Infinity
  const limit = Number(configured ?? "")
  return Number.isSafeInteger(limit) && limit > 0 ? limit : undefined
}

/** Whether anything here counts toward a day: else the meter is asked nothing it need not answer. */
export function isMetered(env: { DAILY_REQUEST_BUDGET?: string; ROOM_DAILY_BUDGET?: string }) {
  return dayLimit(env.DAILY_REQUEST_BUDGET) !== Infinity || roomLimit(env.ROOM_DAILY_BUDGET) !== Infinity
}

/**
 * Rooms one source address may make an hour: the configured count (0 is no
 * limit), else 12, or 600 with an access key, which is then the barrier and
 * leaves a team behind one office address room to start.
 */
export function roomsPerHour(configured: string | undefined, keyed: boolean) {
  const limit = Number(configured?.trim() || NaN)
  if (Number.isSafeInteger(limit) && limit >= 0) return limit
  return keyed ? 600 : 12
}
