// When this phone asks the computer for a thread's history. Once per run for a
// thread opened, and again for every thread after time away: the computer
// sends a thread's rows only while a phone has Afar open, and stops a minute
// after this phone's last ping (plugin mirror/link.ts, devices/presence.ts).
// Mid-turn too: the computer gives the block streaming now whole after the page.

/** Away this long since a ping went out on a live link, the computer may have stopped sending rows: 60 s, less its poll pace. */
export const RESYNC_AFTER_MS = 45_000;

export class HistoryAsks {
  /** Threads asked for in this run, or since the last time away. */
  private readonly asked = new Set<string>();
  /** When each was asked, until its page starts: asking again soon after would only fetch it twice. */
  private readonly due = new Map<string, number>();
  /** Threads on screen now, with how many views show each. */
  private readonly onScreen = new Map<string, number>();
  /** Threads on screen that could not be asked yet (a session still starting): asked once they can. */
  private readonly held = new Set<string>();
  private pingedAt: number | undefined;

  constructor(
    private readonly ask: (sessionId: string, reason?: "resync") => void,
    /** Whether a thread can be asked for now: not while its session is still starting. */
    private readonly canAsk: (sessionId: string) => boolean,
    private readonly now: () => number = Date.now,
  ) {}

  /** A thread shown: asked for unless it was in this run already. Returns its close. */
  open(sessionId: string): () => void {
    this.onScreen.set(sessionId, (this.onScreen.get(sessionId) ?? 0) + 1);
    this.askOrHold(sessionId);
    let isOpen = true;
    return () => {
      if (!isOpen) return;
      isOpen = false;
      const views = (this.onScreen.get(sessionId) ?? 1) - 1;
      if (views > 0) this.onScreen.set(sessionId, views);
      else {
        this.onScreen.delete(sessionId);
        this.held.delete(sessionId);
      }
    };
  }

  /**
   * A thread read before its session ran (a closed conversation, resumed now): asked anew
   * once it can be, now if it is on screen.
   */
  reopen(sessionId: string): void {
    this.asked.delete(sessionId);
    if (this.onScreen.has(sessionId)) this.askOrHold(sessionId);
  }

  /** Asked anew the next time it opens (a hidden session's thread was forgotten). */
  forget(sessionId: string): void {
    this.asked.delete(sessionId);
  }

  /** A history page started arriving for the thread. */
  started(sessionId: string): void {
    this.due.delete(sessionId);
  }

  /** A ping sent; it reached the computer only if the link was live. */
  pinged(isLive: boolean): void {
    if (isLive) this.pingedAt = this.now();
  }

  /** Whether the computer may have stopped sending rows since the last ping: none yet in this run counts. */
  isAway(): boolean {
    return this.pingedAt === undefined || this.now() - this.pingedAt >= RESYNC_AFTER_MS;
  }

  /**
   * Back after time away: every thread is asked for anew when it opens, and
   * those on screen now, but a page asked lately and still on its way.
   */
  resync(): void {
    this.asked.clear();
    for (const [sessionId, at] of this.due) {
      if (this.now() - at < RESYNC_AFTER_MS) this.asked.add(sessionId);
      else this.due.delete(sessionId);
    }
    for (const sessionId of this.onScreen.keys()) this.askOrHold(sessionId);
  }

  /**
   * A thread out of step with the computer's revision: read again now if it is on
   * screen and no page is on its way, else the next time it opens.
   */
  stale(sessionId: string): void {
    if (this.due.has(sessionId) && this.now() - this.due.get(sessionId)! < RESYNC_AFTER_MS) return;
    this.asked.delete(sessionId);
    if (this.onScreen.has(sessionId) && this.canAsk(sessionId)) this.request(sessionId, "resync");
  }

  /** After what came in: the threads on screen held back are asked for once they can be. */
  recheck(): void {
    for (const sessionId of this.held) if (this.canAsk(sessionId)) this.request(sessionId);
  }

  private askOrHold(sessionId: string) {
    if (this.asked.has(sessionId)) return;
    if (this.canAsk(sessionId)) this.request(sessionId);
    else this.held.add(sessionId);
  }

  private request(sessionId: string, reason?: "resync") {
    this.held.delete(sessionId);
    this.asked.add(sessionId);
    this.due.set(sessionId, this.now());
    this.ask(sessionId, reason);
  }
}
