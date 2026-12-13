import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { FILES_MAX, newFileDraft } from "../../model/files";
import { PHOTOS_MAX } from "../../model/photos";

// Shrinking a photo needs a canvas: here each picture becomes a draft at once, and a let-go one is recorded.
const discarded: string[] = [];
vi.mock("../../app/photos", () => ({
  preparePhoto: async (file: File) => ({ id: file.name, bytes: new Uint8Array([1]), type: "image/png", url: `blob:${file.name}` }),
  discardPhoto: (photo: { id: string }) => void discarded.push(photo.id),
}));

const { createAttachments, fileDrop } = await import("./attachments");

const picture = (name: string) => new File([new Uint8Array([1])], name, { type: "image/png" });
const text = (name: string, size = 3) => new File([new Uint8Array(size)], name, { type: "text/plain" });
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

function held(can: { photos: boolean; files: boolean | undefined }) {
  return createRoot(dispose => ({ a: createAttachments({ photos: () => can.photos, files: () => can.files }), dispose }));
}

describe("createAttachments", () => {
  it("takes pasted or dropped pictures as photos and anything else as files", async () => {
    const { a } = held({ photos: true, files: true });
    a.attach([picture("shot.png"), text("notes.txt")]);
    await settle();
    expect(a.photos().map(p => p.id)).toEqual(["shot.png"]);
    expect(a.files().map(f => f.name)).toEqual(["notes.txt"]);
    expect(a.isHolding()).toBe(true);
  });

  it("says files cannot go where the computer takes none, and still takes the pictures", async () => {
    const { a } = held({ photos: true, files: undefined });
    a.attach([picture("shot.png"), text("notes.txt")]);
    await settle();
    expect(a.photos()).toHaveLength(1);
    expect(a.files()).toHaveLength(0);
    expect(a.fileNote()).toBe("Files need the connection to your computer");
  });

  it("takes pictures as files while photos cannot go", async () => {
    const { a } = held({ photos: false, files: true });
    a.attach([picture("shot.png")]);
    await settle();
    expect(a.photos()).toHaveLength(0);
    expect(a.files().map(f => f.name)).toEqual(["shot.png"]);
  });

  it("keeps to the photo limit and says so", async () => {
    const { a } = held({ photos: true, files: true });
    await a.addPhotos(Array.from({ length: PHOTOS_MAX + 2 }, (_, i) => picture(`p${i}.png`)));
    expect(a.photos()).toHaveLength(PHOTOS_MAX);
    expect(a.photoNote()).toBe(`Up to ${PHOTOS_MAX} photos in one message.`);
  });

  it("refuses a file past the file limit with the reason", () => {
    const { a } = held({ photos: true, files: true });
    a.setFiles(Array.from({ length: FILES_MAX }, (_, i) => newFileDraft(text(`f${i}.txt`))));
    a.addFiles([text("one-more.txt")]);
    expect(a.files()).toHaveLength(FILES_MAX);
    expect(a.fileNote()).toBe(`Up to ${FILES_MAX} files in one message.`);
  });

  it("hands what it holds to the message without letting the photos go, and empties the trays", async () => {
    const { a, dispose } = held({ photos: true, files: true });
    a.attach([picture("keep.png"), text("keep.txt")]);
    await settle();
    const taken = a.take();
    expect(taken.photos.map(p => p.id)).toEqual(["keep.png"]);
    expect(taken.files.map(f => f.name)).toEqual(["keep.txt"]);
    expect(a.isHolding()).toBe(false);
    dispose();
    expect(discarded).not.toContain("keep.png");
  });

  it("lets a removed photo go", async () => {
    const { a } = held({ photos: true, files: true });
    await a.addPhotos([picture("gone.png")]);
    a.removePhoto(a.photos()[0]!);
    expect(a.photos()).toHaveLength(0);
    expect(discarded).toContain("gone.png");
  });
});

describe("fileDrop", () => {
  const dragOf = (types: string[], files: File[] = []) => {
    const e = { dataTransfer: { types, files }, preventDefault: vi.fn() };
    return e as unknown as DragEvent & { preventDefault: ReturnType<typeof vi.fn> };
  };

  it("takes dropped files into the composer while it may", async () => {
    const { a } = held({ photos: true, files: true });
    const drop = fileDrop(a, () => true);
    const over = dragOf(["Files"]);
    drop.onDragOver(over);
    expect(over.preventDefault).toHaveBeenCalled();
    expect(drop.isDragging()).toBe(true);
    drop.onDrop(dragOf(["Files"], [picture("dropped.png")]));
    await settle();
    expect(drop.isDragging()).toBe(false);
    expect(a.photos().map(p => p.id)).toEqual(["dropped.png"]);
  });

  it("leaves a drag of text, or any drag while it may not take files, to the browser", () => {
    const { a } = held({ photos: true, files: true });
    const text = dragOf(["text/plain"]);
    fileDrop(a, () => true).onDragOver(text);
    expect(text.preventDefault).not.toHaveBeenCalled();
    const offline = dragOf(["Files"]);
    fileDrop(a, () => false).onDragOver(offline);
    expect(offline.preventDefault).not.toHaveBeenCalled();
  });
});
