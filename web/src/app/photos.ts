import { newPhotoId, PART_BYTES, PARTS_MAX, type PhotoDraft } from "../model/photos";

// Shrinking a picked photo before it travels: the long edge to 1568 px, the
// size Claude reads an image at without scaling it again, so a 12 MP photo
// goes as a few hundred KB. A PNG (a screenshot) stays PNG while small, for
// sharp text; anything else goes as JPEG.

const LONG_EDGE = 1568;
const JPEG_QUALITY = 0.85;
const PNG_KEEP_BYTES = 900_000;

/** Thumbnails of photos this app sent or holds, by photo id, while it runs. */
const previews = new Map<string, string>();

export function previewOf(id: string): string | undefined {
  return previews.get(id);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

/** Reads, turns upright (the browser applies the photo's orientation) and shrinks one picked file. */
export async function preparePhoto(file: File): Promise<PhotoDraft> {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, LONG_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    // JPEG has no transparency: a see-through PNG goes on white, not black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let blob = file.type === "image/png" ? await toBlob(canvas, "image/png") : null;
    if (blob && blob.size > PNG_KEEP_BYTES) blob = null;
    blob ??= await toBlob(canvas, "image/jpeg", JPEG_QUALITY);
    if (!blob || blob.size > PART_BYTES * PARTS_MAX) throw new Error("photo too large");

    // Let the full-size bitmap and canvas go now: a few 12 MP photos in a row can exhaust an older iPhone.
    canvas.width = 0;
    canvas.height = 0;
    image.src = "";
    const id = newPhotoId();
    const url = URL.createObjectURL(blob);
    previews.set(id, url);
    return { id, bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type === "image/png" ? "image/png" : "image/jpeg", url };
  } finally {
    URL.revokeObjectURL(source);
  }
}

/** A photo taken off the composer before it was sent. */
export function discardPhoto(photo: PhotoDraft): void {
  previews.delete(photo.id);
  URL.revokeObjectURL(photo.url);
}
