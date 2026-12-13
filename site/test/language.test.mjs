// The script that takes a visitor of an English page to their own language,
// run against a stand-in for the browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { LOCALES, matchLocale } from "../../web/src/i18n/locales.ts";
import { LANGS, local } from "../src/config.mjs";

const source = readFileSync(new URL("../client/language.js", import.meta.url), "utf8");
const pages = Object.fromEntries(LANGS.map((lang, i) => [lang, local(i === 0 ? "/" : `/${lang.toLowerCase()}/`)]));

/** Where a visitor ends up: the address the script went to, or undefined when it stayed. */
function visit({ languages, chosen, referrer = "", isStorageBlocked = false }) {
  let target;
  runInNewContext(source.replace("(PAGES)", `(${JSON.stringify(pages)})`), {
    navigator: { languages },
    document: { referrer },
    location: { origin: "https://nk-batman21.github.io", search: "?utm=x", hash: "#faq", replace: url => (target = url) },
    localStorage: { getItem: () => {
      if (isStorageBlocked) throw new Error("blocked");
      return chosen ?? null;
    } },
  });
  return target;
}

test("the site speaks the languages of the phone app", () => {
  assert.deepEqual(LANGS, [...LOCALES]);
});

test("a visitor goes to the language the phone app would pick for them", () => {
  for (const languages of [["en-US"], ["vi-VN", "en"], ["zh-CN"], ["zh-TW", "ja"], ["zh-Hant-HK"], ["ja-JP"], ["ko"], ["es-MX"], ["pt-PT"], ["de-AT"], ["fr-CA"], ["it-IT", "de"], ["sv-SE"], ["en-GB", "vi"]]) {
    const expected = matchLocale(languages);
    assert.equal(visit({ languages }), expected === "en" ? undefined : `${pages[expected]}?utm=x#faq`, languages.join());
  }
});

test("a language picked in the menu wins, English included", () => {
  assert.equal(visit({ languages: ["vi-VN"], chosen: "en" }), undefined);
  assert.equal(visit({ languages: ["en-US"], chosen: "ja" }), `${pages.ja}?utm=x#faq`);
  assert.equal(visit({ languages: ["en-US"], chosen: "xx" }), undefined);
});

test("someone already on the site is left where they went", () => {
  assert.equal(visit({ languages: ["vi-VN"], referrer: "https://nk-batman21.github.io/afar/vi/" }), undefined);
  assert.equal(visit({ languages: ["vi-VN"], isStorageBlocked: true }), `${pages.vi}?utm=x#faq`);
});
