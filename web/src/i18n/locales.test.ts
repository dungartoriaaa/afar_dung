import { describe, expect, it } from "vitest";

import { de } from "./de";
import { en, type MessageKey } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { ja } from "./ja";
import { ko } from "./ko";
import { LOCALE_NAMES, LOCALES, matchLocale, type Locale } from "./locales";
import { ptBR } from "./pt-BR";
import { vi } from "./vi";
import { zhCN } from "./zh-CN";

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, vi, "zh-CN": zhCN, ja, ko, es, "pt-BR": ptBR, de, fr };
const keys = Object.keys(en).sort();
const EM_DASH = String.fromCharCode(0x2014);
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe.each(LOCALES)("the %s strings", locale => {
  const dictionary = dictionaries[locale];

  it("have every English key and no other", () => {
    expect(Object.keys(dictionary).sort()).toEqual(keys);
  });

  it("keep every placeholder of the English string", () => {
    for (const key of keys as MessageKey[]) {
      expect({ key, placeholders: placeholders(dictionary[key]) }).toEqual({ key, placeholders: placeholders(en[key]) });
    }
  });

  it("hold no em dash and no blank string", () => {
    for (const [key, text] of Object.entries(dictionary)) {
      expect({ key, hasDash: text.includes(EM_DASH) }).toEqual({ key, hasDash: false });
      expect({ key, isBlank: text.trim() === "" }).toEqual({ key, isBlank: false });
    }
  });

  it("have a name in their own language", () => {
    expect(LOCALE_NAMES[locale]).toBeTruthy();
  });
});

describe("matchLocale", () => {
  it("takes the first preferred language Afar has", () => {
    expect(matchLocale(["vi-VN", "en-US"])).toBe("vi");
    expect(matchLocale(["sv-SE", "de-DE", "en"])).toBe("de");
    expect(matchLocale(["en-GB", "ja"])).toBe("en");
  });

  it("reads a region variant as its base language", () => {
    expect(matchLocale(["es-MX"])).toBe("es");
    expect(matchLocale(["fr-CA"])).toBe("fr");
    expect(matchLocale(["de-AT"])).toBe("de");
    expect(matchLocale(["ja-JP"])).toBe("ja");
    expect(matchLocale(["ko-KR"])).toBe("ko");
    expect(matchLocale(["EN_us"])).toBe("en");
  });

  it("gives Portuguese the Brazilian strings", () => {
    expect(matchLocale(["pt"])).toBe("pt-BR");
    expect(matchLocale(["pt-BR"])).toBe("pt-BR");
    expect(matchLocale(["pt-PT"])).toBe("pt-BR");
  });

  it("gives Simplified Chinese to zh-Hans, zh-CN, zh-SG and plain zh", () => {
    for (const tag of ["zh", "zh-CN", "zh-SG", "zh-Hans", "zh-Hans-CN", "zh-Hans-HK"]) expect(matchLocale([tag])).toBe("zh-CN");
  });

  it("passes over Traditional Chinese to the next preferred language", () => {
    for (const tag of ["zh-TW", "zh-HK", "zh-MO", "zh-Hant", "zh-Hant-TW"]) expect(matchLocale([tag])).toBe("en");
    expect(matchLocale(["zh-TW", "ja"])).toBe("ja");
  });

  it("falls back to English", () => {
    expect(matchLocale([])).toBe("en");
    expect(matchLocale(["sv", "nl-NL"])).toBe("en");
    expect(matchLocale([""])).toBe("en");
  });
});
