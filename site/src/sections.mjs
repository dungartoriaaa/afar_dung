// The building blocks of a page. Each takes its copy from content/<lang>/ and
// `ctx`, which knows the language, the pictures and the links.
import { escapeHtml, icon, inline, join } from "./html.mjs";

const text = (ctx, value) => inline(value, ctx.href);
const paragraphs = (ctx, list) => [list].flat().map(p => `<p>${text(ctx, p)}</p>`).join("");

/** One line of shell. A short word never breaks inside, so a name with a hyphen stays whole. */
const commandLine = line => line.split(/( +)/).map(word => (word.length > 1 && word.length <= 24 ? `<span class="word">${escapeHtml(word)}</span>` : escapeHtml(word))).join("");

/** A command or a few lines of shell, with a copy button for browsers that run the script. */
function code(ctx, source, { canCopy = true } = {}) {
  const { copy, copied } = ctx.ui.code;
  return join(
    // The line break sits inside each line, so copying keeps it and the block adds no blank line.
    '<div class="code"><pre><code>', source.split("\n").map((line, i, all) => `<span class="line">${commandLine(line)}${i < all.length - 1 ? "\n" : ""}</span>`), "</code></pre>",
    canCopy && `<button type="button" class="copy" data-label="${escapeHtml(copy)}" data-done="${escapeHtml(copied)}" hidden>${icon("copy")}${icon("check")}<span>${escapeHtml(copy)}</span></button>`,
    "</div>",
  );
}

/** A picture that follows the browser's light or dark theme when it has both, with its own crop for phones when it has one. A tap opens it whole (client/viewer.js); a wide one says so on touch screens. */
function picture(ctx, name, { eager = false, isWide = false, sizes } = {}) {
  const { light, dark, large, narrow, narrowDark, alt } = ctx.picture(name);
  const whole = large ?? light;
  const source = (image, media) => image && `<source media="${media}" srcset="${image.url}" width="${image.width}" height="${image.height}">`;
  const load = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  const srcset = large ? ` srcset="${light.url} ${light.width}w, ${large.url} ${large.width}w" sizes="${sizes}"` : "";
  return join(
    `<a class="picture" href="${whole.url}"${dark ? ` data-dark="${dark.url}"` : ""} data-width="${whole.width}" data-height="${whole.height}">`,
    "<picture>",
    source(narrowDark, "(max-width: 480px) and (prefers-color-scheme: dark)"),
    source(narrow, "(max-width: 480px)"),
    source(dark, "(prefers-color-scheme: dark)"),
    `<img src="${light.url}"${srcset} width="${light.width}" height="${light.height}" alt="${escapeHtml(alt)}" ${load} decoding="async">`,
    "</picture>", isWide && icon("arrows-out"), "</a>",
  );
}

const phone = (ctx, name, options) => `<div class="phone">${picture(ctx, name, options)}</div>`;

/** Names such as Claude Code stay on one line of a big title. */
const keepTogether = (ctx, title) => ctx.ui.keepTogether.reduce((text, name) => text.replaceAll(name, name.replaceAll(" ", "\u00a0")), title);

/** A page's title. One made of two sentences starts the second on its own line where there is room. */
function pageTitle(ctx, title) {
  const [, first, space, second] = /^(.+?[.。])(\s*)(.+)$/u.exec(keepTogether(ctx, title)) ?? [];
  if (!second) return `<h1>${escapeHtml(keepTogether(ctx, title))}</h1>`;
  return `<h1><span class="sentence">${escapeHtml(first)}</span>${space}<span class="sentence">${escapeHtml(second)}</span></h1>`;
}

/** The pictures beside a page's title. */
const VISUALS = {
  desk: (ctx, { desktop, phone: name }) => join('<div class="desk"><div class="window">', picture(ctx, desktop, { eager: true, isWide: true }), "</div>", phone(ctx, name, { eager: true }), "</div>"),
  pair: (ctx, { phones }) => join('<div class="pair">', phones.map((name, i) => phone(ctx, name, { eager: i === 0 })), "</div>"),
  shell: (ctx, { command, phone: name }) => join('<div class="shell">', code(ctx, command, { canCopy: false }), phone(ctx, name, { eager: true }), "</div>"),
};

