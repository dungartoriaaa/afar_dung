// Builds the site into a temporary folder and checks every page the way a
// visitor, a search engine and GitHub Pages would meet it.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { build } from "../scripts/build.mjs";
import { absolute, BASE, LANGS, ORIGIN, PAGES, REPO } from "../src/config.mjs";
import { inline, plain } from "../src/html.mjs";

const ROOT = join(import.meta.dirname, "../..");
const dist = mkdtempSync(join(tmpdir(), "afar-site-"));
let pages;

const fileOf = path => join(dist, path.endsWith("/") ? `${path}index.html` : path);
const all = (html, pattern) => [...html.matchAll(pattern)].map(match => match[1]);
const one = (html, pattern) => {
  const found = all(html, pattern);
  assert.equal(found.length, 1, `${pattern} found ${found.length} times`);
  return found[0];
};
const visible = html => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ");
/** Chinese, Japanese and Korean letters take the room of two. */
const width = text => text.replace(/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/g, "xx").length;
const decode = text => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

before(async () => {
  pages = (await build(dist)).map(page => ({ ...page, html: readFileSync(fileOf(page.path), "utf8") }));
});
after(() => rmSync(dist, { recursive: true, force: true }));

test("every page exists in every language", () => {
  assert.equal(pages.length, LANGS.length * PAGES.length);
});

test("titles and descriptions are unique and fit a search result", () => {
  for (const field of ["title", "description"]) assert.equal(new Set(pages.map(page => page[field])).size, pages.length, field);
  for (const { path, title, description } of pages) {
    assert.ok(width(title) <= 62, `${path} title is ${width(title)} wide`);
    assert.ok(width(description) >= 110 && width(description) <= 160, `${path} description is ${width(description)} wide`);
  }
});

test("each page names itself, its other languages and its picture", () => {
  for (const { path, html, lang, title, alternates } of pages) {
    assert.equal(one(html, /<html lang="([^"]+)"/g), lang);
    assert.equal(decode(one(html, /<title>([^<]+)<\/title>/g)), title);
    assert.equal(one(html, /<link rel="canonical" href="([^"]+)"/g), absolute(path));
    assert.equal(all(html, /<h1>/g).length, 1, path);
    for (const other of alternates) {
      assert.ok(html.includes(`hreflang="${other.lang}" href="${absolute(other.path)}"`), `${path} to ${other.lang}`);
      const back = pages.find(page => page.path === other.path);
      assert.ok(back.alternates.some(page => page.path === path), `${other.path} does not point back to ${path}`);
    }
    const social = one(html, /<meta property="og:image" content="([^"]+)"/g);
    assert.ok(existsSync(join(dist, social.slice((ORIGIN + BASE).length))), social);
  }
});

test("links, pictures, fonts and anchors lead somewhere", () => {
  for (const { path, html } of [...pages, { path: "/404.html", html: readFileSync(fileOf("/404.html"), "utf8") }]) {
    const targets = [...all(html, /(?:href|src)="([^"]+)"/g), ...all(html, /data-dark="([^"]+)"/g), ...all(html, /srcset="([^"]+)"/g).flatMap(set => set.split(", ").map(entry => entry.split(" ")[0])), ...all(html, /url\(([^)"]+)\)/g)];
    for (const target of targets) {
      const [address, hash] = target.replace(ORIGIN + BASE, BASE).split("#");
      if (address.startsWith("http")) continue;
      assert.ok(address === "" || address.startsWith(`${BASE}/`), `${path} has ${target}`);
      const file = address === "" ? fileOf(path) : fileOf(address.slice(BASE.length));
      assert.ok(existsSync(file), `${path} links to ${target}`);
      if (hash) assert.ok(readFileSync(file, "utf8").includes(`id="${hash}"`), `${path} links to #${hash}`);
    }
  }
});

test("only the English pages send a visitor to their own language, with every language at hand", () => {
  for (const { path, html, lang } of pages) {
    assert.equal(html.includes("location.replace("), lang === "en", path);
    const offered = all(one(html, /<nav id="languages"[^>]*>([\s\S]*?)<\/nav>/g), /hreflang="([^"]+)"/g);
    assert.deepEqual(offered, LANGS, path);
  }
});

