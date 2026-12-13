import { AfarError, requireValid } from './errors.js';
import { blockOf, type ReplayState } from './sequence.js';

// The direct link (docs/direct-link.md): a WebRTC data channel between the
// phone and the computer's helper that carries the same sealed envelopes the
// relay would, so the relay stops storing live traffic. This file is what both
// ends share: the frames on the channel, the acknowledgements that tell a
// writer what arrived, and the rule each writer follows to switch between the
// link and the relay without losing, repeating or reordering a message.

/** The channel's label; the phone opens it, the helper answers it. */
export const DIRECT_LABEL = 'afar';
/** The largest message Afar writes: 16 KiB passes every browser's SCTP stack. */
export const DIRECT_MESSAGE_BYTES = 16 * 1024;
/** Each side writes at least this often, a heartbeat when it has nothing else. */
export const HEARTBEAT_MS = 2_000;
/** Nothing heard for this long: the link is gone, whatever the browser says. */
export const SILENCE_MS = 8_000;
/** A message on the link with no acknowledgement this long after: the link is stuck. */
export const STUCK_MS = 10_000;
/** A message the relay took this long ago counts as delivered, even if no acknowledgement names it. */
export const RELAY_GRACE_MS = 60_000;
/** The newest blocks an acknowledgement names (`recentMarks`). */
export const ACK_BLOCKS = 32;

/** Envelope characters per part; the JSON escaping of its few quotes stays inside one message. */
const PART_CHARS = 15_000;
const MAX_PARTS = 64;
const MAX_JOINED = 300 * 1024;
const MAX_UNCONFIRMED = 4_000;
/** Relay messages a writer keeps to replay on a new link; past either cap it waits for the acknowledgement instead. */
const MAX_RELAY_TAIL = 512;
const MAX_RELAY_TAIL_BYTES = 256 * 1024;

/** What a receiver has handled: the highest sequence number in each recent block. */
export type Marks = [block: number, seq: number][];

export type DirectFrame =
  | { t: 'envelope'; json: string }
  | { t: 'ack'; marks: Marks }
  | { t: 'hb' }
  | { t: 'bye' };

export const HEARTBEAT_FRAME = '{"t":"hb"}';
export const BYE_FRAME = '{"t":"bye"}';

export function ackFrame(marks: Marks): string {
  return JSON.stringify({ t: 'ack', marks });
}

/** The messages that carry one sealed envelope's JSON: itself when it fits, else parts joined in order. */
export function splitEnvelope(json: string, id: number): string[] {
  if (new TextEncoder().encode(json).length <= DIRECT_MESSAGE_BYTES) return [json];
  const pieces: string[] = [];
  for (let start = 0; start < json.length;) {
    let end = Math.min(json.length, start + PART_CHARS);
    // Never split a surrogate pair (an envelope is ASCII, but stay safe).
    const tail = json.charCodeAt(end - 1);
    if (end < json.length && tail >= 0xd800 && tail <= 0xdbff) end--;
    pieces.push(json.slice(start, end));
    start = end;
  }
  return pieces.map((d, i) => JSON.stringify({ t: 'p', id, i, n: pieces.length, d }));
}

function isMarks(value: unknown): value is Marks {
  return Array.isArray(value) && value.length <= 64 && value.every(pair =>
    Array.isArray(pair) && pair.length === 2 && pair.every(n => Number.isSafeInteger(n) && n >= 0));
}

/** Reads the channel's messages in order, joining parts; throws on anything else. */
export class FrameJoiner {
  private open: { id: number; n: number; parts: string[]; size: number } | undefined;

