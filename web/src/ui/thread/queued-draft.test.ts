import { describe, expect, it } from "vitest";
import { newFileDraft } from "../../model/files";
import type { PhotoDraft } from "../../model/photos";
import { openQueuedDraft } from "./queued-draft";

const photo = (id: string): PhotoDraft => ({ id, bytes: Uint8Array.of(1), type: "image/png", url: `blob:${id}` });
const queued = { id: "queued", text: "Edit this", photos: [photo("queued")] };
const attached = newFileDraft(new File(["notes"], "notes.txt"));

describe("editing a queued message", () => {
  it.each(["unfinished notes", ""])("keeps the other draft's text, photos and files together (%j)", text => {
    const current = { text, photos: [photo("draft")], files: [attached] };
    const result = openQueuedDraft(current, queued);
    expect(result.active).toEqual({ text: queued.text, photos: queued.photos, files: [] });
    expect(result.parked).toBe(current);
  });

  it("uses an empty box directly", () => {
    const empty = { text: "", photos: [], files: [] };
    expect(openQueuedDraft(empty, queued)).toEqual({ active: { text: queued.text, photos: queued.photos, files: [] } });
  });
});
