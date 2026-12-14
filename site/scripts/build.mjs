// Builds the site into site/dist as static files for GitHub Pages.
//
//   pnpm --filter @afar/site build      builds site/dist
//   pnpm --filter @afar/site preview    builds, then serves it on http://127.0.0.1:4321/afar/
//   pnpm --filter @afar/site test       builds into a temporary folder and checks every page
//
// Copy lives in content/<lang>/; pictures in content/<lang>/pictures.mjs.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Assets } from "../src/assets.mjs";
import { absolute, INDEXNOW_KEY, LANGS, local, ORIGIN, PAGES, REPO } from "../src/config.mjs";
import { docsAnswer, docsCommand } from "../src/docs.mjs";
import { escapeHtml } from "../src/html.mjs";
import { layout } from "../src/layout.mjs";
import { screensFolder } from "../src/screens.mjs";
import { sections } from "../src/sections.mjs";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = resolve(SITE, "..");

// The home page has its own preview. Guides share one of the pictures they show.
const guidePictures = { phone: "thread", server: "server", accounts: "accountsDashboard", "api-key": "approve", "remote-control": "home", chrome: "chromeAtWork" };

const load = async (lang, name) => (await import(new URL(`../content/${lang}/${name}.mjs`, import.meta.url))).default;
const readText = (...parts) => readFileSync(join(...parts), "utf8");
/** Comments, indentation and line breaks out of the stylesheet that goes into every page. */
const minifyCss = css => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "").replace(/\s*([{};,>])\s*/g, "$1").replace(/:\s+/g, ":");

/** Comments and indentation out of a script that goes into every page. */
const minifyJs = js => js.replace(/^\s*\/\/.*\n/gm, "").replace(/\n\s*/g, "\n").trim();

/** The Afar mark (design/brand), its ink and teal turned into the page's colours. */
function brandMark() {
  return readText(ROOT, "design/brand/afar-mark.svg").trim()
    .replace(' role="img" aria-label="Afar"', ' class="mark" aria-hidden="true" focusable="false"')
    .replace("#1c1b19", "currentColor")
    .replace('fill="#0e7c6f"', 'class="stem"');
}