test("links into this repository name files that exist, and links out stay on known sites", () => {
  for (const { path, html } of pages) {
    for (const url of all(html, /href="(https?:[^"]+)"/g)) {
      if (url.startsWith(`${REPO}/blob/main/`)) assert.ok(existsSync(join(ROOT, decodeURI(url.slice(`${REPO}/blob/main/`.length).split("#")[0]))), `${path} links to ${url}`);
      else assert.match(url, /^https:\/\/(github\.com\/nk-batman21\/afar(\/|$)|code\.claude\.com\/docs\/|nk-batman21\.github\.io\/afar\/)/, path);
    }
  }
});

test("pictures have a size and words for people who cannot see them", () => {
  for (const { path, html } of pages) {
    for (const image of all(html, /(<img [^>]+>)/g)) {
      assert.match(image, / width="\d+" height="\d+" /, path);
      assert.ok(/alt="([^"]{20,})"/.test(image), `${path}: ${image}`);
    }
  }
});

test("every picture opens whole, with and without the script", () => {
  for (const { path, html } of pages) {
    const body = one(html, /<main id="main">([\s\S]*)<\/main>/g);
    assert.equal(all(body, /<a class="picture" href="([^"]+)"[^>]*><picture>/g).length, all(body, /(<img )/g).length, path);
    assert.equal(all(html, /(<dialog class="viewer")/g).length, 1, path);
  }
});

test("structured data repeats what the page shows, without ratings", () => {
  for (const { path, html } of pages) {
    const graph = JSON.parse(one(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/g))["@graph"];
    const app = graph.find(node => node["@type"] === "SoftwareApplication");
    assert.equal(app.offers.price, "0");
    assert.ok(!/"(aggregateRating|review|interactionStatistic)"/.test(JSON.stringify(graph)), path);
    const faq = graph.find(node => node["@type"] === "FAQPage");
    const shown = decode(visible(html)).replace(/\s+/g, "");
    for (const question of faq.mainEntity) {
      assert.ok(shown.includes(question.name.replace(/\s+/g, "")), `${path}: ${question.name}`);
      assert.ok(shown.includes(question.acceptedAnswer.text.replace(/\s+/g, "")), `${path}: the answer to ${question.name}`);
    }
  }
});

test("no long dashes in what people read", () => {
  for (const { path, html } of pages) assert.doesNotMatch(visible(html).concat(...all(html, /(?:alt|content|aria-label)="([^"]+)"/g)), /[\u2013\u2014]/, path);
});

test("every claim about Claude's own tools in a comparison has a source", () => {
  for (const page of pages) {
    for (const section of page.sections.filter(s => s.type === "compare")) {
      for (const [topic, , theirs] of section.rows) assert.match(theirs, /\]\(https:\/\/code\.claude\.com\/docs\//, `${page.path}: ${topic}`);
    }
  }
});

test("the sitemap lists every page and robots.txt points at it", () => {
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  assert.deepEqual(all(sitemap, /<loc>([^<]+)<\/loc>/g).sort(), pages.map(page => absolute(page.path)).sort());
  assert.ok(readFileSync(join(dist, "robots.txt"), "utf8").includes(`Sitemap: ${absolute("/sitemap.xml")}`));
});

test("pages stay light", () => {
  for (const { path, html } of pages) assert.ok(Buffer.byteLength(html) < 70_000, `${path} is ${Buffer.byteLength(html)} bytes`);
  assert.ok(readdirSync(join(dist, "fonts")).length <= 3);
});

describe("inline markdown", () => {
  test("keeps code inside a link and escapes the rest", () => {
    assert.equal(inline("Use [`a < b`](/x) & **go**", url => `/afar${url}`), 'Use <a href="/afar/x"><code>a &lt; b</code></a> &amp; <strong>go</strong>');
  });
  test("plain text drops the marks", () => {
    assert.equal(plain("Use [`x`](/y) and **z**"), "Use x and z");
  });
});
