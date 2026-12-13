/**
 * A file dragged onto the app is never opened by the browser in the app's
 * place or in a new tab. Screens that take files claim the drop first (their
 * own handlers call preventDefault: ui/thread/attachments.ts `fileDrop`, the
 * thread); this turns down the rest: a part of a screen that takes none, or a
 * screen that takes none right now, as while the computer is not connected.
 */
export function guardFileDrops(target: Pick<EventTarget, "addEventListener">): void {
  const isFileDrag = (e: Event) => [...((e as DragEvent).dataTransfer?.types ?? [])].includes("Files");
  target.addEventListener("dragover", e => {
    if (e.defaultPrevented || !isFileDrag(e)) return;
    e.preventDefault();
    const transfer = (e as DragEvent).dataTransfer;
    if (transfer) transfer.dropEffect = "none";
  });
  target.addEventListener("drop", e => {
    if (!e.defaultPrevented && isFileDrag(e)) e.preventDefault();
  });
}
