import { platform, type Os } from "./platform";

// A short buzz when a decision is sent. Only Android vibrates for a web page:
// iOS has no Vibration API, and a computer's Firefox has one that does nothing.

/** A tap: an answer sent. */
export const TAP_MS = 12;

type VibrateHost = { vibrate?: (pattern: number | number[]) => boolean };

/** Buzzes on Android; false everywhere else, or when the browser refuses (no tap yet, battery saver). */
export function buzz(pattern: number | number[] = TAP_MS, host: VibrateHost = globalThis.navigator ?? {}, os: Os = platform.os): boolean {
  if (os !== "android" || typeof host.vibrate !== "function") return false;
  try {
    return host.vibrate(pattern);
  } catch {
    return false;
  }
}
