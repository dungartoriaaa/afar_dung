// Answers and commands read from the repository's own docs, so the site never
// says something the docs do not. A question or a command that moved away
// fails the build.
import { readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

import { LANGS, REPO } from "./config.mjs";

/** Where a language keeps its questions. */
const faqFiles = lang => (lang === LANGS[0] ? ["docs/faq.md", "README.md"] : [`docs/${lang}/faq.md`, `docs/readme/README.${lang}.md`]);

const read = (root, file) => readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");

/** A relative link in a docs file, as its address on GitHub. */
function onGitHub(file, url) {
  if (/^[a-z]+:/.test(url)) return url;
  if (url.startsWith("#")) return `${REPO}/blob/main/${encodeURI(file)}${encodeURI(url)}`;
  return `${REPO}/blob/main/${encodeURI(posix.join(dirname(file), url))}`;
}

/** The answer under a `### question` heading, as paragraphs of inline markdown with absolute links. */
export function docsAnswer(root, lang, question) {
  for (const file of faqFiles(lang)) {
    const body = read(root, file).split(/^(?=#{2,3} )/m).find(section => section.startsWith(`### ${question}\n`));
    if (!body) continue;
    return body.slice(body.indexOf("\n")).trim().split(/\n{2,}/)
      .map(p => p.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => `[${label}](${onGitHub(file, url)})`));
  }
  throw new Error(`No "${question}" in ${faqFiles(lang).join(" or ")}`);
}

/** The fenced code block of a docs file that contains `marker`, without its indentation. */
export function docsCommand(root, file, marker) {
  for (const [, indent, code] of read(root, file).matchAll(/^( *)```\w*\n([\s\S]*?)^ *```$/gm)) {
    if (code.includes(marker)) return code.trimEnd().split("\n").map(line => line.slice(Math.min(indent.length, line.search(/\S|$/)))).join("\n");
  }
  throw new Error(`No code block with "${marker}" in ${file}`);
}
