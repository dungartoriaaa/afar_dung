import type { Envelope } from "@afar/protocol";

// What the person sent that the relay has not confirmed yet, kept across
// launches. A phone may close the app while it is offline, and a prompt typed
// in a tunnel should still reach Claude when the app opens again. Envelopes are
// sealed before they get here, so only ciphertext is stored.

/** Older than this, a message is dropped rather than sent late. */
export const KEEP_MS = 24 * 60 * 60 * 1000;
/** At most this many wait at once; the oldest go first past it. */
export const KEEP_MAX = 100;

type Kept<E> = { at: number; envelope: E };

const outboxKey = (room: string) => `afar:outbox:${room}`;

export class Outbox<E extends Pick<Envelope, "seq"> = Envelope> {
  constructor(
    private readonly room: string,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * What still waits, oldest first. A message past a day is dropped here, and
   * so is one `isOurs` refuses (sent under an earlier pairing of the room).
   */
  load(isOurs: (envelope: E) => boolean = () => true): E[] {
    const kept = this.read().filter(entry => this.now() - entry.at < KEEP_MS && isOurs(entry.envelope));
    this.write(kept);
    return kept.map(entry => entry.envelope);
  }

  keep(envelope: E): void {
    const kept = this.read().filter(entry => entry.envelope.seq !== envelope.seq);
    this.write([...kept, { at: this.now(), envelope }].slice(-KEEP_MAX));
  }

  /** Stored by the relay, cancelled, or never sendable: nothing left to resend. */
  remove(seq: number): void {
    const kept = this.read();
    if (kept.some(entry => entry.envelope.seq === seq)) this.write(kept.filter(entry => entry.envelope.seq !== seq));
  }

  static forget(room: string): void {
    localStorage.removeItem(outboxKey(room));
  }

  private read(): Kept<E>[] {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(outboxKey(this.room)) ?? "[]");
      return Array.isArray(value) ? value.filter(isKept<E>) : [];
    } catch {
      return [];
    }
  }

  private write(kept: Kept<E>[]): void {
    try {
      if (kept.length) localStorage.setItem(outboxKey(this.room), JSON.stringify(kept));
      else localStorage.removeItem(outboxKey(this.room));
    } catch {
      // Storage full: the message still goes while the app stays open.
    }
  }
}

function isKept<E>(value: unknown): value is Kept<E> {
  if (typeof value !== "object" || value === null) return false;
  const { at, envelope } = value as { at?: unknown; envelope?: { seq?: unknown } };
  return typeof at === "number" && typeof envelope === "object" && envelope !== null && Number.isSafeInteger(envelope.seq);
}
