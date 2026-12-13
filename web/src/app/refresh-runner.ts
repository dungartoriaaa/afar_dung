import { waitForAnswer } from "../ui/pull-gesture";

// One refresh at a time, for every way of asking: a pull, the refresh button or
// its shortcut, and the app's own quiet catch-up (model/freshness.ts). Kept
// apart from Solid and the link so it can be tested: what shows, and when.

/** How long the spinner waits for the computer before saying it has not answered. */
export const ANSWER_MS = 8_000;
/** Asked by hand, the spinner stays at least this long, so a quick answer does not flash it. */
export const SPIN_AT_LEAST_MS = 500;
/** Asked by the app itself, the spinner shows only once the answer takes this long. */
export const QUIET_SPIN_AFTER_MS = 2_000;
/** How long "did not answer yet" stays up. */
export const NOTE_MS = 4_000;

export interface RefreshView {
  /** The spinner shows. */
  isBusy: boolean;
  /** A shown refresh got no answer in time: one calm line says so. */
  isUnanswered: boolean;
}

export class RefreshRunner {
  view: RefreshView = { isBusy: false, isUnanswered: false };
  private running: Promise<void> | undefined;
  private spinUntil = 0;
  private noteTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    /** Asks the computer; settles at its first answer, which may never come. */
    private readonly ask: () => Promise<unknown>,
    private readonly onChange: (view: RefreshView) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Asks for what changed. `quiet`: the app asks by itself, and the spinner
   * shows only if the answer is slow. One asked while another runs joins it,
   * by hand showing its spinner at once.
   */
  run(quiet = false): Promise<void> {
    if (!quiet) {
      clearTimeout(this.noteTimer);
      this.spinUntil = this.now() + SPIN_AT_LEAST_MS;
      this.set({ isBusy: true, isUnanswered: false });
    }
    this.running ??= this.go().finally(() => (this.running = undefined));
    return this.running;
  }

  get isRunning(): boolean {
    return this.running !== undefined;
  }

  private async go() {
    const answer = this.ask();
    const slow = setTimeout(() => this.set({ isBusy: true, isUnanswered: false }), QUIET_SPIN_AFTER_MS);
    const isAnswered = await waitForAnswer(answer, ANSWER_MS);
    clearTimeout(slow);
    const left = this.spinUntil - this.now();
    if (left > 0) await new Promise(resolve => setTimeout(resolve, left));
    const wasShown = this.view.isBusy;
    this.set({ isBusy: false, isUnanswered: wasShown && !isAnswered });
    if (!this.view.isUnanswered) return;
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => this.set({ isBusy: this.view.isBusy, isUnanswered: false }), NOTE_MS);
  }

  private set(view: RefreshView) {
    this.view = view;
    this.onChange(view);
  }
}