function hero(ctx, s) {
  const { install, github } = ctx.ui.actions;
  return join(
    `<section class="hero hero-${s.visual.kind}"><div class="wrap">`,
    '<div class="hero-copy">',
    pageTitle(ctx, s.title),
    `<p class="lead">${text(ctx, s.lead)}</p>`,
    '<p class="actions">',
    `<a class="button" href="#install">${escapeHtml(install)}</a>`,
    `<a class="button quiet" href="${ctx.repo}">${icon("github-logo")}${escapeHtml(github)}</a>`,
    "</p></div>",
    s.visual.kind === "wide"
      ? `<figure class="wide">${picture(ctx, s.visual.name, { eager: true, isWide: true, sizes: "(min-width: 1240px) 1160px, 94vw" })}</figure>`
      : VISUALS[s.visual.kind](ctx, s.visual),
    "</div></section>",
  );
}

/** The two commands, then what to do once they ran. */
function install(ctx, s) {
  const copy = ctx.ui.install;
  return join(
    '<section class="install" id="install"><div class="wrap">',
    '<div class="install-top"><div>',
    `<h2>${escapeHtml(s.title ?? copy.title)}</h2>`,
    paragraphs(ctx, s.lead ?? copy.lead),
    "</div>", code(ctx, copy.command), "</div>",
    `<ol class="steps">${(s.steps ?? copy.steps).map(step => `<li><h3>${text(ctx, step.title)}</h3><p>${text(ctx, step.body)}</p></li>`).join("")}</ol>`,
    `<p class="note">${text(ctx, s.note ?? copy.note)}</p>`,
    "</div></section>",
  );
}

/** Phone screens in a row; the row scrolls sideways on a small screen. */
function gallery(ctx, s) {
  return join(
    '<section class="gallery"><div class="wrap">',
    `<h2>${escapeHtml(s.title)}</h2>`,
    `<ul class="shots" tabindex="0" aria-label="${escapeHtml(s.title)}">`,
    s.items.map(item => `<li>${phone(ctx, item.picture)}<h3>${escapeHtml(item.title)}</h3><p>${text(ctx, item.body)}</p></li>`),
    "</ul>",
    s.more && `<p class="more">${text(ctx, s.more)}</p>`,
    "</div></section>",
  );
}

/** One wide picture with its points underneath. */
function showcase(ctx, s) {
  return join(
    '<section class="showcase"><div class="wrap">',
    `<div class="intro"><h2>${escapeHtml(s.title)}</h2>${paragraphs(ctx, s.body)}</div>`,
    `<figure class="wide">${picture(ctx, s.picture, { isWide: true, sizes: "(min-width: 1240px) 1160px, 94vw" })}</figure>`,
    `<ul class="points">${s.points.map(p => `<li>${icon(p.icon)}<div><h3>${escapeHtml(p.title)}</h3><p>${text(ctx, p.body)}</p></div></li>`).join("")}</ul>`,
    s.more && `<p class="more">${text(ctx, s.more)}</p>`,
    "</div></section>",
  );
}

/** A heading on the left, reading text on the right; optional list, command and picture. */
function prose(ctx, s) {
  return join(
    `<section class="prose"${s.id ? ` id="${s.id}"` : ""}><div class="wrap split">`,
    `<h2>${escapeHtml(s.title)}</h2>`,
    '<div class="text">',
    s.body && paragraphs(ctx, s.body),
    s.command && code(ctx, s.command),
    s.list && `<ul>${s.list.map(item => `<li>${text(ctx, item)}</li>`).join("")}</ul>`,
    s.steps && `<ol>${s.steps.map(item => `<li>${text(ctx, item)}</li>`).join("")}</ol>`,
    s.after && paragraphs(ctx, s.after),
    "</div></div></section>",
  );
}

/** Short named facts in columns, as many as fill the last row. */
function facts(ctx, s) {
  return join(
    '<section class="facts"><div class="wrap">',
    `<h2>${escapeHtml(s.title)}</h2>`,
    s.body && `<div class="intro">${paragraphs(ctx, s.body)}</div>`,
    `<dl class="${s.items.length % 3 ? "by-two" : "by-three"}">${s.items.map(item => `<div><dt>${escapeHtml(item.title)}</dt><dd>${text(ctx, item.body)}</dd></div>`).join("")}</dl>`,
    "</div></section>",
  );
}

