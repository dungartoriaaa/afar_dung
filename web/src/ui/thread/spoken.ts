import { Marked, type Token, type Tokens } from "marked";

import type { Locale } from "../../i18n";

// What a reader would say of an answer written in markdown: its words, without
// the marks, code blocks, addresses and pictures, cut into sentences.

/** Some browsers stop a voice after about 15 seconds of one text, so each piece stays well under that. */
const PIECE_CHARS = 200;

const parser = new Marked({ gfm: true });

export function spokenPieces(markdown: string): string[] {
  return blocks(parser.lexer(markdown)).flatMap(pieces);
}

function blocks(tokens: Token[]): string[] {
  return tokens.flatMap(token => {
    switch (token.type) {
      case "heading":
      case "paragraph":
        return [words(token.tokens)];
      case "text":
        return [token.tokens ? words(token.tokens) : token.text];
      case "blockquote":
        return blocks(token.tokens ?? []);
      case "list":
        return (token as Tokens.List).items.flatMap(item => blocks(item.tokens));
      case "table": {
        const { header, rows } = token as Tokens.Table;
        return [header, ...rows].map(row => row.map(cell => words(cell.tokens)).filter(Boolean).join(", "));
      }
      default:
        return [];
    }
  }).map(text => text.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function words(tokens: Token[] | undefined): string {
  return (tokens ?? []).map(token => {
    if (token.type === "br") return " ";
    if (token.type === "html" || token.type === "image") return "";
    // A bare address is read as its host: the rest is noise to the ear.
    if (token.type === "link" && token.text === token.href) return token.text.replace(/^https?:\/\/(?:www\.)?([^/]+).*$/, "$1");
    if ("tokens" in token && token.tokens) return words(token.tokens);
    return "text" in token ? String(token.text) : "";
  }).join("");
}

/** A text's sentences, joined up to PIECE_CHARS; one that is longer is cut at a comma or a space. */
function pieces(text: string): string[] {
  const out: string[] = [];
  // A dot ends a sentence only before a space, so cart.ts stays one word. The blocks hold no line breaks of their own.
  for (const sentence of text.replace(/([.!?…])\s+|([。！？])/g, "$1$2\n").split("\n")) {
    let rest = sentence;
    while (rest.length > PIECE_CHARS) {
      const cut = Math.max(rest.lastIndexOf(", ", PIECE_CHARS), rest.lastIndexOf("、", PIECE_CHARS), rest.lastIndexOf("，", PIECE_CHARS));
      const at = cut > PIECE_CHARS / 2 ? cut + 1 : rest.lastIndexOf(" ", PIECE_CHARS) > 0 ? rest.lastIndexOf(" ", PIECE_CHARS) : PIECE_CHARS;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at);
    }
    const last = out.at(-1);
    if (last !== undefined && last.length + rest.length <= PIECE_CHARS) out[out.length - 1] = `${last} ${rest.trim()}`.trim();
    else if (rest.trim()) out.push(rest.trim());
  }
  return out;
}

/** The language to read in: by the text's own letters where they tell, else the app's. */
export function spokenLanguage(text: string, app: Locale): Locale {
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\uac00-\ud7af]/.test(text)) return "ko";
  if ((text.match(/[\u4e00-\u9fff]/g)?.length ?? 0) * 4 > text.replace(/\s/g, "").length) return "zh-CN";
  // Letters only Vietnamese uses, a few of them, so one name in an English answer does not change the voice.
  if ((text.match(/[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi)?.length ?? 0) * 50 > text.length) return "vi";
  return app === "vi" || app === "ja" || app === "ko" || app === "zh-CN" ? "en" : app;
}
