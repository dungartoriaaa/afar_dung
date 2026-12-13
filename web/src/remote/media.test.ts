import { b64urlEncode, type Message } from "@afar/protocol";
import { describe, expect, it, vi } from "vitest";

import { IMAGE_BYTES_MAX, IMAGE_PART_BYTES, MediaCache, Reassembly, mediaControls } from "./media";
import type { Outgoing } from "./wire";

const bytes = (length: number, seed = 1) => Uint8Array.from({ length }, (_, i) => (i * seed) % 256);
const parts = (whole: Uint8Array) => {
  const list: string[] = [];
  for (let at = 0; at < whole.length; at += IMAGE_PART_BYTES) list.push(b64urlEncode(whole.subarray(at, at + IMAGE_PART_BYTES)));
  return list;
};
const ref = { id: "img-1", type: "image/png", size: IMAGE_PART_BYTES * 2 + 10 };

describe("reassembly", () => {
  it("joins parts that come in any order, and only for an image asked for", () => {
    const whole = bytes(IMAGE_PART_BYTES * 2 + 10);
    const [a, b, c] = parts(whole);
    const join = new Reassembly();
    expect(join.add({ mediaId: "x", index: 0, total: 1, data: c! })).toBeUndefined();
    join.expect("x");
    expect(join.add({ mediaId: "x", index: 2, total: 3, data: c! })).toBeUndefined();
    expect(join.add({ mediaId: "x", index: 0, total: 3, data: a! })).toBeUndefined();
    expect(join.add({ mediaId: "x", index: 1, total: 3, data: b! })).toEqual(whole);
    expect(join.isWaiting("x")).toBe(false);
  });

  it("drops a part that does not fit: a short inner part, a changed total, too many parts", () => {
    const join = new Reassembly();
    join.expect("x");
    expect(join.add({ mediaId: "x", index: 0, total: 2, data: b64urlEncode(bytes(10)) })).toBeUndefined();
    expect(join.add({ mediaId: "x", index: 1, total: 2, data: b64urlEncode(bytes(10)) })).toBeUndefined();
    expect(join.add({ mediaId: "x", index: 0, total: 3, data: b64urlEncode(bytes(IMAGE_PART_BYTES)) })).toBeUndefined();
    expect(join.add({ mediaId: "x", index: 0, total: 999, data: b64urlEncode(bytes(IMAGE_PART_BYTES)) })).toBeUndefined();
    expect(join.isWaiting("x")).toBe(true);
  });
});

describe("cache", () => {
  it("lets the least recently shown images go past its budget, and revokes their URLs", () => {
    const revoked: string[] = [];
    const dropped: string[] = [];
    const cache = new MediaCache(100, url => revoked.push(url), id => dropped.push(id));
    cache.put("a", "url-a", 40);
    cache.put("b", "url-b", 40);
    expect(cache.get("a")).toBe("url-a"); // a is now newer than b
    cache.put("c", "url-c", 40);
    expect(dropped).toEqual(["b"]);
    expect(revoked).toEqual(["url-b"]);
    expect(cache.size()).toBe(80);
    // One image larger than the whole budget still stays while it is the newest.
    cache.put("d", "url-d", 500);
    expect(cache.get("d")).toBe("url-d");
    expect(dropped).toEqual(["b", "a", "c"]);
  });
});

describe("media controls", () => {
  function controls() {
    const sent: Outgoing[] = [];
    const media = mediaControls(async m => sent.push(m), (_bytes, type) => `blob:${type}`);
    const receive = (m: Record<string, unknown>) => media.receive({ v: 1, sessionId: "s", ...m } as Message);
    return { media, sent, receive };
  }

  it("asks once, shows the image when its last part is in, and asks again after a refusal", () => {
    const { media, sent, receive } = controls();
    const image = media.image("s", ref);
    expect(media.image("s", ref)).toBe(image);
    expect(sent).toEqual([{ type: "media.get", sessionId: "s", mediaId: "img-1" }]);
    const list = parts(bytes(ref.size));
    list.forEach((data, index) => receive({ type: "media.chunk", mediaId: "img-1", index, total: list.length, data }));
    expect(image()).toEqual({ status: "ready", url: "blob:image/png" });

    const other = { ...ref, id: "img-2" };
    const failed = media.image("s", other);
    receive({ type: "media.refused", mediaId: "img-2", reason: "unknown" });
    expect(failed()).toEqual({ status: "failed" });
    media.image("s", other);
    expect(sent.filter(m => m.type === "media.get").length).toBe(3);
  });

  it("says too large without asking, or when the computer says so", () => {
    const { media, sent, receive } = controls();
    expect(media.image("s", { ...ref, size: IMAGE_BYTES_MAX + 1 })()).toEqual({ status: "too-large" });
    expect(sent).toEqual([]);
    const image = media.image("s", { ...ref, id: "img-3" });
    receive({ type: "media.refused", mediaId: "img-3", reason: "too-large" });
    expect(image()).toEqual({ status: "too-large" });
  });

  it("fails an image whose parts stop coming, and never shows a type a page could run", () => {
    vi.useFakeTimers();
    const { media, sent } = controls();
    const image = media.image("s", ref);
    vi.advanceTimersByTime(16_000);
    expect(image()).toEqual({ status: "failed" });
    expect(media.image("s", { ...ref, id: "svg", type: "image/svg+xml" })()).toEqual({ status: "failed" });
    expect(sent.length).toBe(1);
    vi.useRealTimers();
  });
});
