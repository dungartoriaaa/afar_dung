// A camera that "plays" but shows nothing. iOS can hand the page a live
// track that is muted (capture interrupted: another app had the camera, a
// quick switch away and back), and a muted track plays black frames, so
// loadeddata fires and the view stays black. The scanner samples a frame
// about once a second; this decides from those samples when to open the
// camera again, and when to point the person to another way to pair.

/** A frame whose mean luma (0 to 255) is under this is black: a covered lens still shows sensor noise above it. */
export const BLACK_LUMA = 4;
/** How long frames must stay black before acting. */
export const BLACK_HOLD_MS = 2_000;
/** Sample a frame this often. */
export const SAMPLE_EVERY_MS = 1_000;
/** Opening the camera again can hang on iOS; past this the way out shows, and a late camera still plays. */
export const REOPEN_WAIT_MS = 4_000;

/** Mean luma of RGBA pixels (Rec. 601 weights). */
export function meanLuma(pixels: ArrayLike<number>): number {
  const count = Math.floor(pixels.length / 4);
  if (!count) return 0;
  let sum = 0;
  for (let i = 0; i < count * 4; i += 4) sum += 0.299 * pixels[i]! + 0.587 * pixels[i + 1]! + 0.114 * pixels[i + 2]!;
  return sum / count;
}

/** What one sample shows: the frame's luma when it could be read, and the track's state. */
export type CameraSample = { luma: number | undefined; isTrackMuted: boolean; isTrackEnded: boolean };

/** No picture: a muted or ended track, a frame that could not be read (no size yet), or a black one. */
export function isBlackSample(sample: CameraSample): boolean {
  return sample.isTrackMuted || sample.isTrackEnded || sample.luma === undefined || sample.luma < BLACK_LUMA;
}

/** What the scanner does after a sample: nothing, open the camera again, show the way out, or take it away. */
export type WatchStep = "none" | "restart" | "stuck" | "clear";

/**
 * Black for BLACK_HOLD_MS: open the camera again, once. Still black for as
 * long after that: stuck, the scanner shows another way to pair. A picture at
 * any point clears it all, so a later black spell gets its own restart. A gap
 * in the samples (the page was hidden, and iOS mutes the camera then) starts
 * the count again, so coming back is not taken for a long black spell.
 */
export class BlackFrameWatch {
  private blackSince: number | undefined;
  private lastAt: number | undefined;
  private restarts = 0;
  private isStuck = false;

  constructor(private readonly holdMs = BLACK_HOLD_MS, private readonly maxRestarts = 1) {}

  see(at: number, isBlack: boolean): WatchStep {
    if (this.lastAt !== undefined && at - this.lastAt > this.holdMs) this.blackSince = undefined;
    this.lastAt = at;
    if (!isBlack) {
      this.blackSince = undefined;
      this.restarts = 0;
      if (!this.isStuck) return "none";
      this.isStuck = false;
      return "clear";
    }
    this.blackSince ??= at;
    if (at - this.blackSince < this.holdMs || this.isStuck) return "none";
    this.blackSince = undefined;
    if (this.restarts < this.maxRestarts) {
      this.restarts += 1;
      return "restart";
    }
    this.isStuck = true;
    return "stuck";
  }

  /** The camera could not be opened again, or took too long: no point waiting another spell. */
  giveUp(): WatchStep {
    if (this.isStuck) return "none";
    this.isStuck = true;
    return "stuck";
  }
}
