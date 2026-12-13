// When the app asks for the phone's own Face ID, fingerprint or passcode again
// (architecture.md, "Threat model": a lost phone). Pure, so it is tested alone.

/** Away this long, the app locks: "when opened after 5 minutes away". */
export const AWAY_MS = 5 * 60 * 1000;

/** The few keys the lock keeps; localStorage in the app, a map in tests. */
export interface LockStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The last moment the app was in view and unlocked. */
const SEEN = "afar.lock.seen";
/** Set while locked, so reloading or closing the app does not unlock it. */
export const LOCKED = "afar.lock.locked";

/**
 * Whether the time since the app was last in view and unlocked calls for the
 * lock. Never seen means locked. A clock that reads earlier than that moment
 * was set back, which proves no short absence: locked too.
 */
export function isAwayTooLong(lastSeen: number | undefined, now: number): boolean {
  if (lastSeen === undefined || now < lastSeen) return true;
  return now - lastSeen >= AWAY_MS;
}

/**
 * The lock's clock. "Seen" is refreshed only while the app is in view and
 * unlocked, so a reload in use finds it recent, while a tap on a notification
 * after hours, which reloads the page, finds it old. Once locked, the mark
 * holds across reloads and closing the app until the screen lock answers.
 */
export class LockClock {
  constructor(private readonly store: LockStore) {}

  /** Whether the app must show the lock now; locking sticks once decided. */
  check(now: number, awayInPage = 0): boolean {
    if (this.store.getItem(LOCKED) === "1") return true;
    if (awayInPage < AWAY_MS && !isAwayTooLong(this.seen(), now)) return false;
    this.write(LOCKED, "1");
    return true;
  }

  /** In view and unlocked: still here. Ignored while locked. */
  stillHere(now: number): void {
    if (this.store.getItem(LOCKED) !== "1") this.write(SEEN, String(now));
  }

  unlocked(now: number): void {
    this.store.removeItem(LOCKED);
    this.write(SEEN, String(now));
  }

  /** A full store must not stop the lock: the decision stands even if it cannot be kept. */
  private write(key: string, value: string) {
    try {
      this.store.setItem(key, value);
    } catch {
      // Not kept; this page still acts on it.
    }
  }

  /** The lock turned off or the pairing gone: nothing kept. */
  clear(): void {
    this.store.removeItem(LOCKED);
    this.store.removeItem(SEEN);
  }

  private seen(): number | undefined {
    const raw = this.store.getItem(SEEN);
    const value = Number(raw);
    return raw !== null && Number.isFinite(value) ? value : undefined;
  }
}

/**
 * Whether an assertion's authenticator data says the person was both present
 * and verified (flags UP and UV): a tap alone must not unlock.
 */
export function isUserVerified(authenticatorData: Uint8Array): boolean {
  const flags = authenticatorData[32];
  return flags !== undefined && (flags & 0x05) === 0x05;
}
