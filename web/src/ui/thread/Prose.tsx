import { createMemo } from "solid-js";

import { t } from "../../i18n";
import { renderMarkdown } from "../markdown";
import { copyText } from "./copy-text";
import { smoothText } from "./smooth-text";

/**
 * The finished part of a streaming reply: everything before the last blank line
 * that is not inside a code fence. It is parsed once per new block; only the
 * open block at the end is parsed again each frame.
 */
function finishedBlocks(text: string): string {
  let cut = 0;
  let inFence = false;
  for (const line of text.matchAll(/^.*$/gm)) {
    if (line[0].startsWith("```")) inFence = !inFence;
    else if (!inFence && line[0] === "" && line.index > 0) cut = line.index;
  }
  return text.slice(0, cut);
}

/** Claude's text in the reading face, revealed smoothly while it streams. */
export function Prose(props: { markdown: string; isLive?: boolean }) {
  const text = smoothText(() => props.markdown, () => Boolean(props.isLive));
  const done = createMemo(() => finishedBlocks(text()));
  const doneHtml = createMemo(() => renderMarkdown(done()));
  const tailHtml = createMemo(() => renderMarkdown(text().slice(done().length), Boolean(props.isLive)));
  return (
    <div class="prose" onClick={copyFrom}>
      <div class="prose-part" innerHTML={doneHtml()} />
      <div class="prose-part" innerHTML={tailHtml()} />
    </div>
  );
}

const COPIED_MS = 1600;

/** A code block's copy button or a file path pressed: its text goes to the clipboard, and it says Copied for a moment. */
function copyFrom(event: MouseEvent) {
  const target = (event.target as Element | null)?.closest<HTMLElement>("[data-copy]");
  if (!target) return;
  // A code block's button copies the block; a path copies itself.
  const block = target.classList.contains("md-copy") ? target.closest(".md-code") : null;
  const text = block ? block.querySelector("pre")?.textContent : target.textContent;
  if (!text) return;
  void copyText(text.replace(/\n$/, "")).then(isCopied => {
    if (!isCopied) return;
    target.dataset.copied = t("thread.copied");
    target.classList.add("copied");
    setTimeout(() => target.classList.remove("copied"), COPIED_MS);
  });
}
