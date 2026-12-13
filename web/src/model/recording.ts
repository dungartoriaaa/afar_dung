// A recording, as samples at 16 kHz, made ready for the computer's speech model: cut where the person paused, since
// the model loses words in anything much longer than half a minute, and each piece written as a WAV file. Pure.

/** Samples a second the model hears. */
export const SAMPLE_RATE = 16_000;
/** The longest one recording may be; it then ends by itself and becomes text. */
export const RECORDING_MOST_MS = 120_000;

/** A piece is at most this long before the cut moves to a pause near it. */
const PIECE_S = 25;
/** How far from the even cut a pause is looked for. */
const REACH_S = 4;
/** Loudness is measured over 50 ms at a time. */
const FRAME = SAMPLE_RATE / 20;
/** Frames a pause to cut in is as long as. */
const PAUSE_FRAMES = 4;

/** The loudness (root mean square, 0 to 1) of each 50 ms. */
export function loudness(samples: Float32Array): Float32Array {
  const frames = new Float32Array(Math.floor(samples.length / FRAME));
  for (let i = 0; i < frames.length; i++) {
    let sum = 0;
    for (let j = i * FRAME; j < (i + 1) * FRAME; j++) sum += samples[j]! ** 2;
    frames[i] = Math.sqrt(sum / FRAME);
  }
  return frames;
}

/**
 * Whether anyone spoke: the loudest moments stand out from the quietest, or are plainly loud. Asked before anything is
 * sent, as the model makes words up out of a silent recording.
 */
export function hasSpeech(samples: Float32Array): boolean {
  const frames = loudness(samples).sort();
  if (frames.length < 5) return false;
  const loud = frames[Math.floor(frames.length * 0.95)]!;
  const quiet = frames[Math.floor(frames.length * 0.1)]!;
  return loud > 0.05 || (loud > 0.004 && loud > quiet * 2.5);
}

/** Pieces of at most about half a minute, even in length but for the cuts moved to the quietest moment nearby. */
export function pieces(samples: Float32Array): Float32Array[] {
  const count = Math.ceil(samples.length / (PIECE_S * SAMPLE_RATE));
  const frames = loudness(samples);
  const cuts = [0];
  for (let i = 1; i < count; i++) {
    const even = Math.round((i * samples.length) / count / FRAME);
    const reach = Math.min(REACH_S * 20, Math.floor(frames.length / count / 4));
    let best = even;
    let least = Infinity;
    for (let at = even - reach; at <= even + reach - PAUSE_FRAMES; at++) {
      let sum = 0;
      for (let k = 0; k < PAUSE_FRAMES; k++) sum += frames[at + k] ?? 0;
      if (sum < least) [least, best] = [sum, at + PAUSE_FRAMES / 2];
    }
    cuts.push(best * FRAME);
  }
  return cuts.map((cut, i) => samples.subarray(cut, cuts[i + 1] ?? samples.length));
}

/** The samples as a 16-bit mono WAV file. */
export function wav(samples: Float32Array): Blob {
  const bytes = samples.length * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, bytes, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, Math.round(sample * 0x7fff), true);
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** A recording as the files the computer reads, in order; none where nobody spoke. */
export function recordingFiles(samples: Float32Array): Blob[] {
  return pieces(samples).filter(hasSpeech).map(wav);
}