  push(text: string): DirectFrame | undefined {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new AfarError('malformed');
    }
    requireValid(value !== null && typeof value === 'object' && !Array.isArray(value));
    const frame = value as Record<string, unknown>;
    if (!Object.hasOwn(frame, 't')) {
      requireValid(!this.open);
      return { t: 'envelope', json: text };
    }
    const keys = Object.keys(frame).sort().join(',');
    if (frame.t === 'hb' && keys === 't') return { t: 'hb' };
    if (frame.t === 'bye' && keys === 't') return { t: 'bye' };
    if (frame.t === 'ack' && keys === 'marks,t') {
      requireValid(isMarks(frame.marks));
      return { t: 'ack', marks: frame.marks };
    }
    requireValid(frame.t === 'p' && keys === 'd,i,id,n,t');
    return this.part(frame.id, frame.i, frame.n, frame.d);
  }

  private part(id: unknown, i: unknown, n: unknown, d: unknown): DirectFrame | undefined {
    requireValid(Number.isSafeInteger(id) && Number.isSafeInteger(i) && Number.isSafeInteger(n) && typeof d === 'string');
    requireValid((n as number) >= 2 && (n as number) <= MAX_PARTS);
    const expected = this.open?.parts.length ?? 0;
    requireValid(i === expected && (expected === 0 ? !this.open : this.open!.id === id && this.open!.n === n));
    this.open ??= { id: id as number, n: n as number, parts: [], size: 0 };
    this.open.size += d.length;
    requireValid(this.open.size <= MAX_JOINED);
    this.open.parts.push(d);
    if (this.open.parts.length < this.open.n) return undefined;
    const json = this.open.parts.join('');
    this.open = undefined;
    return { t: 'envelope', json };
  }
}

/** A receiver's handled marks for an acknowledgement: its newest ACK_BLOCKS blocks. */
export function recentMarks(state: ReplayState, n = ACK_BLOCKS): Marks {
  return [...state.marks].sort((a, b) => b[0] - a[0]).slice(0, n);
}

/**
 * Whether `seq` is known handled: its block's mark has reached it, or a full
 * acknowledgement names only newer blocks than its own (an old block's
 * messages arrived long ago, or the receiver no longer keeps it at all).
 */
export function covers(marks: Marks, seq: number): boolean {
  const block = blockOf(seq);
  const mark = marks.find(([b]) => b === block);
  if (mark) return mark[1] >= seq;
  return marks.length >= ACK_BLOCKS && marks.every(([b]) => b > block);
}

/** What one writer does before a batch: the batch goes on the link or not, after sending these again by the relay. */
export interface DirectPlan<E> {
  direct: boolean;
  resend: E[];
  /** To write on the link before the batch: what the relay took and the receiver has not confirmed. */
  replay: E[];
  /** The link to close: it took messages and acknowledged none for STUCK_MS. */
  close?: string;
}

/**
 * One writer's way to one receiver. Messages carry the writer's sequence
 * numbers and the receiver keeps one high-water mark per block, so a message
 * that arrives after a later one of the same block is lost. The link and the
 * relay each keep order, but not between them. So a writer:
 *
 * - keeps what it sent by the relay until the receiver acknowledges it, and
 *   moves to a link at once by writing that tail on the link first, in order.
 *   The relay's copies then arrive after their numbers and are dropped as
 *   repeats. The tail is kept only while the writer says a link may come
 *   (`keepsTail`), up to 512 messages and 256 KiB; beyond what it kept, it
 *   waits for the acknowledgement (or RELAY_GRACE_MS) instead;
 * - keeps what it sent on the link until acknowledged, and if the link goes,
 *   sends exactly that again by the relay, first and in order. What did arrive
 *   is dropped by the receiver's guard; the rest arrives in place. A link that
 *   failed is not taken again: a new one has a new id.
 */
export class DirectPath<E extends { seq: number }> {
  private link: string | undefined;
  private failed: string | undefined;
  private lastRelay: { seq: number; at: number } | undefined;
  private relayed: { envelope: E; bytes: number }[] = [];
  private tailBytes = 0;
  private keeping = false;
  /** The newest relay message the tail let go of (or never kept) before the receiver confirmed it. */
  private dropped: number | undefined;
  private unconfirmed: { envelope: E; at: number }[] = [];

  constructor(
    private readonly now: () => number = Date.now,
    private readonly size: (envelope: E) => number = envelope => JSON.stringify(envelope).length,
  ) {}

  /**
   * Whether a link may open soon, so what goes by the relay is worth keeping to
   * replay on it. Off (direct off, a receiver that cannot link, no link coming),
   * nothing is kept.
   */
  set keepsTail(value: boolean) {
    this.keeping = value;
    if (value || !this.relayed.length) return;
    this.drop(this.relayed.at(-1)!.envelope.seq);
    this.relayed = [];
    this.tailBytes = 0;
  }

