// The page shell: head, header, footer. Every page is static HTML with its
// styles inside, so the first request is enough to draw it.
import { absolute, LANGS, local, REPO } from "./config.mjs";
import { escapeHtml, icon, join, plain } from "./html.mjs";

const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

/** What search engines read about Afar and about this page (schema.org). */
function structuredData(ctx, page) {
  const app = {
    "@type": "SoftwareApplication",
    "@id": absolute("/#afar"),
    name: "Afar",
    url: absolute("/"),
    description: plain(ctx.ui.about),
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Windows, macOS, Linux",
    softwareRequirements: "Claude Code 2.1.287 or newer",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    license: `${REPO}/blob/main/LICENSE`,
    sameAs: REPO,
    image: ctx.social.url,
  };
  const questions = page.sections.filter(s => s.type === "faq").flatMap(ctx.questions);
  const faq = questions.length > 0 && {
    "@type": "FAQPage",
    "@id": `${absolute(page.path)}#faq`,
    inLanguage: ctx.lang,
    about: { "@id": app["@id"] },
    mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a.map(plain).join("\n\n") } })),
  };
  return jsonLd({ "@context": "https://schema.org", "@graph": [app, faq].filter(Boolean) });
}

function head(ctx, page) {
  const { social, verification } = ctx;
  const url = absolute(page.path);
  return join(
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    languageScript(ctx, page),
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    page.isHidden
      ? '<meta name="robots" content="noindex">'
      : [
        `<link rel="canonical" href="${url}">`,
        page.alternates.map(({ lang, path }) => `<link rel="alternate" hreflang="${lang}" href="${absolute(path)}">`),
        `<meta property="og:url" content="${url}">`,
      ],
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Afar">',
    `<meta property="og:locale" content="${ctx.ui.ogLocale}">`,
    `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    `<meta property="og:image" content="${social.url}"><meta property="og:image:width" content="${social.width}"><meta property="og:image:height" content="${social.height}">`,
    `<meta property="og:image:alt" content="${escapeHtml(ctx.ui.socialAlt)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    verification.google && `<meta name="google-site-verification" content="${escapeHtml(verification.google)}">`,
    verification.bing && `<meta name="msvalidate.01" content="${escapeHtml(verification.bing)}">`,
    '<meta name="color-scheme" content="light dark">',
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f7f6f3"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#141413">',
    `<link rel="icon" href="${ctx.favicon}" type="image/svg+xml"><link rel="apple-touch-icon" href="${ctx.touchIcon}">`,
    ctx.preload.map(font => `<link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>`),
    `<style>${ctx.css}</style>`,
    !page.isHidden && structuredData(ctx, page),
  );
}

/** On an English page, the script that takes a visitor to their own language. */
function languageScript(ctx, page) {
  if (ctx.lang !== LANGS[0] || page.isHidden) return "";
  const pages = Object.fromEntries(page.alternates.filter(({ lang }) => lang !== "x-default").map(({ lang, path }) => [lang, local(path)]));
  return `<script>${ctx.languageScript.replace("PAGES", JSON.stringify(pages))}</script>`;
}

/** A button and the panel it opens; the browser closes it on Esc or a click outside. */
const menu = (id, className, label, button, panel) => join(
  `<button type="button" class="${className}" popovertarget="${id}" aria-label="${escapeHtml(label)}">${button}</button>`,
  `<nav id="${id}" class="panel" popover aria-label="${escapeHtml(label)}">${panel}</nav>`,
);

function header(ctx, page) {
  const links = ctx.pages.filter(name => name !== "home").map(name =>
    `<a href="${ctx.href(`page:${name}`)}"${name === ctx.name ? ' aria-current="page"' : ""}>${escapeHtml(ctx.ui.nav[name])}</a>`).join("");
  const languages = page.alternates.filter(({ lang }) => lang !== "x-default").map(({ lang, path }) =>
    `<a href="${ctx.href(path)}" hreflang="${lang}" lang="${lang}"${lang === ctx.lang ? ' aria-current="true"' : ""}>${escapeHtml(ctx.languageNames[lang])}</a>`).join("");
  return join(
    '<header class="site-header"><div class="wrap">',
    `<a class="brand" href="${ctx.href("page:home")}" aria-label="Afar">${ctx.mark}<span aria-hidden="true">afar</span></a>`,
    `<nav class="links" aria-label="${escapeHtml(ctx.ui.nav.label)}">${links}</nav>`,
    languages && menu("languages", "language", `${ctx.ui.nav.language}: ${ctx.ui.language}`, `${icon("globe")}<span aria-hidden="true">${escapeHtml(ctx.ui.language)}</span>`, languages),
    `<a href="${REPO}" aria-label="GitHub">${icon("github-logo")}</a>`,
    menu("pages", "more-pages", ctx.ui.nav.label, icon("list"), links),
    "</div></header>",
  );
}

function footer(ctx) {
  const { footer: copy } = ctx.ui;
  return join(
    '<footer class="site-footer"><div class="wrap">',
    `<p>${escapeHtml(copy.license)}<br>${escapeHtml(copy.independent)}</p>`,
    `<nav aria-label="${escapeHtml(copy.label)}">${copy.links.map(({ label, href }) => `<a href="${ctx.href(href)}">${escapeHtml(label)}</a>`).join("")}</nav>`,
    "</div></footer>",
  );
}

/** Where client/viewer.js shows a picture whole. */
function viewer(ctx) {
  const { label, enlarge, close } = ctx.ui.viewer;
  return join(
    `<dialog class="viewer" aria-label="${escapeHtml(label)}"><div class="stage" tabindex="-1" autofocus></div><div class="bar">`,
    `<button type="button" class="enlarge" aria-pressed="false" aria-label="${escapeHtml(enlarge)}">${icon("magnifying-glass-plus")}${icon("magnifying-glass-minus")}</button>`,
    `<button type="button" class="close" aria-label="${escapeHtml(close)}">${icon("x")}</button>`,
    "</div></dialog>",
  );
}

export function layout(ctx, page, body) {
  return join(
    `<!doctype html>\n<html lang="${ctx.lang}"><head>`, head(ctx, page), "</head><body>",
    `<a class="skip" href="#main">${escapeHtml(ctx.ui.skip)}</a>`,
    header(ctx, page), `<main id="main">${body}</main>`, footer(ctx), viewer(ctx),
    `<script type="module">${ctx.script}</script>`,
    "</body></html>\n",
  );
}
