import { describe, expect, it } from "vitest";
import { b64urlDecode } from "@afar/protocol";

import { PART_BYTES, newPhotoId, photoParts, splitPhotos } from "./photos";

describe("photos", () => {
  it("names a photo with 22 base64url characters", () => {
    expect(newPhotoId()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("cuts a photo into parts that join back, every inner part whole", () => {
    const bytes = new Uint8Array(PART_BYTES * 2 + 10).map((_, i) => i % 256);
    const parts = photoParts(bytes);
    expect(parts.length).toBe(3);
    expect(parts[0]!.length).toBe((PART_BYTES / 3) * 4);
    const joined = new Uint8Array(parts.flatMap(part => [...b64urlDecode(part)]));
    expect(joined).toEqual(bytes);
  });

  it("draws the computer's photo lines as photos and keeps the words", () => {
    const id = "AAAAAAAAAAAAAAAAAAAAAA";
    const other = "BBBBBBBBBBBBBBBBBBBBBB";
    expect(splitPhotos(`Why is this red?\n\n[Photo from my phone: C:\\Temp\\afar\\${id}.jpg]\n[Photo from my phone: /tmp/afar/${other}.png]`))
      .toEqual({ text: "Why is this red?", imageIds: [id, other] });
    expect(splitPhotos(`[Photo from my phone: /tmp/afar/${id}.jpg]`)).toEqual({ text: "", imageIds: [id] });
    // Words alone, or a line that only looks close, stay as written.
    expect(splitPhotos("  keep  my spacing \n")).toEqual({ text: "  keep  my spacing \n", imageIds: [] });
    expect(splitPhotos("[Photo from my phone: notes.txt]")).toEqual({ text: "[Photo from my phone: notes.txt]", imageIds: [] });
  });
});
