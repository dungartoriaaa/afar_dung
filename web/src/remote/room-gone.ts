// Whether this phone's pairing still exists on a relay, told apart from the
// relay being out of reach. A relay keeps every room it knows across a restart
// (it loads them all before it listens), so only a relay that lost its data,
// or never had the room, answers a member's read with 404 not-found. A
// relay down, restarting or behind a proxy that fails answers otherwise, and
// says nothing either way. One answer is never enough: the pairing counts as
// gone only after GONE_ANSWERS of them in a row, the first and last at least
// GONE_SPAN_MS apart, and any sign of the room since clears it.

import type { Session } from "../model/types";

/** What a relay said of this phone's room. */
export type RoomAnswer = "absent" | "here" | "refused" | "unknown";

export type RoomPlace = { relay: string; room: string; deviceId: string; deviceToken: string };

/** Answers in a row that say the room is gone before the pairing counts as gone. */
export const GONE_ANSWERS = 3;
/** And how far apart the first and the last of them must be. */
export const GONE_SPAN_MS = 10_000;
/** How long one probe may take; past it, it says nothing. */
const PROBE_MS = 5_000;

/**
 * Reads the room once, as a member, taking nothing (wait=0). Only the relay's
 * own JSON refusal counts: another server's 404 page, a network error or a
 * timeout is `unknown`.
 */
export async function probeRoom(place: RoomPlace, fetcher: typeof fetch = fetch): Promise<RoomAnswer> {
  try {
    const response = await fetcher(`${place.relay}/v1/rooms/${place.room}/poll?wait=0`, {
      headers: { "x-afar-id": place.deviceId, authorization: `Bearer ${place.deviceToken}` },
      signal: AbortSignal.timeout(PROBE_MS),
    });
    if (response.ok) return "here";
    if (response.status === 401 || response.status === 403) return "refused";
    if (response.status !== 404) return "unknown";
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return body?.error === "not-found" ? "absent" : "unknown";
  } catch {
    return "unknown";
  }
}

/** Counts the relay's answers; `isGone` holds from the GONE_ANSWERS-th in a row until the room shows again. */
export class GoneWatch {
  private count = 0;
  private firstAt = 0;
  private gone = false;

  get isGone(): boolean {
    return this.gone;
  }

  /** One answer; true when it changed `isGone`. An `unknown` one counts neither way. */
  answer(answer: RoomAnswer, now: number): boolean {
    if (answer === "unknown") return false;
    if (answer !== "absent") return this.clear();
    if (this.count === 0) this.firstAt = now;
    this.count += 1;
    if (this.gone || this.count < GONE_ANSWERS || now - this.firstAt < GONE_SPAN_MS) return false;
    this.gone = true;
    return true;
  }

  /** The room answered (the socket came up, or a read went through): nothing counts any more. True when it was gone. */
  clear(): boolean {
    const was = this.gone;
    this.count = 0;
    this.firstAt = 0;
    this.gone = false;
    return was;
  }
}

/**
 * A session as the old copy of a computer that no longer knows this device
 * shows it: nothing runs or waits there for this device any more, so it reads
 * as stopped where it was.
 */
export function asOldCopy(session: Session): Session {
  return session.state === "working" || session.state === "waiting" ? { ...session, state: "idle" } : session;
}
