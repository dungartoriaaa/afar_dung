import { describe, expect, it } from "vitest";

import type { ThreadItem } from "../../model/types";
import { savedName, viewerEntries } from "./thread-images";

const shot = (id: string) => ({ id, type: "image/png", size: 10 });

describe("viewer entries", () => {
  it("list the thread's images in reading order, the same image under two rows twice, and skip photos no longer held", () => {
    const items: ThreadItem[] = [
      { kind: "user", id: "u1", text: "look", imageIds: ["p1", "gone"], images: [shot("a")], at: 0, from: "phone" },
      { kind: "claude", id: "c1", markdown: "ok", at: 1 },
      { kind: "step", id: "s1", tool: "Read", title: "Read a.png", status: "done", images: [shot("b"), shot("a")], at: 2 },
    ];
    expect(viewerEntries(items, id => id !== "gone").map(e => e.key)).toEqual(["photo:p1", "u1/a", "s1/b", "s1/a"]);
  });
});

describe("saved names", () => {
  it("name an image by its place and type, and leave a sent photo's extension to the browser", () => {
    expect(savedName({ key: "r/a", ref: { id: "a", type: "image/jpeg", size: 1 } }, 2)).toBe("image-2.jpg");
    expect(savedName({ key: "r/b", ref: { id: "b", type: "image/svg+xml", size: 1 } }, 3)).toBe("image-3.svg");
    expect(savedName({ key: "r/c", ref: { id: "c", type: "", size: 1 } }, 4)).toBe("image-4");
    expect(savedName({ key: "photo:p", photoId: "p" }, 1)).toBe("photo-1");
  });
});
