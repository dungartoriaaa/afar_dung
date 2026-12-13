import type { QueuedPrompt } from "../../model/types";

/**
 * A waiting message can interrupt the running step to go next.
 * Edit and Remove are offered only while the computer says it still holds it: a message Claude Code has goes into
 * its turn whatever the phone does, as Claude Code's own queue does, so the phone never offers to take it back.
 */
export function queuedActions(item: QueuedPrompt, canSendNow: boolean): { now: boolean; edit: boolean; remove: boolean } {
  const isOpen = !item.isNow && !item.isRemoving;
  // On its way, or Claude Code has it for the running turn's next step: it can still go at once, by Send now.
  const mayGoNow = isOpen && (!item.isTaken || item.waitsFor === "step");
  const canChange = isOpen && item.isHeld === true && !item.isTaken;
  // Files on a queued row are names only. Photos sent from another tab may only have ids.
  const canRestore = !item.files?.length && !item.imageIds?.some(id => !item.photos?.some(photo => photo.id === id));
  return { now: mayGoNow && canSendNow, edit: canChange && canRestore, remove: canChange };
}

/** The message Up on an empty box edits, as desktop chat apps do: the newest one still held. */
export function lastEditable(queue: readonly QueuedPrompt[]): QueuedPrompt | undefined {
  for (let i = queue.length - 1; i >= 0; i--) if (queuedActions(queue[i]!, false).edit) return queue[i];
  return undefined;
}

/** The line under a queued bubble: why it waits, in words a person reads at a glance. */
export function queuedState(item: QueuedPrompt, waitsForTurn: boolean): "composer.waitingDialog" | "composer.afterStep" | "composer.taken" | "composer.sendingNow" | "composer.removing" | "composer.queueHintTurn" | "composer.queuedTag" {
  if (item.isRemoving) return "composer.removing";
  if (item.waitsFor === "dialog") return "composer.waitingDialog";
  if (item.isNow) return "composer.sendingNow";
  if (item.waitsFor === "step") return "composer.afterStep";
  if (item.isTaken) return "composer.taken";
  return waitsForTurn ? "composer.queueHintTurn" : "composer.queuedTag";
}
