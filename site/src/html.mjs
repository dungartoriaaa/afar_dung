// Small HTML helpers shared by the templates.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const escapeHtml = value =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Joins template pieces, skipping empty ones, so conditionals read cleanly. */
export const join = (...parts) => parts.flat(Infinity).filter(part => part || part === 0).join("");

const icons = new Map();

/** A Phosphor icon (regular weight) as inline SVG, hidden from screen readers. */
export function icon(name) {
  if (!icons.has(name)) icons.set(name, readFileSync(require.resolve(`@phosphor-icons/core/assets/regular/${name}.svg`), "utf8").trim());
  return icons.get(name).replace("<svg ", '<svg class="icon" aria-hidden="true" focusable="false" ');
}

/**
 * The inline part of markdown the copy uses: `code`, **bold** and [links](url).
 * `href` turns a link's target into the page's URL.
 */
export function inline(text, href = url => url) {
  return String(text)
    .split(/(\[[^\]]+\]\([^)\s]+\)|`[^`]+`)/)
    .map(part => {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      if (link) return `<a href="${escapeHtml(href(link[2]))}">${inline(link[1])}</a>`;
      if (/^`[^`]+`$/.test(part)) return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      return escapeHtml(part).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    })
    .join("");
}

/** The same text with the marks taken out, for structured data. */
export const plain = text => String(text).replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
