import { requireValid } from './errors.js';

// Several writers share one sender ID: every Claude Code session on a computer
// sends as `computer`, and a phone may have two tabs open. Each writer leases a
// block of sequence numbers and counts up inside it, so a receiver keeps one
// high-water mark per block instead of one per sender, and messages from two
// writers may arrive in any order.

/** Sequence numbers per leased block. */
export const BLOCK_SIZE = 2 ** 20;
/** A writer leases a fresh block after this long, so its block stays recent. */
export const LEASE_MS = 60_000;
/** Blocks a receiver remembers; older ones are refused outright. */
export const REPLAY_WINDOW = 256;

const MAX_BLOCK = Math.floor(Number.MAX_SAFE_INTEGER / BLOCK_SIZE) - 1;

export const blockOf = (seq: number) => Math.floor(seq / BLOCK_SIZE);

/** What a receiver persists per sender under one pair key. */
export interface ReplayState {
  floor: number;
  marks: [block: number, seq: number][];
}

/**
 * The receiving half. Call `accept` after `open` authenticated the envelope
 * (without `lastSeq`), persist `state()` after handling, then acknowledge.
 */
export class ReplayGuard {
  private floor: number;
  private readonly marks: Map<number, number>;

  constructor(state?: ReplayState, private readonly window = REPLAY_WINDOW) {
    this.floor = state?.floor ?? 0;
    this.marks = new Map(state?.marks ?? []);
  }

  /** True once for each fresh number; false for a replay or a block that fell out of the window. */
  accept(seq: number): boolean {
    requireValid(Number.isSafeInteger(seq) && seq >= 0);
    const block = blockOf(seq);
    if (block < this.floor) return false;
    const mark = this.marks.get(block);
    if (mark !== undefined && seq <= mark) return false;
    this.marks.set(block, seq);
    if (this.marks.size > this.window) {
      const oldest = Math.min(...this.marks.keys());
      this.marks.delete(oldest);
      this.floor = oldest + 1;
    }
    return true;
  }

  state(): ReplayState {
    return { floor: this.floor, marks: [...this.marks] };
  }
}

/**
 * The sending half. `lease` must return a block number greater than every block
 * any writer under the same sender ID and pair key has used (a counter in the
 * computer's store, or in the phone's storage behind a lock).
 */
export class SequenceSource {
  private block = -1;
  private used = 0;
  private leasedAt = 0;
  private renewing: Promise<void> | undefined;

  constructor(private readonly lease: () => Promise<number>, private readonly now: () => number = Date.now) {}

  async next(): Promise<number> {
    while (this.block < 0 || this.used >= BLOCK_SIZE || this.now() - this.leasedAt >= LEASE_MS) {
      this.renewing ??= this.renew().finally(() => { this.renewing = undefined; });
      await this.renewing;
    }
    return this.block * BLOCK_SIZE + this.used++;
  }

  private async renew() {
    const block = await this.lease();
    requireValid(Number.isSafeInteger(block) && block > this.block && block <= MAX_BLOCK);
    this.block = block;
    this.used = 0;
    this.leasedAt = this.now();
  }
}
