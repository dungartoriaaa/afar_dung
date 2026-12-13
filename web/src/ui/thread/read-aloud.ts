import { createSignal } from "solid-js";

import { locale } from "../../i18n";
import { spokenLanguage, spokenPieces } from "./spoken";

// Reading an answer aloud with the device's own voices. A voice that works
// through a server (Chrome's Google voices) is never used: it would send the
// answer to that server, and only this device may read it.

const [reading, setReading] = createSignal<string>();
const [voiceless, setVoiceless] = createSignal<string>();

/** The answer being read, by its row's id. */
export { reading };
/** The answer that could not be read: this device has no voice of its own for its language. */
export { voiceless };

export const canReadAloud = (): boolean => typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";

/** Kept until they are read: a browser may drop one nothing holds, and never say it ended. */
let queued: SpeechSynthesisUtterance[] = [];

export function readAloud(id: string, markdown: string): void {
  stopReading();
  const pieces = spokenPieces(markdown);
  if (pieces.length === 0) return;
  const language = spokenLanguage(pieces.join(" "), locale());
  const voices = speechSynthesis.getVoices();
  const voice = deviceVoice(voices, language);
  // No list yet (Android fills it late) is not a missing voice: the browser then picks by language.
  if (!voice && voices.length > 0) {
    setVoiceless(id);
    return;
  }
  queued = pieces.map(piece => {
    const said = new SpeechSynthesisUtterance(piece);
    said.lang = voice?.lang ?? language;
    if (voice) said.voice = voice;
    return said;
  });
  const mine = queued;
  const end = () => {
    if (queued === mine) stopReading();
  };
  queued.at(-1)!.onend = end;
  for (const said of queued) {
    said.onerror = end;
    speechSynthesis.speak(said);
  }
  setReading(id);
}

export function stopReading(): void {
  setVoiceless(undefined);
  setReading(undefined);
  if (queued.length === 0) return;
  queued = [];
  speechSynthesis.cancel();
}

/** A voice on this device for the language: its own region first, then the one the device prefers. */
export function deviceVoice(voices: readonly SpeechSynthesisVoice[], language: string): SpeechSynthesisVoice | undefined {
  const tag = (voice: SpeechSynthesisVoice) => voice.lang.replace("_", "-").toLowerCase();
  const wanted = language.toLowerCase();
  const own = voices.filter(voice => voice.localService && tag(voice).split("-")[0] === wanted.split("-")[0]);
  const exact = own.filter(voice => tag(voice) === wanted);
  const from = exact.length > 0 ? exact : own;
  return from.find(voice => voice.default) ?? from[0];
}