  /** The link this writer is on, if any. */
  get current(): string | undefined {
    return this.link;
  }

  /** Whether this message went on the link and waits for its acknowledgement. */
  holds(seq: number): boolean {
    return this.unconfirmed.some(sent => sent.envelope.seq === seq);
  }

  /** How many messages wait for the link's acknowledgement. */
  get waiting(): number {
    return this.unconfirmed.length;
  }

  /** How long the oldest of them has waited, in milliseconds (0 with none). */
  get waitedMs(): number {
    const oldest = this.unconfirmed[0];
    return oldest ? this.now() - oldest.at : 0;
  }

  /** The receiver's marks arrived; answers what they confirm, oldest first. */
  acked(marks: Marks): E[] {
    const confirmed: E[] = [];
    this.unconfirmed = this.unconfirmed.filter(sent => {
      if (!covers(marks, sent.envelope.seq)) return true;
      confirmed.push(sent.envelope);
      return false;
    });
    this.relayed = this.relayed.filter(kept => {
      if (!covers(marks, kept.envelope.seq)) return true;
      this.tailBytes -= kept.bytes;
      return false;
    });
    if (this.dropped !== undefined && covers(marks, this.dropped)) this.dropped = undefined;
    if (this.lastRelay && covers(marks, this.lastRelay.seq)) this.clearRelay();
    return confirmed;
  }

  /** Before each batch, with the link open now (its id) or none. */
  plan(open: string | undefined): DirectPlan<E> {
    let resend: E[] = [];
    let close: string | undefined;
    if (this.link !== undefined) {
      const isStuck = this.isStuck();
      if (open !== this.link || isStuck) {
        if (isStuck && open === this.link) close = this.link;
        resend = this.fallback();
      }
    }
    if (this.link === undefined && open !== undefined && open !== this.failed) {
      if (this.dropped === undefined) {
        // Everything unconfirmed goes on the new link, an old link's leftovers too: no relay copy is needed.
        const replay = this.relayed.map(kept => kept.envelope);
        this.link = open;
        this.clearRelay();
        for (const envelope of replay) this.unconfirmed.push({ envelope, at: this.now() });
        return { direct: true, resend: [], replay };
      }
      if (this.relayDone()) {
        this.link = open;
        this.clearRelay();
      }
    }
    return { direct: this.link !== undefined, resend, replay: [], ...(close && { close }) };
  }

  /** After a message went out, on the link or by the relay. */
  sent(envelope: E, direct: boolean): void {
    if (direct) {
      this.unconfirmed.push({ envelope, at: this.now() });
      return;
    }
    if (!this.lastRelay || envelope.seq > this.lastRelay.seq) this.lastRelay = { seq: envelope.seq, at: this.now() };
    if (!this.keeping) return this.drop(envelope.seq);
    const bytes = this.size(envelope);
    this.relayed.push({ envelope, bytes });
    this.tailBytes += bytes;
    while (this.relayed.length > MAX_RELAY_TAIL || this.tailBytes > MAX_RELAY_TAIL_BYTES) {
      const old = this.relayed.shift()!;
      this.tailBytes -= old.bytes;
      this.drop(old.envelope.seq);
    }
  }

  /**
   * The link failed or went: what it took and did not confirm, oldest first,
   * to send by the relay before anything newer. The writer is on the relay after.
   */
  fallback(): E[] {
    const resend = this.unconfirmed.map(sent => sent.envelope);
    this.unconfirmed = [];
    this.failed = this.link ?? this.failed;
    this.link = undefined;
    for (const envelope of resend) this.sent(envelope, false);
    return resend;
  }

  private isStuck(): boolean {
    const oldest = this.unconfirmed[0];
    return !!oldest && (this.now() - oldest.at >= STUCK_MS || this.unconfirmed.length > MAX_UNCONFIRMED);
  }

  private relayDone(): boolean {
    return !this.lastRelay || this.now() - this.lastRelay.at >= RELAY_GRACE_MS;
  }

  private drop(seq: number) {
    this.dropped = Math.max(this.dropped ?? seq, seq);
  }

  private clearRelay() {
    this.lastRelay = undefined;
    this.relayed = [];
    this.tailBytes = 0;
    this.dropped = undefined;
  }
}
