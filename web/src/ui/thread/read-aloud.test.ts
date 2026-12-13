import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canReadAloud, deviceVoice, readAloud, reading, stopReading, voiceless } from "./read-aloud";

const voice = (lang: string, more: Partial<SpeechSynthesisVoice> = {}) =>
  ({ lang, name: lang, localService: true, default: false, voiceURI: lang, ...more }) as SpeechSynthesisVoice;

class Utterance {
  lang = "";
  voice?: SpeechSynthesisVoice;
  onend?: () => void;
  onerror?: () => void;
  constructor(readonly text: string) {}
}

let voices: SpeechSynthesisVoice[] = [];
const said: Utterance[] = [];
const cancel = vi.fn();

beforeEach(() => {
  voices = [voice("en-US"), voice("vi-VN")];
  said.length = 0;
  cancel.mockClear();
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("speechSynthesis", { getVoices: () => voices, speak: (u: Utterance) => said.push(u), cancel });
});
afterEach(() => {
  stopReading();
  vi.unstubAllGlobals();
});

describe("readAloud", () => {
  it("reads an answer in its own language and says when it is done", () => {
    readAloud("a", "Đã sửa lỗi giỏ hàng.\n\nBạn thử lại nhé.");
    expect(reading()).toBe("a");
    expect(said.map(u => [u.text, u.voice?.lang])).toEqual([["Đã sửa lỗi giỏ hàng.", "vi-VN"], ["Bạn thử lại nhé.", "vi-VN"]]);
    said.at(-1)!.onend!();
    expect(reading()).toBeUndefined();
  });

  it("stops one answer when another starts, and the old one's end does not stop the new one", () => {
    readAloud("a", "First answer.");
    const first = said[0]!;
    readAloud("b", "Second answer.");
    expect(cancel).toHaveBeenCalledTimes(1);
    first.onerror!();
    expect(reading()).toBe("b");
    stopReading();
    expect(reading()).toBeUndefined();
  });

  it("never hands an answer to a voice that works through a server, and says this device has none", () => {
    voices = [voice("en-US"), voice("vi-VN", { localService: false })];
    readAloud("a", "Đã sửa lỗi giỏ hàng.");
    expect(said).toEqual([]);
    expect([reading(), voiceless()]).toEqual([undefined, "a"]);
    readAloud("b", "Fixed.");
    expect([reading(), voiceless()]).toEqual(["b", undefined]);
  });

  it("is not offered by a browser without speech", () => {
    expect(canReadAloud()).toBe(true);
    vi.unstubAllGlobals();
    expect(canReadAloud()).toBe(false);
  });
});

describe("deviceVoice", () => {
  it("takes the language's own region first, then the voice the device prefers", () => {
    const [british, american, preferred] = [voice("en-GB"), voice("en_US"), voice("en-AU", { default: true })];
    expect(deviceVoice([british, american, preferred], "en")).toBe(preferred);
    const [taiwan, mainland] = [voice("zh-TW", { default: true }), voice("zh_CN")];
    expect(deviceVoice([taiwan, mainland], "zh-CN")).toBe(mainland);
    expect(deviceVoice([british], "fr")).toBeUndefined();
  });
});
