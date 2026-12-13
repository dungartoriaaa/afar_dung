// The languages Afar speaks, and which one fits a device. No DOM here: the service worker reads it too.
export const LOCALES = ["en", "vi", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr"] as const;

export type Locale = (typeof LOCALES)[number];

/** Each language named in itself, as the language list shows it. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  vi: "Tiếng Việt",
  "zh-CN": "简体中文",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  de: "Deutsch",
  fr: "Français",
};

export function isLocale(value: unknown): value is Locale {
  return LOCALES.includes(value as Locale);
}

/** The first of the device's preferred languages Afar has, else English. */
export function matchLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const match = matchTag(tag);
    if (match) return match;
  }
  return "en";
}

// "es-MX" reads Spanish, "pt-PT" the Brazilian strings. Traditional Chinese
// is left to the next preferred language rather than shown in Simplified.
function matchTag(tag: string): Locale | undefined {
  const [language, ...subtags] = tag.toLowerCase().split(/[-_]/);
  if (language === "zh") return isTraditional(subtags) ? undefined : "zh-CN";
  if (language === "pt") return "pt-BR";
  return LOCALES.find(locale => locale === language);
}

function isTraditional(subtags: string[]): boolean {
  if (subtags.includes("hans")) return false;
  return subtags.some(subtag => ["hant", "tw", "hk", "mo"].includes(subtag));
}
