import { batch, createSignal } from "solid-js";
import { en, type MessageKey } from "./en";
import { isLocale, matchLocale, type Locale } from "./locales";

export type { Locale } from "./locales";
/** A language the person picked, or "auto" to follow the phone's. */
export type LocaleChoice = Locale | "auto";

type Dictionary = Record<MessageKey, string>;
// English ships with the app; every other language loads only for people who read it.
const dictionaries: Partial<Record<Locale, Dictionary>> = { en };
const loaders: Record<Locale, () => Promise<Dictionary>> = {
  en: async () => en,
  vi: async () => (await import("./vi")).vi,
  "zh-CN": async () => (await import("./zh-CN")).zhCN,
  ja: async () => (await import("./ja")).ja,
  ko: async () => (await import("./ko")).ko,
  es: async () => (await import("./es")).es,
  "pt-BR": async () => (await import("./pt-BR")).ptBR,
  de: async () => (await import("./de")).de,
  fr: async () => (await import("./fr")).fr,
};
// Holds a picked language; no entry means Automatic.
const STORAGE_KEY = "afar.locale";

function savedChoice(): LocaleChoice {
  const saved = localStorage.getItem(STORAGE_KEY);
  return isLocale(saved) ? saved : "auto";
}

/** The phone's language, as far as Afar has it: what Automatic gives. */
export function deviceLocale(): Locale {
  return matchLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

const resolve = (choice: LocaleChoice): Locale => (choice === "auto" ? deviceLocale() : choice);

const [localeChoice, setChoiceSignal] = createSignal<LocaleChoice>(savedChoice());
const [locale, setLocaleSignal] = createSignal<Locale>(resolve(localeChoice()));

export { locale, localeChoice };

/** Fetches a language's strings once; the app awaits the current one before its first paint. */
export async function loadLocale(next: Locale = locale()): Promise<void> {
  dictionaries[next] ??= await loaders[next]();
}

export async function setLocale(next: LocaleChoice): Promise<void> {
  const resolved = resolve(next);
  await loadLocale(resolved);
  if (next === "auto") localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, next);
  document.documentElement.lang = resolved;
  batch(() => {
    setChoiceSignal(next);
    setLocaleSignal(resolved);
  });
}

/** Looks up a string and fills {name} placeholders. Reactive: re-reads the locale. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const template = (dictionaries[locale()] ?? en)[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

export function timeAgo(at: number, now = Date.now()): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return t("time.now");
  if (minutes < 60) return t("time.min", { n: minutes });
  // Past two days, hours stop meaning much ("255 h ago").
  if (minutes < 48 * 60) return t("time.hour", { n: Math.round(minutes / 60) });
  return t("time.day", { n: Math.round(minutes / 1440) });
}

/** "Today", "Yesterday", else the weekday and date: the heading of a day's sessions. */
export function dayLabel(at: number, now = Date.now()): string {
  const day = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return t("time.today");
  if (days === 1) return t("time.yesterday");
  return new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" }).format(at);
}

/** `Intl.DurationFormat`, where the browser has it (Safari 16.4, Chrome 129). */
type DurationFormat = new (locale: string, options: { style: "narrow" }) => { format(duration: { minutes?: number; seconds: number }): string };

/**
 * Formatters by language, made once: making one costs far more than using it,
 * and a long thread names a time or a duration on every row.
 */
const formatters = new Map<string, { format(value: never): string }>();
function formatter<F extends { format(value: never): string }>(kind: string, make: (language: string) => F): F {
  const key = `${kind}|${locale()}`;
  let made = formatters.get(key);
  if (!made) formatters.set(key, (made = make(locale())));
  return made as F;
}

/** "3m 46s" in the person's language: how long a turn worked. */
export function duration(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const Format = (Intl as { DurationFormat?: DurationFormat }).DurationFormat;
  if (Format) return formatter("duration", language => new Format(language, { style: "narrow" })).format(minutes ? { minutes, seconds } : { seconds });
  return minutes ? t("time.minutesSeconds", { minutes, seconds: String(seconds).padStart(2, "0") }) : t("time.seconds", { seconds });
}

export function clockTime(at: number): string {
  return formatter("clock", language => new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" })).format(at);
}

/** The clock time, with its day in front when that is not today: "Yesterday 18:52". */
export function sinceTime(at: number, now = Date.now()): string {
  const isToday = new Date(at).setHours(0, 0, 0, 0) === new Date(now).setHours(0, 0, 0, 0);
  return isToday ? clockTime(at) : `${dayLabel(at, now)} ${clockTime(at)}`;
}

/**
 * When a plan window resets, as Claude's usage page says it: "today 14:30",
 * the weekday in the week ahead ("Wednesday 12:00"), else the date unless a
 * stopped thread asks for the weekday.
 */
export function resetDay(at: number, now = Date.now(), later: "date" | "weekday" = "date"): string {
  const day = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((day(at) - day(now)) / 86_400_000);
  if (days <= 0) return t("usage.today", { time: clockTime(at) });
  const date = days < 7 || later === "weekday"
    ? formatter("weekday", language => new Intl.DateTimeFormat(language, { weekday: "long" })).format(at)
    : formatter("date", language => new Intl.DateTimeFormat(language, { day: "numeric", month: "short" })).format(at);
  return `${date} ${clockTime(at)}`;
}
