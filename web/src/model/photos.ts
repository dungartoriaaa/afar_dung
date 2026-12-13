import { b64urlEncode } from "@afar/protocol";

// Photos sent from the phone. The phone shrinks each one, names it with 16
// random bytes and sends it in parts; the computer saves it in its temp folder
// and adds one line per photo to the prompt (plugin `mirror/media.ts`). Those
// lines come back in the prompt's row, and the phone draws them as the photos.

/** What the composer holds for one photo until it is sent. */
export interface PhotoDraft {
  id: string;
  bytes: Uint8Array;
  type: "image/jpeg" | "image/png";
  /** An object URL of the shrunk photo, for the thumbnails. */
  url: string;
}

/** Bytes per part: a multiple of 3, so the parts join as base64 on the computer. Matches the mod. */
export const PART_BYTES = 96_000;
/** Parts one photo may take (the computer writes a file of at most 4 MiB), and photos one prompt may carry. Match the mod. */
export const PARTS_MAX = 43;
export const PHOTOS_MAX = 8;

const PHOTO_LINE = /^\[Photo from my phone: .+[\\/]([A-Za-z0-9_-]{22})\.(?:jpg|png)\]$/;

export function newPhotoId(): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(16)));
}

/** A photo's bytes as the parts it travels in, base64url each. */
export function photoParts(bytes: Uint8Array): string[] {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += PART_BYTES) parts.push(b64urlEncode(bytes.subarray(start, start + PART_BYTES)));
  return parts;
}

/** A prompt as the person wrote it, and the photos its lines name. */
export function splitPhotos(text: string): { text: string; imageIds: string[] } {
  const imageIds: string[] = [];
  const kept = text.split("\n").filter(line => {
    const id = PHOTO_LINE.exec(line.trim())?.[1];
    if (id) imageIds.push(id);
    return !id;
  });
  return { text: imageIds.length ? kept.join("\n").trim() : text, imageIds };
}
