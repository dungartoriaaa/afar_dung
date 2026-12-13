import { createContext, type Accessor } from "solid-js";

import type { ImageRef, ImageState, ThreadItem } from "../../model/types";

/** One image the viewer pages through: a photo this phone sent, or one of the computer's. */
export type ViewerEntry = { key: string; photoId: string } | { key: string; ref: ImageRef };

/** Where an image stands in the thread: the same image under two rows is two places. */
export const photoKey = (id: string) => `photo:${id}`;
export const refKey = (rowId: string, ref: ImageRef) => `${rowId}/${ref.id}`;

/**
 * Every image of the thread in reading order, for the viewer to swipe through:
 * a prompt's photos, then what was pasted with it; a tool's under its row.
 * A sent photo this app no longer holds is left out (it shows as a plain tile).
 */
export function viewerEntries(items: readonly ThreadItem[], hasPhoto: (id: string) => boolean): ViewerEntry[] {
  const entries: ViewerEntry[] = [];
  for (const item of items) {
    if (item.kind === "user") for (const id of item.imageIds ?? []) if (hasPhoto(id)) entries.push({ key: photoKey(id), photoId: id });
    if (item.kind === "user" || item.kind === "step") for (const ref of item.images ?? []) entries.push({ key: refKey(item.id, ref), ref });
  }
  return entries;
}

/**
 * A name to save the viewer's image under, by its place in the thread: its type's extension;
 * a sent photo's is left to the browser, which takes it from the bytes' type.
 */
export function savedName(entry: ViewerEntry, place: number): string {
  if (!("ref" in entry)) return `photo-${place}`;
  const ext = entry.ref.type.replace(/^image\//, "").replace(/[^a-z0-9].*$/i, "").replace(/^jpeg$/, "jpg");
  return ext ? `image-${place}.${ext}` : `image-${place}`;
}

/** The open thread's images: fetching one of the computer's, and opening the viewer at a place. */
export const ThreadImages = createContext<{ image(ref: ImageRef): Accessor<ImageState>; open(key: string): void }>();
