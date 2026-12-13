// What every page shares: where the site lives and the languages it has.

export const ORIGIN = "https://nk-batman21.github.io";
/** GitHub Pages serves a project's site under the repository's name. */
export const BASE = "/afar";
export const REPO = "https://github.com/nk-batman21/afar";

/** The languages of the phone app (web/src/i18n/locales.ts). The first is the default, served at the root; the others under /<code>/. */
export const LANGS = ["en", "vi", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr"];

/** The pages, in the order the navigation shows them. Each has content/<lang>/<name>.mjs. */
export const PAGES = ["home", "phone", "server", "remote-control", "chrome"];

export const absolute = path => ORIGIN + BASE + path;
export const local = path => BASE + path;
