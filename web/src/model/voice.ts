// Voice typing on a computer (packages/protocol `voice.*`): what it offers, how turning it on goes there, and what
// came of a recording. Pure, so both clients and the message boxes share it.

/** This computer turns speech into text itself: ready when `isOn`, else after a download of `download` bytes, once. */
export interface VoiceOffer {
  isOn: boolean;
  download?: number;
}

/** Why it could not be turned on; any reason this device does not know reads as `failed`. `timeout`: no word from the computer. */
export type VoiceFailure = "unsupported" | "no-unpacker" | "no-space" | "offline" | "failed" | "timeout";

/** Where turning it on stands on the computer. */
export type VoiceSetup =
  | { step: "asking" }
  | { step: "getting"; received: number; total: number }
  | { step: "unpacking" }
  | { step: "ready" }
  | { step: "failed"; reason: VoiceFailure };

/** What came of a recording: its text (empty when nothing was heard), or why there is none. */
export type Heard = { text: string } | { reason: "busy" | "failed" };

const FAILURES = new Set<string>(["unsupported", "no-unpacker", "no-space", "offline", "failed"]);

/** The computer's reason as this device knows it; anything new reads as a plain failure. */
export const voiceFailure = (reason: string | undefined): VoiceFailure =>
  (reason !== undefined && FAILURES.has(reason) ? reason as VoiceFailure : "failed");

/** Whether the computer is still at it, as far as this device knows. */
export const isSettingUp = (setup: VoiceSetup | undefined) =>
  setup?.step === "asking" || setup?.step === "getting" || setup?.step === "unpacking";

/** Scripts written without spaces between words: Chinese, Japanese and their punctuation. */
const UNSPACED = /[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/;

/** Puts spoken words into a draft where the caret is, apart from the words on either side; the new draft, and where the caret goes. */
export function insertSpoken(draft: string, start: number, end: number, spoken: string): { draft: string; caret: number } {
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  const isApart = (a: string, b: string) => !a || !b || /\s/.test(a) || /\s/.test(b) || UNSPACED.test(a) || UNSPACED.test(b);
  const lead = isApart(before.slice(-1), spoken.slice(0, 1)) ? "" : " ";
  const trail = isApart(spoken.slice(-1), after.slice(0, 1)) || /^[.,;:!?)]/.test(after) ? "" : " ";
  const head = before + lead + spoken;
  return { draft: head + trail + after, caret: head.length };
}