/** A picture beside its explanation. */
function feature(ctx, s) {
  return join(
    '<section class="feature"><div class="wrap">',
    `<div class="text"><h2>${escapeHtml(s.title)}</h2>${paragraphs(ctx, s.body)}${s.list ? `<ul>${s.list.map(item => `<li>${text(ctx, item)}</li>`).join("")}</ul>` : ""}</div>`,
    `<div class="feature-shots">${s.pictures.map(name => (ctx.isPhone(name) ? phone(ctx, name) : `<div class="card-shot">${picture(ctx, name)}</div>`)).join("")}</div>`,
    "</div></section>",
  );
}

/** Which of the two to pick, side by side. */
function verdict(ctx, s) {
  return join(
    '<section class="verdict"><div class="wrap">',
    `<h2>${escapeHtml(s.title)}</h2>`,
    '<div class="sides">',
    s.sides.map(side => `<div><h3>${escapeHtml(side.title)}</h3><ul>${side.items.map(item => `<li>${text(ctx, item)}</li>`).join("")}</ul></div>`),
    "</div></div></section>",
  );
}

/** Two products row by row. `[topic, Afar, the other]`; sources are links inside the cells. */
function compare(ctx, s) {
  const [corner, ...heads] = s.head;
  return join(
    '<section class="compare"><div class="wrap">',
    `<h2>${escapeHtml(s.title)}</h2>`,
    `<div class="intro">${paragraphs(ctx, s.body)}</div>`,
    "<table><thead><tr>",
    `<th scope="col">${escapeHtml(corner)}</th>`,
    heads.map(head => `<th scope="col">${escapeHtml(head)}</th>`),
    "</tr></thead><tbody>",
    s.rows.map(([topic, ...cells]) => `<tr><th scope="row">${escapeHtml(topic)}</th>${cells.map((cell, i) => `<td data-label="${escapeHtml(heads[i])}">${text(ctx, cell)}</td>`).join("")}</tr>`),
    "</tbody></table></div></section>",
  );
}

/** Phone, relay, computer: who holds the keys and what the one in the middle sees. */
function path(ctx, s) {
  const node = (name, item) => `<li>${icon(name)}<h3>${escapeHtml(item.title)}</h3><p>${text(ctx, item.body)}</p></li>`;
  return join(
    '<section class="path"><div class="wrap">',
    `<div class="intro"><h2>${escapeHtml(s.title)}</h2>${paragraphs(ctx, s.body)}</div>`,
    `<ul class="nodes">${node("device-mobile", s.phone)}${node("arrows-left-right", s.relay)}${node("laptop", s.computer)}</ul>`,
    s.after && `<div class="after">${paragraphs(ctx, s.after)}</div>`,
    "</div></section>",
  );
}

/** Links to the other pages, each said as the reader's own case. */
function guides(ctx, s) {
  const pages = ctx.pages.filter(name => name !== "home" && name !== ctx.name);
  return join(
    '<section class="guides"><div class="wrap">',
    `<h2>${escapeHtml(s.title ?? ctx.ui.guides.title)}</h2>`,
    "<ul>",
    pages.map(name => `<li><a href="${ctx.href(`page:${name}`)}"><span>${escapeHtml(ctx.ui.guides.items[name])}</span>${icon("arrow-right")}</a></li>`),
    "</ul></div></section>",
  );
}

function faq(ctx, s) {
  return join(
    '<section class="faq" id="faq"><div class="wrap split">',
    `<h2>${escapeHtml(ctx.ui.faq.title)}</h2>`,
    '<div class="questions">',
    ctx.questions(s).map(({ q, a }) => `<details><summary><h3>${escapeHtml(q)}</h3>${icon("caret-down")}</summary><div class="answer">${paragraphs(ctx, a)}</div></details>`),
    `<p class="more">${text(ctx, ctx.ui.faq.more)}</p>`,
    "</div></div></section>",
  );
}

export const sections = { hero, install, gallery, showcase, prose, facts, feature, verdict, compare, path, guides, faq };