/** The sitemap, with each page's other languages. */
function sitemap(pages) {
  const entry = page => [
    "  <url>",
    `    <loc>${absolute(page.path)}</loc>`,
    `    <lastmod>${page.updated}</lastmod>`,
    ...page.alternates.map(({ lang, path }) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${absolute(path)}"/>`),
    "  </url>",
  ].join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pages.map(entry).join("\n")}\n</urlset>\n`;
}

/** Builds everything into `dist` and returns the pages. */
export async function build(dist) {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  // Files that must keep their names: what Google or Bing ask for to verify the site goes here.
  if (existsSync(join(SITE, "public"))) cpSync(join(SITE, "public"), dist, { recursive: true });

  const assets = new Assets(dist);
  const screens = screensFolder(SITE, REPO);
  /** The file behind a picture: one of the docs', a screen of the app, or the site's own. */
  const pictureFile = path => {
    if (path.startsWith("docs/")) return join(ROOT, path);
    return path.startsWith("screens/") ? join(screens, basename(path)) : join(SITE, path);
  };
  const social = assets.image(join(SITE, "media/social.png"));
  const sans = assets.font("Geist", "@fontsource-variable/geist", ["latin", "vietnamese"]);
  const mono = assets.font("Geist Mono", "@fontsource-variable/geist-mono", ["latin"]);
  const shared = {
    pages: PAGES,
    repo: REPO,
    mark: brandMark(),
    favicon: assets.copy("assets", join(ROOT, "design/brand/afar-favicon.svg")),
    touchIcon: assets.copy("assets", join(ROOT, "web/public/apple-touch-icon.png")),
    css: [...sans, ...mono].map(font => font.css).join("") + minifyCss(readText(SITE, "styles/site.css")),
    script: ["page.js", "viewer.js"].map(name => minifyJs(readText(SITE, "client", name))).join("\n"),
    languageScript: minifyJs(readText(SITE, "client/language.js")),
    verification: JSON.parse(readText(SITE, "verification.json")),
  };

  const content = {};
  for (const lang of LANGS) {
    content[lang] = { ui: await load(lang, "ui"), pictures: await load(lang, "pictures"), pages: {} };
    for (const name of PAGES) content[lang].pages[name] = { name, ...await load(lang, name) };
  }
  const languageNames = Object.fromEntries(LANGS.map(lang => [lang, content[lang].ui.language]));
  const alternates = name => [...LANGS.map(lang => ({ lang, path: content[lang].pages[name].path })), { lang: "x-default", path: content[LANGS[0]].pages[name].path }];

  const context = (lang, name) => {
    const { ui, pictures, pages } = content[lang];
    const file = path => assets.image(pictureFile(path));
    const preview = pictures[guidePictures[name]];
    const image = preview ? file(preview.light) : social;
    return {
      ...shared, lang, name, ui, languageNames,
      social: { ...image, url: ORIGIN + image.url, alt: preview ? preview.alt : ui.socialAlt },
      otherLocales: LANGS.filter(other => other !== lang).map(other => content[other].ui.ogLocale),
      preload: sans.filter(font => font.subset === "latin" || font.subset === (lang === "vi" ? "vietnamese" : "")).map(font => font.url),
      /** `page:<name>` is a page in this language, `/path` one on this site; anything else stays as it is. */
      href(url) {
        if (url.startsWith("page:")) {
          const [target, hash] = url.slice(5).split("#");
          return local(pages[target].path) + (hash ? `#${hash}` : "");
        }
        return url.startsWith("/") ? local(url) : url;
      },
      isPhone: picture => Boolean(pictures[picture]?.isPhone),
      picture(picture) {
        const entry = pictures[picture];
        if (!entry) throw new Error(`content/${lang}/pictures.mjs has no "${picture}"`);
        const { alt, isPhone, ...versions } = entry;
        return { alt, ...Object.fromEntries(Object.entries(versions).map(([key, path]) => [key, file(path)])) };
      },
      /** A FAQ section's questions: `docs` names one answered in the docs, `q` and `a` are the page's own. */
      questions: s => s.items.map(item => (item.docs ? { q: item.docs, a: docsAnswer(ROOT, lang, item.docs) } : { q: item.q, a: [item.a].flat() })),
    };
  };

  const write = (path, html) => {
    const target = join(dist, path.endsWith("/") ? `${path}index.html` : path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html);
  };

  const built = [];
  for (const lang of LANGS) {
    for (const name of PAGES) {
      const page = { ...content[lang].pages[name], alternates: alternates(name) };
      const ctx = context(lang, name);
      const body = page.sections.map(s => {
        const command = s.docsCommand ? { command: docsCommand(ROOT, ...s.docsCommand) } : {};
        return sections[s.type](ctx, { ...s, ...command });
      }).join("");
      write(page.path, layout(ctx, page, body));
      built.push({ ...page, lang });
    }
  }

  const { notFound } = content[LANGS[0]].ui;
  const ctx = context(LANGS[0], "404");
  write("/404.html", layout(ctx, { path: "/404.html", title: `${notFound.title} | Afar for Claude Code`, description: notFound.body, isHidden: true, alternates: [], sections: [] },
    `<section class="lost"><div class="wrap"><h1>${escapeHtml(notFound.title)}</h1><p class="lead">${escapeHtml(notFound.body)}</p><p class="actions"><a class="button" href="${local("/")}">${escapeHtml(notFound.home)}</a></p></div></section>`));
  const facts = JSON.parse(readText(SITE, "content/llms.json"));
  const guides = facts.sections.map(({ title, page, facts: statements }) => {
    const url = absolute(content[LANGS[0]].pages[page].path);
    return `- [${title}](${url}): ${statements.join(" ")}`;
  });
  write("/llms.txt", [`# ${facts.title}`, "", `> ${facts.summary}`, "", "## Guides", "", ...guides, ""].join("\n"));
  write("/sitemap.xml", sitemap(built));
  write(`/${INDEXNOW_KEY}.txt`, INDEXNOW_KEY);
  write("/robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${absolute("/sitemap.xml")}\n`);
  return built;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = join(SITE, "dist");
  const pages = await build(dist);
  console.log(`Built ${pages.length} pages into ${dist}`);
}
