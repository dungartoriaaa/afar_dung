// When the app asks for what changed by itself (app/freshness.ts), so new
// messages arrive without the person doing anything:
// - back in view or focus after a while away, on a phone and a computer alike;
// - on a computer's window in view, every so often while nothing arrives;
// - in an open thread that reads working while nothing has come for a while,
//   so a missed message heals itself, asked again less and less often.
// A phone never polls in the background. Each ask only adds what is new.

/** A window in view reads again after the link has been this quiet. */
export const QUIET_MS = 30_000;
/** Back in view or focus after this long away, the app asks what changed: switching windows briefly is not a reason. */
export const AWAY_MS = 15_000;
/** A thread that reads working with nothing new for this long asks once. */
export const STALL_MS = 20_000;
/** It asks again after twice as long each time, never waiting longer than this. */
export const STALL_MOST_MS = 160_000;

export class CatchUp {
  /** When the page was hidden or the window lost focus; undefined while in view and focus. */
  private awayAt: number | undefined;

  constructor(
    /** Reads again, unless rows came within `quietMs`. */
    private readonly read: (quietMs: number) => void,
    /** Asks what changed now, quietly. */
    private readonly askNow: () => void,
    private readonly isDesktop: () => boolean,
    private readonly now: () => number = Date.now,
  ) {}

  /** The page was hidden or the window lost focus. */
  left(): void {
    this.awayAt ??= this.now();
  }

  /** The window came into view or focus; hidden, it counts as leaving. */
  shown(isVisible: boolean): void {
    if (!isVisible) return this.left();
    if (this.awayAt === undefined) return;
    const away = this.now() - this.awayAt;
    this.awayAt = undefined;
    if (away >= AWAY_MS) this.askNow();
  }

  /** Every QUIET_MS: a computer's window in view reads again if the link was quiet as long. */
  tick(isVisible: boolean): void {
    if (this.isDesktop() && isVisible) this.read(QUIET_MS);
  }
}

/**
 * An open thread that reads working, watched for silence: `seen` with marks,
 * one of which changes whenever a row or its status arrives. Silent for
 * STALL_MS, it asks once, then after twice the wait each time, until something arrives.
 */
export class StallWatch {
  private marks: readonly unknown[] = [];
  private since = 0;
  private wait = STALL_MS;

  constructor(
    private readonly askNow: () => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** What the thread shows now, and whether its session works; called on each change and every few seconds. */
  seen(isWorking: boolean, marks: readonly unknown[]): void {
    const isNew = marks.length !== this.marks.length || marks.some((mark, i) => mark !== this.marks[i]);
    if (!isWorking || isNew) {
      this.marks = marks;
      this.since = this.now();
      this.wait = STALL_MS;
      return;
    }
    if (this.now() - this.since < this.wait) return;
    this.askNow();
    this.since = this.now();
    this.wait = Math.min(this.wait * 2, STALL_MOST_MS);
  }
}
