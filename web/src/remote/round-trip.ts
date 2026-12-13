// How long the computer takes to answer a ping (with the session list), for
// the status line's slow hint: the whole way, phone to relay to computer and
// back, as the person feels it on every tap. The relay's receipt for the ping
// times the link alone (phone to relay and back), so the hint can say which
// part is slow: the link, or the computer behind it (a busy session).

/** A round trip past this counts as slow. */
export const SLOW_MS = 3_000;
/** A ping still unanswered after this shows slow at once: the link or the computer is stuck, not busy for a moment. */
export const STUCK_MS = 8_000;
/**
 * The hint holds its state against one odd round trip: slow shows after this
 * many slow ones in a row (or one stuck ping), and goes after this many quick
 * ones in a row. One slow answer, such as a pull to refresh while the computer
 * started a build, is normal work, and the hint must not flap.
 */
export const IN_A_ROW = 2;

/** Which part of a slow round trip took the time; undefined while answers come in time. */
export type Slowness = "link" | "computer" | undefined;

type Clock = { now(): number; after(ms: number, fn: () => void): () => void };
const realClock: Clock = {
  now: () => Date.now(),
  after: (ms, fn) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
};

export class RoundTrips {
  private sentAt: number | undefined;
  /** The timed ping's sequence number, once sealed. */
  private seq: number | undefined;
  private storedAt: number | undefined;
  private cancel: (() => void) | undefined;
  /** What the hint shows now, and the round trips in a row that disagree with it. */
  private shown: Slowness;
  private against = 0;

  /**
   * `timed` hears each answered round trip: the whole of it and, when the
   * relay's receipt came, the link's share (quick-path.ts times the path in use by it).
   */
  constructor(private readonly setSlow: (slowness: Slowness) => void, private readonly clock: Clock = realClock,
    private readonly timed?: (wholeMs: number, linkMs: number | undefined) => void) {}

  /** A ping went; the first unanswered one is the one timed. */
  pinged(): void {
    if (this.sentAt !== undefined) return;
    this.sentAt = this.clock.now();
    this.cancel = this.clock.after(STUCK_MS, () => this.show(this.blame(this.clock.now())));
  }

  /** A ping's number, once sealed: the timed one's is the first after it went. */
  sealed(seq: number): void {
    if (this.sentAt !== undefined && this.seq === undefined) this.seq = seq;
  }

  /** The relay stored a message of this phone: for the timed ping, the link's share is known. */
  stored(seq: number): void {
    if (this.sentAt !== undefined && seq === this.seq && this.storedAt === undefined) this.storedAt = this.clock.now();
  }

  /** The computer answered (its session list arrived). */
  answered(): void {
    if (this.sentAt === undefined) return;
    const now = this.clock.now();
    const slowness = now - this.sentAt > SLOW_MS ? this.blame(now) : undefined;
    this.timed?.(now - this.sentAt, this.storedAt === undefined ? undefined : this.storedAt - this.sentAt);
    this.forget();
    // Agreeing with what shows (slow again, its part maybe changed; quick again): nothing to wait for.
    if ((slowness === undefined) === (this.shown === undefined)) {
      this.against = 0;
      return this.show(slowness ?? this.shown);
    }
    if (++this.against >= IN_A_ROW) this.show(slowness);
    else this.setSlow(this.shown);
  }

  /** The relay link went down: the next connection is timed afresh. */
  reset(): void {
    this.forget();
    this.show(undefined);
  }

  private show(slowness: Slowness) {
    this.shown = slowness;
    this.against = 0;
    this.setSlow(slowness);
  }

  /**
   * The larger share of the time so far: the link's, from the ping to the
   * relay's receipt (all of it while none came on a socket that owes one), or
   * the computer's, the rest. On the direct link there is no receipt, and the
   * whole way is the link's.
   */
  private blame(now: number): Slowness {
    const sentAt = this.sentAt ?? now;
    if (this.storedAt === undefined) return "link";
    const link = this.storedAt - sentAt;
    return link >= now - this.storedAt ? "link" : "computer";
  }

  private forget() {
    this.cancel?.();
    this.cancel = undefined;
    this.sentAt = undefined;
    this.seq = undefined;
    this.storedAt = undefined;
  }
}
