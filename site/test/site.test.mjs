// Builds the site into a temporary folder and checks every page the way a
// visitor, a search engine and GitHub Pages would meet it.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { build } from "../scripts/build.mjs";
import { imageSize } from "../src/assets.mjs";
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

test("titles carry the product name, including the hidden 404 page", () => {
  const hidden = readFileSync(fileOf("/404.html"), "utf8");
  for (const html of [...pages.map(page => page.html), hidden]) {
    assert.match(decode(one(html, /<title>([^<]+)<\/title>/g)), /\b(?:Afar for Claude Code|Afar, Claude Code remote control)\b/);
  }
  assert.match(hidden, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(hidden, /rel="canonical"|rel="alternate"|application\/ld\+json/);
});

function expectedAlternates(name) {
  const translations = pages.filter(page => page.name === name);
  return [...translations.map(page => [page.lang, absolute(page.path)]), ["x-default", absolute(translations.find(page => page.lang === "en").path)]];
}

test("pages name their canonical URL and every translation, including themselves", () => {
  for (const { name, path, html, lang, title, description } of pages) {
    assert.equal(one(html, /<html lang="([^"]+)"/g), lang);
    assert.equal(decode(one(html, /<title>([^<]+)<\/title>/g)), title);
    assert.equal(decode(one(html, /<meta name="description" content="([^"]+)"/g)), description);
    assert.equal(one(html, /<link rel="canonical" href="([^"]+)"/g), absolute(path));
    assert.equal(all(html, /<h1>/g).length, 1, path);
    const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(match => match.slice(1));
    assert.deepEqual(alternates, expectedAlternates(name), path);
    assert.doesNotMatch(html, /<meta name="robots"[^>]*noindex/);
  }
});

test("server guides name tmux, the pairing confirmation and the relay transport choices", async () => {
  for (const { lang, path, description, html } of pages.filter(page => page.name === "server")) {
    const messages = await import(`../../web/src/i18n/${lang}.ts`);
    const confirm = messages[lang.replace("-", "")]["pair.linkConfirm"];
    const text = decode(visible(html));
    assert.match(description, /\btmux\b/, path);
    assert.ok(text.includes(confirm), path);
    assert.match(text, /\bHTTP\b/, path);
    assert.match(text, /\bHTTPS\b/, path);
  }
});

test("guides keep the tested environment and feature limits in the static copy", () => {
  for (const { name, html, path, sections } of pages) {
    const text = decode(visible(one(html, /<main[^>]*>([\s\S]*?)<\/main>/g))).replace(/\s+/g, " ");
    if (name === "api-key") {
      for (const term of ["Linux", "2.1.346", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "Bedrock", "Foundry"]) {
        assert.ok(text.includes(term), `${path}: ${term}`);
      }
    }
    if (name === "phone") {
      const approvals = sections.find(section => section.type === "feature" && section.pictures.includes("approve"));
      assert.match(approvals.body.join(" "), /Claude Desktop/, path);
    }
    if (name === "remote-control") assert.ok(html.includes("https://code.claude.com/docs/en/remote-control#trusted-devices"), path);
    if (name === "chrome") assert.ok(text.includes("2.1.328") && text.includes("Edge") && text.includes("Brave"), path);
  }
});

test("social cards use each page's localized metadata and topic picture", () => {
  const pictures = new Map(LANGS.map(lang => [lang, new Set()]));
  for (const { name, path, html, lang, title, description } of pages) {
    const meta = key => decode(one(html, new RegExp(`<meta (?:property|name)="${key}" content="([^"]+)"`, "g")));
    assert.equal(meta("og:url"), absolute(path));
    for (const prefix of ["og", "twitter"]) {
      assert.equal(meta(`${prefix}:title`), title, path);
      assert.equal(meta(`${prefix}:description`), description, path);
    }
    const locale = meta("og:locale");
    const others = all(html, /<meta property="og:locale:alternate" content="([^"]+)"/g);
    const translations = pages.filter(page => page.name === name && page.lang !== lang);
    assert.deepEqual(others, translations.map(page => one(page.html, /<meta property="og:locale" content="([^"]+)"/g)), path);
    assert.ok(locale.replace("_", "-").startsWith(lang), path);
    const image = meta("og:image");
    pictures.get(lang).add(image);
    assert.ok(image.startsWith(absolute("/media/")), path);
    assert.equal(meta("twitter:image"), image, path);
    const { width, height } = imageSize(readFileSync(fileOf(new URL(image).pathname.slice(BASE.length))));
    assert.equal(meta("og:image:width"), String(width), path);
    assert.equal(meta("og:image:height"), String(height), path);
    assert.equal(meta("twitter:card"), width >= height ? "summary_large_image" : "summary", path);
    const alt = meta("og:image:alt");
    assert.ok(alt.length > 0, path);
    assert.equal(meta("twitter:image:alt"), alt, path);
    if (name !== "home") {
      const screen = all(html, /(<img [^>]+>)/g).find(tag => tag.includes(`src="${new URL(image).pathname}"`));
      assert.ok(screen, `${path}: the guide's preview is a picture from the page`);
      assert.equal(decode(one(screen, /alt="([^"]+)"/g)), alt, path);
    }
  }
  for (const [lang, images] of pictures) assert.equal(images.size, PAGES.length, lang);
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

test("structured data connects the site, application, localized page and its visible questions", () => {
  for (const { path, html, name, lang, title, description, updated } of pages) {
    const graph = JSON.parse(one(html, /<script type="application\/ld\+json">([\s\S]+?)<\/script>/g))["@graph"];
    const app = graph.find(node => node["@type"] === "SoftwareApplication");
    const site = graph.find(node => node["@type"] === "WebSite");
    assert.equal(app.name, "Afar for Claude Code");
    assert.equal(app.alternateName, "Afar");
    assert.equal(site.name, app.name);
    assert.equal(app.offers.price, "0");
    assert.equal(app.sameAs, REPO);
    assert.equal(site.url, absolute("/"));
    assert.deepEqual(site.inLanguage, LANGS);
    assert.ok(!/"(aggregateRating|review|interactionStatistic)"/.test(JSON.stringify(graph)), path);
    const faq = graph.find(node => node["@type"] === "FAQPage");
    assert.equal(faq.url, absolute(path));
    assert.equal(faq.name, title);
    assert.equal(faq.description, description);
    assert.equal(faq.image, one(html, /<meta property="og:image" content="([^"]+)"/g));
    assert.equal(faq.inLanguage, lang);
    assert.equal(faq.dateModified, updated);
    assert.equal(faq.isPartOf["@id"], site["@id"]);
    assert.equal(faq.about["@id"], app["@id"]);
    const breadcrumb = graph.find(node => node["@type"] === "BreadcrumbList");
    if (name === "home") assert.equal(breadcrumb, undefined, path);
    else {
      assert.equal(faq.breadcrumb["@id"], breadcrumb["@id"]);
      const home = pages.find(page => page.lang === lang && page.name === "home");
      assert.deepEqual(breadcrumb.itemListElement.map(item => [item.position, item.item]), [[1, absolute(home.path)], [2, absolute(path)]]);
      const [root, current] = breadcrumb.itemListElement;
      assert.equal(root.name, site.name);
      assert.equal(root.name, one(html, /<a class="brand"[^>]*aria-label="([^"]+)"/g));
      const nav = one(html, /<nav class="links"[^>]*>(.*?)<\/nav>/g);
      assert.equal(current.name, decode(one(nav, /<a [^>]*aria-current="page">([^<]+)<\/a>/g)));
    }
    const shown = decode(visible(html)).replace(/\s+/g, "");
    assert.equal(faq.mainEntity.length, all(html, /<details><summary><h3>/g).length, path);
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

test("the sitemap lists each canonical page, its editorial date and its translations", () => {
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  assert.deepEqual(all(sitemap, /<loc>([^<]+)<\/loc>/g).sort(), pages.map(page => absolute(page.path)).sort());
  for (const entry of all(sitemap, /<url>([\s\S]*?)<\/url>/g)) {
    const url = one(entry, /<loc>([^<]+)<\/loc>/g);
    const page = pages.find(page => absolute(page.path) === url);
    const date = one(entry, /<lastmod>([^<]+)<\/lastmod>/g);
    assert.equal(date, page.updated, url);
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/, url);
    assert.equal(new Date(date).toISOString().slice(0, 10), date, url);
    const alternates = [...entry.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)].map(match => match.slice(1));
    assert.deepEqual(alternates, expectedAlternates(page.name), url);
  }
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

test("the plain-text guide includes the evidence limits and links every English page", () => {
  const guide = readFileSync(fileOf("/llms.txt"), "utf8");
  assert.match(guide, /^# Afar for Claude Code\n\n> Afar for Claude Code:/);
  assert.deepEqual(all(guide, /\]\((https:\/\/[^)]+)\)/g).sort(),
    pages.filter(page => page.lang === "en").map(page => absolute(page.path)).sort());
  assert.match(guide, /2\.1\.346.*local test server/);
  assert.match(guide, /Bedrock.*Foundry.*outside the documented API-key test/);
  assert.match(guide, /Careful mode is optional and off by default/);
});
