import type { FileDraft } from "../../model/files";
import type { PhotoDraft } from "../../model/photos";
import type { QueuedPrompt } from "../../model/types";

export interface ComposerDraft {
  text: string;
  photos: PhotoDraft[];
  files: FileDraft[];
}

export const hasDraft = (draft: ComposerDraft) => !!(draft.text || draft.photos.length || draft.files.length);

/** A queued edit owns only the attachments it came with. The unsent draft stays in this thread's memory. */
export function openQueuedDraft(current: ComposerDraft, item: QueuedPrompt): { active: ComposerDraft; parked?: ComposerDraft } {
  return {
    active: { text: item.text, photos: item.photos ?? [], files: [] },
    ...(hasDraft(current) && { parked: current }),
  };
}
