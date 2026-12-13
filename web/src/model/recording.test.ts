import { describe, expect, it } from "vitest";

import { hasSpeech, pieces, recordingFiles, SAMPLE_RATE, wav } from "./recording";

/** Samples as loud as `level(second)` says, a tone in place of a voice. */
const sound = (seconds: number, level: (second: number) => number) =>
  Float32Array.from({ length: seconds * SAMPLE_RATE }, (_, i) => Math.sin(i / 8) * level(i / SAMPLE_RATE));
/** Words: loud, with a short gap every second. */
const words = (second: number) => (second % 1 < 0.75 ? 0.2 : 0.002);

describe("a recording in pieces", () => {
  it("leaves a short one whole", () => {
    expect(pieces(sound(20, words)).map(p => p.length)).toEqual([20 * SAMPLE_RATE]);
  });

  it("cuts a two minute one into pieces of about half a minute, all of it kept in order", () => {
    const all = sound(120, words);
    const cut = pieces(all);
    expect(cut.length).toBe(5);
    expect(cut.every(p => p.length >= 16 * SAMPLE_RATE && p.length <= 33 * SAMPLE_RATE)).toBe(true);
    expect(cut.reduce((sum, p) => sum + p.length, 0)).toBe(all.length);
    expect(cut[1]![0]).toBe(all[cut[0]!.length]);
  });

  it("cuts where the person paused, near the even cut", () => {
    // Speaking without a break but for one pause at 22 seconds of 50.
    const all = sound(50, second => (second > 21.8 && second < 22.4 ? 0.001 : 0.2));
    const at = pieces(all)[0]!.length / SAMPLE_RATE;
    expect(at).toBeGreaterThan(21.8);
    expect(at).toBeLessThan(22.4);
  });
});

describe("whether anyone spoke", () => {
  it("hears words, soft ones too", () => {
    expect(hasSpeech(sound(3, words))).toBe(true);
    expect(hasSpeech(sound(3, second => words(second) / 20))).toBe(true);
  });

  it("hears nothing in silence, an even hum or a tap of a moment", () => {
    expect(hasSpeech(new Float32Array(3 * SAMPLE_RATE))).toBe(false);
    expect(hasSpeech(sound(3, () => 0.01))).toBe(false);
    expect(hasSpeech(sound(0.1, () => 0.3))).toBe(false);
  });

  it("leaves a silent piece out of what is sent", () => {
    const files = recordingFiles(sound(50, second => (second < 25 ? words(second) : 0)));
    expect(files.length).toBe(1);
    expect(recordingFiles(new Float32Array(SAMPLE_RATE * 4))).toEqual([]);
  });
});

it("writes 16 kHz mono 16-bit WAV files", async () => {
  const file = wav(Float32Array.of(0, 1, -1, 2));
  const view = new DataView(await file.arrayBuffer());
  const word = (at: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
  expect([word(0), word(8), word(12), word(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
  expect([view.getUint32(4, true), view.getUint32(40, true)]).toEqual([44, 8]);
  expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint16(34, true)])
    .toEqual([1, 1, 16_000, 32_000, 16]);
  // A sample past full scale is held at it.
  expect([0, 1, 2, 3].map(i => view.getInt16(44 + i * 2, true))).toEqual([0, 32_767, -32_767, 32_767]);
});
