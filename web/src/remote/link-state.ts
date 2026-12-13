import { LEASE_MS, ReplayGuard, type ReplayState } from "@afar/protocol";

// What the phone must remember about its relay link between launches: how far
// it has read its inbox, which sequence numbers from the computer it has seen,
// and the last block of its own numbers. Small, so localStorage.

type Saved = { relay?: string; cursor: number; guard?: ReplayState };

// Keyed by device too: a page still running an earlier pairing of the room
// must not hand the new device its read position.
const linkKey = (room: string, deviceId: string) => `afar:link:${room}:${deviceId}`;
const blockKey = (room: string) => `afar:block:${room}`;

export class LinkState {
  cursor: number;
  readonly guard: ReplayGuard;
  private receiving: ReplayGuard;

  constructor(private readonly room: string, private readonly deviceId: string, private relay: string, checkpoint?: ReplayState) {
    const saved = read(linkKey(room, deviceId));
    this.cursor = saved?.relay === relay ? saved.cursor : 0;
    this.guard = new ReplayGuard(checkpoint ?? saved?.guard);
    this.receiving = new ReplayGuard(this.guard.state());
  }

  /** The caller serializes envelopes. A save during an async handler may only record completed ones. */
  async handle(seq: number, apply: () => Promise<void>): Promise<void> {
    if (!this.receiving.accept(seq)) return;
    try {
      await apply();
      this.guard.accept(seq);
    } catch (error) {
      this.receiving = new ReplayGuard(this.guard.state());
      throw error;
    }
  }

  /** Sequence numbers are shared across paths, but each relay numbers its own mailbox. */
  switchRelay(relay: string): void {
    this.relay = relay;
    this.cursor = 0;
  }

  save(): void {
    this.saveAs(this.cursor, this.guard.state());
  }

  /** Saves a read position and the guard as they were when the state that holds them was saved (live.ts). */
  saveAs(cursor: number, guard: ReplayState): void {
    const saved: Saved = { relay: this.relay, cursor, guard };
    localStorage.setItem(linkKey(this.room, this.deviceId), JSON.stringify(saved));
  }

  static forget(room: string): void {
    const prefix = `afar:link:${room}`;
    for (const key of Object.keys(localStorage)) if (key === prefix || key.startsWith(prefix + ":")) localStorage.removeItem(key);
    localStorage.removeItem(blockKey(room));
  }
}

function read(key: string): Saved | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as Saved | null;
    return value && Number.isSafeInteger(value.cursor) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The next block of sequence numbers for this phone. Above every block any tab
 * took before, and never below the clock's minute count, so cleared storage
 * cannot hand out a block the computer has already seen.
 */
export function leaseBlock(room: string): Promise<number> {
  const key = blockKey(room);
  const take = () => {
    const last = Number(localStorage.getItem(key) ?? -1);
    const next = Math.max((Number.isSafeInteger(last) ? last : -1) + 1, Math.floor(Date.now() / LEASE_MS));
    localStorage.setItem(key, String(next));
    return next;
  };
  return navigator.locks ? navigator.locks.request(key, take) : Promise.resolve(take());
}
