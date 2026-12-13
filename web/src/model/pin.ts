// The app lock's PIN, for phones where a passkey cannot be made (an app's
// built-in browser, no screen lock, a passkey app that refuses it). Kept as a
// slow salted hash (PBKDF2-SHA-256), never the digits; wrong tries make the
// next one wait longer. Pure, so hashing and the waits are tested alone.
import { b64urlDecode, b64urlEncode, pbkdf2Sha256 } from "@afar/protocol";

import type { LockStore } from "./lock";

export const PIN_LENGTH = 6;
/** OWASP's 2023 floor for PBKDF2-SHA-256: about half a second on a recent phone. */
export const PIN_ITERATIONS = 600_000;

export interface PinRecord {
  salt: string;
  hash: string;
  iterations: number;
}

export const isPin = (text: string) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(text);

/** Digits only, cut to the PIN's length: what the field keeps of anything typed or pasted. */
export const pinDigits = (text: string) => text.replace(/\D/g, "").slice(0, PIN_LENGTH);

/** PBKDF2-HMAC-SHA-256: WebCrypto where the page has it, the protocol's portable code on plain http (no `crypto.subtle`). */
export type Derive = (password: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, iterations: number) => Promise<Uint8Array>;

function derive(pin: string, salt: Uint8Array, iterations: number, pbkdf2: Derive): Promise<Uint8Array> {
  return pbkdf2(new TextEncoder().encode(pin), salt as Uint8Array<ArrayBuffer>, iterations);
}

export async function hashPin(
  pin: string,
  iterations = PIN_ITERATIONS,
  salt: Uint8Array = crypto.getRandomValues(new Uint8Array(16)),
  pbkdf2: Derive = pbkdf2Sha256,
): Promise<PinRecord> {
  if (!isPin(pin)) throw new Error("A PIN is six digits");
  return { salt: b64urlEncode(salt), hash: b64urlEncode(await derive(pin, salt, iterations, pbkdf2)), iterations };
}

/** Compares every byte, so the time taken says nothing about how much matched. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}

export async function checkPin(pin: string, record: PinRecord, pbkdf2: Derive = pbkdf2Sha256): Promise<boolean> {
  if (!isPin(pin)) return false;
  const derived = await derive(pin, b64urlDecode(record.salt), record.iterations, pbkdf2);
  return sameBytes(derived, b64urlDecode(record.hash));
}

/** Free tries before the first wait, then each wait in turn; the last repeats. */
export const FREE_TRIES = 4;
export const WAITS_MS = [30_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];

const TRIES = "afar.lock.pinTries";

/**
 * Wrong PINs and the wait they earned, kept with the lock so a reload or a
 * relaunch does not reset them. A clock set back does not shorten a wait: the
 * wait is measured from the moment of the miss, and a now before it waits the whole time.
 */
export class PinTries {
  constructor(private readonly store: LockStore) {}

  /** How long until the next try is allowed; 0 when it is. */
  waitMs(now: number): number {
    const { misses, at } = this.read();
    if (misses <= FREE_TRIES) return 0;
    const wait = WAITS_MS[Math.min(misses - FREE_TRIES, WAITS_MS.length) - 1]!;
    if (now < at) return wait;
    return Math.max(0, at + wait - now);
  }

  missed(now: number): void {
    const { misses } = this.read();
    try {
      this.store.setItem(TRIES, JSON.stringify({ misses: misses + 1, at: now }));
    } catch {
      // A full store: this page still counts nothing more, but the lock holds.
    }
  }

  passed(): void {
    this.store.removeItem(TRIES);
  }

  private read(): { misses: number; at: number } {
    try {
      const saved = JSON.parse(this.store.getItem(TRIES) ?? "null") as { misses?: unknown; at?: unknown } | null;
      const misses = Number(saved?.misses);
      const at = Number(saved?.at);
      return Number.isFinite(misses) && Number.isFinite(at) ? { misses, at } : { misses: 0, at: 0 };
    } catch {
      return { misses: 0, at: 0 };
    }
  }
}
