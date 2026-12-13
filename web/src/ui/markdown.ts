import { Marked, type Tokens } from "marked";

import { locale, t } from "../i18n";
import { icons } from "./icons";
import { isPath } from "./thread/copy-text";

// Claude's text can carry anything a web page or a file put in front of it, so
// the phone renders markdown with raw HTML escaped, links limited to http(s)
// and mailto, and no remote images (a remote image would phone home).

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const SAFE_LINK = /^(https?:|mailto:)/i;

/** A table column whose cells are all at most this many characters keeps each cell on one line. */
const SHORT_CELL = 20;

/** The copy button in a code block's header; the thread copies the block's text when it is pressed (Prose). */
const copyButton = () =>
  `<button type="button" class="md-copy" data-copy aria-label="${escapeHtml(t("thread.copy"))}">` +
  `<span class="icon" aria-hidden="true">${icons.copy}</span></button>`;

const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(text);
    },
    link({ href, tokens }: Tokens.Link) {
      const label = this.parser.parseInline(tokens);
      if (!SAFE_LINK.test(href)) return label;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
    },
    code({ text, lang, escaped }: Tokens.Code) {
      const language = (lang ?? "").trim().match(/^\S*/)?.[0];
      const body = (escaped ? text : escapeHtml(text)).replace(/\n$/, "");
      const named = language ? ` class="language-${escapeHtml(language)}"` : "";
      // A slim header above the code holds its language and the copy button, so a long line never runs under the button.
      const bar = `<div class="md-code-bar"><span class="md-lang">${language ? escapeHtml(language) : ""}</span>${copyButton()}</div>`;
      return `<div class="md-code">${bar}<pre><code${named}>${body}\n</code></pre></div>\n`;
    },
    // A table in a box of its own: one wider than the column scrolls sideways there, not the page.
    // A column of short cells (a time, a count, a status) keeps each on one line; longer ones wrap at spaces.
    table({ header, rows }: Tokens.Table) {
      const isShort = header.map((head, i) => [head, ...rows.map(row => row[i])].every(cell => !cell || cell.text.length <= SHORT_CELL));
      const cell = (cell: Tokens.TableCell, i: number) => {
        const tag = cell.header ? "th" : "td";
        const align = cell.align ? ` align="${cell.align}"` : "";
        return `<${tag}${align}${isShort[i] ? ' class="md-short"' : ""}>${this.parser.parseInline(cell.tokens)}</${tag}>`;
      };
      const row = (cells: Tokens.TableCell[]) => `<tr>${cells.map(cell).join("")}</tr>\n`;
      const body = rows.length ? `<tbody>\n${rows.map(row).join("")}</tbody>` : "";
      return `<div class="md-table"><table>\n<thead>\n${row(header)}</thead>\n${body}</table></div>\n`;
    },
    // A file path written as code copies with a tap.
    codespan({ text }: Tokens.Codespan) {
      return isPath(text) ? `<code class="md-path" data-copy>${escapeHtml(text)}</code>` : false;
    },
    image({ text }: Tokens.Image) {
      return `<span class="md-image">${escapeHtml(text || "image")}</span>`;
    },
    text(token: Tokens.Text | Tokens.Escape) {
      // After an opening <code>, <pre>, <kbd> or <script> tag marked marks the
      // text that follows as already escaped and passes it through raw. That
      // tag was escaped above, so its text must be escaped too.
      if ("escaped" in token && token.escaped && !("tokens" in token && token.tokens)) return escapeHtml(token.text);
      return false;
    },
  },
});

/**
 * While text streams in, a bold or code span is often still open; close it for
 * this frame so the person never sees raw ** or a backtick flash by.
 */
function closeOpenSpans(source: string): string {
  let text = source;
  const fences = (text.match(/^```/gm) ?? []).length;
  if (fences % 2 === 1) return text + "\n```";
  if ((text.match(/`/g) ?? []).length % 2 === 1) text += "`";
  if ((text.match(/\*\*/g) ?? []).length % 2 === 1) {
    // A ** after a space opens rather than closes: close before the trailing space,
    // and leave out a ** that nothing follows yet.
    text = /\*\*\s*$/.test(text) ? text.replace(/\*\*\s*$/, "") : text.replace(/\s*$/, "**");
  }
  return text;
}

/**
 * Finished replies already rendered, newest last, by language (the copy buttons are labelled in it):
 * going back to a session draws its rows without parsing them again.
 */
const rendered = new Map<string, string>();
/** Replies kept rendered, a few long sessions' worth. */
export const RENDERED_MOST = 600;

/** Markdown to HTML that is safe to put in innerHTML. Pass `streaming` while text still arrives. */
export function renderMarkdown(source: string, streaming = false): string {
  if (streaming) return marked.parse(closeOpenSpans(source), { async: false });
  const key = `${locale()}:${source}`;
  const kept = rendered.get(key);
  if (kept !== undefined) {
    rendered.delete(key);
    rendered.set(key, kept);
    return kept;
  }
  const html = marked.parse(source, { async: false });
  rendered.set(key, html);
  if (rendered.size > RENDERED_MOST) rendered.delete(rendered.keys().next().value!);
  return html;
}
