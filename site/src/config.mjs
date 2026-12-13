// What every page shares: where the site lives and the languages it has.

export const ORIGIN = "https://nk-batman21.github.io";
/** GitHub Pages serves a project's site under the repository's name. */
export const BASE = "/afar";
export const REPO = "https://github.com/nk-batman21/afar";

/** Public by design: search engines compare it with the file of this name on the site before they take a list of changed pages (indexnow.org). */
export const INDEXNOW_KEY = "12d76f5d83c9b7f2cea99854fa0f8355";

/** The languages of the phone app (web/src/i18n/locales.ts). The first is the default, served at the root; the others under /<code>/. */
export const LANGS = ["en", "vi", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr"];

/** The pages, in the order the navigation shows them. Each has content/<lang>/<name>.mjs. */
export const PAGES = ["home", "phone", "server", "accounts", "api-key", "remote-control", "chrome"];

export const absolute = path => ORIGIN + BASE + path;
export const local = path => BASE + path;
