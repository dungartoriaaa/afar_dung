// Which relay path is quickest (docs/dev/relay-paths.md, Quickest path). The
// phone times what it already sends: on the path in use the relay's receipt
// for the timed ping (the link's share of the round trip, round-trip.ts), on
// each other path the minute's read of what waits there (relay-paths.ts,
// sweep). No probe of its own goes anywhere. When another path answers
// clearly quicker for a while, the phone moves there the way it moves when a
// relay stops answering; a path it left for being slow waits out a pause that
// doubles each time, so two paths never take turns.

/** Answers kept per path; the median of the newest of them is its time. */
export const SAMPLES = 3;
/** A path is judged on this many answers at least: one quick read does not move the link. */
export const SUSTAINED = 2;
/** Answers older than this say nothing of the path now. */
export const FRESH_MS = 5 * 60_000;
/** Another path is quicker only when it takes at most this share of the time the one in use takes... */
export const RATIO = 0.5;
/** ...and at least this much less: two quick paths are never told apart. */
export const MARGIN_MS = 300;
/** A path earlier in the phone's order is taken back once it answers within this of the one in use. */
export const EVEN_MS = 100;
/** After landing on a path (for speed, a failover, a move), how long the phone stays before it compares again. */
export const SETTLE_MS = 2 * 60_000;
/** A path the phone left for being slow is not taken back for this long, doubled each time it is left again. */
export const PAUSE_MS = 10 * 60_000;
export const PAUSE_MAX_MS = 60 * 60_000;

/** Why the phone moves: to a clearly quicker path, or back to an earlier one as quick again. */
export type Pick = { relay: string; because: "quicker" | "back" };

type Answer = { ms: number; at: number };
type PathRecord = { answers: Answer[]; failedAt?: number; pausedUntil?: number; pauses: number };

export class QuickPath {
  private readonly paths = new Map<string, PathRecord>();
  private settledAt = -Infinity;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** A path answered in `ms`, phone to relay and back. */
  answered(relay: string, ms: number): void {
    const record = this.record(relay);
    record.answers = [...record.answers, { ms, at: this.now() }].slice(-SAMPLES);
    record.failedAt = undefined;
  }

  /** A path did not answer: it is never the quick one until it answers again, and its old times go. */
  failed(relay: string): void {
    const record = this.record(relay);
    record.answers = [];
    record.failedAt = this.now();
  }

  /** The phone left `from` for a quicker path: `from` waits out its pause, doubled each time, before it is taken again. */
  leftSlow(from: string): void {
    const left = this.record(from);
    left.pausedUntil = this.now() + Math.min(PAUSE_MAX_MS, PAUSE_MS * 2 ** left.pauses);
    left.pauses += 1;
    left.answers = [];
  }

  /** The phone is on `relay` now, by any way (for speed, a failover, a move): it settles there before comparing. */
  landed(relay: string): void {
    this.record(relay).answers = [];
    this.settledAt = this.now();
  }

  /** The path's time now: the median of its fresh answers, undefined with fewer than SUSTAINED of them. */
  timeOf(relay: string): number | undefined {
    const record = this.paths.get(relay);
    if (!record) return undefined;
    const fresh = record.answers.filter(answer => this.now() - answer.at <= FRESH_MS).map(answer => answer.ms);
    if (fresh.length < SUSTAINED) return undefined;
    const sorted = [...fresh].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1]! + sorted[middle]!) / 2;
  }

  /**
   * Where to move from `current`, `ordered` being every path in the phone's
   * order, or undefined to stay: a path clearly quicker for a while
   * ("quicker"), or one earlier in the order that answers as quick again
   * ("back"). Neither paused nor failing. `slowMs`, the whole round trip while
   * the hint shows slow, stands for the path in use when longer than its own
   * time, and the settle pause after a move does not hold the phone there.
   */
  pick(current: string, ordered: string[], slowMs?: number): Pick | undefined {
    const settled = this.now() - this.settledAt >= SETTLE_MS;
    if (slowMs === undefined && !settled) return undefined;
    const own = this.timeOf(current);
    const here = slowMs === undefined ? own : Math.max(own ?? 0, slowMs);
    if (here === undefined) return undefined;
    const at = ordered.indexOf(current);
    let best: (Pick & { ms: number }) | undefined;
    for (const [index, relay] of ordered.entries()) {
      if (relay === current || !this.isOpen(relay)) continue;
      const ms = this.timeOf(relay);
      if (ms === undefined) continue;
      const quicker = ms <= here * RATIO && here - ms >= MARGIN_MS;
      const back = settled && index < at && own !== undefined && ms <= own + EVEN_MS;
      const because = quicker ? "quicker" : back ? "back" : undefined;
      if (!because) continue;
      if (!best || (because === "quicker" && (best.because === "back" || ms < best.ms))) best = { relay, because, ms };
    }
    return best && { relay: best.relay, because: best.because };
  }

  private isOpen(relay: string): boolean {
    const record = this.paths.get(relay);
    if (!record) return false;
    if (record.failedAt !== undefined) return false;
    return record.pausedUntil === undefined || this.now() >= record.pausedUntil;
  }

  private record(relay: string): PathRecord {
    let record = this.paths.get(relay);
    if (!record) {
      record = { answers: [], pauses: 0 };
      this.paths.set(relay, record);
    }
    return record;
  }
}
