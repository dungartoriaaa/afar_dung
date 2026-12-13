import { createSignal, type Accessor, type Setter } from "solid-js";
import { b64urlDecode, type Message } from "@afar/protocol";

import type { ImageRef, ImageState } from "../model/types";
import type { Outgoing } from "./wire";

// Images of the computer's session, fetched when a row shows them or the
// person taps one. The computer sends one in parts as large as the phone's own
// photos travel in (model/photos.ts), sealed like every other message.

/** The most one image may weigh; a larger one shows as too large without asking. Matches the mod. */
export const IMAGE_BYTES_MAX = 5_000_000;
/** Bytes per part, and parts per image, as the mod cuts them. */
export const IMAGE_PART_BYTES = 96_000;
const PARTS_MAX = Math.ceil(IMAGE_BYTES_MAX / IMAGE_PART_BYTES);
/** Fetched images kept in memory, the oldest shown going first past this. */
export const CACHE_BYTES = 30_000_000;
/** How long an image may go without a part before it counts as failed. */
const PART_WAIT_MS = 15_000;
/** What an `<img>` may show: never a type a page could run (SVG). */
const SHOWN_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

type Chunk = Extract<Message, { type: "media.chunk" }>;

/**
 * Puts one image's or file's parts together in any order; a part that does not
 * fit is dropped. An empty file, where allowed, is one empty part.
 */
export class Reassembly {
  private readonly parts = new Map<string, { total: number; parts: (Uint8Array | undefined)[]; have: number }>();

  constructor(
    private readonly partsMost = PARTS_MAX,
    private readonly partBytes = IMAGE_PART_BYTES,
    private readonly allowsEmpty = false,
  ) {}

  /** Starts waiting for an image; parts of one not asked for are ignored. */
  expect(id: string): void {
    this.parts.delete(id);
    this.parts.set(id, { total: 0, parts: [], have: 0 });
  }

  isWaiting(id: string): boolean {
    return this.parts.has(id);
  }

  forget(id: string): void {
    this.parts.delete(id);
  }

  /** Parts in so far. */
  received(id: string): number {
    return this.parts.get(id)?.have ?? 0;
  }

  /** Takes one part; the whole image once its last part is in, else undefined. */
  add(chunk: Pick<Chunk, "mediaId" | "index" | "total" | "data">): Uint8Array | undefined {
    const held = this.parts.get(chunk.mediaId);
    if (!held || chunk.total < 1 || chunk.total > this.partsMost || chunk.index >= chunk.total) return undefined;
    if (held.total && held.total !== chunk.total) return undefined;
    let bytes: Uint8Array;
    try {
      bytes = b64urlDecode(chunk.data);
    } catch {
      return undefined;
    }
    // Every part is whole but the last.
    const isLast = chunk.index === chunk.total - 1;
    const isEmptyFile = this.allowsEmpty && chunk.total === 1 && !bytes.length;
    if ((!bytes.length && !isEmptyFile) || bytes.length > this.partBytes || (!isLast && bytes.length !== this.partBytes)) return undefined;
    held.total = chunk.total;
    if (!held.parts[chunk.index]) held.have++;
    held.parts[chunk.index] = bytes;
    if (held.have < held.total) return undefined;
    this.parts.delete(chunk.mediaId);
    const whole = new Uint8Array(held.parts.reduce((sum, part) => sum + part!.length, 0));
    let at = 0;
    for (const part of held.parts) {
      whole.set(part!, at);
      at += part!.length;
    }
    return whole;
  }
}

/**
 * Object URLs of fetched images, newest use last. Past the byte budget the
 * least recently used go, their URLs revoked; one on screen is asked for again.
 */
export class MediaCache {
  private readonly entries = new Map<string, { url: string; size: number }>();
  private bytes = 0;

  constructor(
    private readonly budget = CACHE_BYTES,
    private readonly revoke: (url: string) => void = url => URL.revokeObjectURL(url),
    private readonly dropped: (id: string) => void = () => {},
  ) {}

  get(id: string): string | undefined {
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    this.entries.delete(id);
    this.entries.set(id, entry);
    return entry.url;
  }

  put(id: string, url: string, size: number): void {
    this.remove(id);
    this.entries.set(id, { url, size });
    this.bytes += size;
    for (const oldest of [...this.entries.keys()]) {
      // The newest stays even alone past the budget: it is the one being looked at.
      if (this.bytes <= this.budget || oldest === id) break;
      this.remove(oldest);
      this.dropped(oldest);
    }
  }

  /** Bytes held, for tests and the budget. */
  size(): number {
    return this.bytes;
  }

  private remove(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    this.bytes -= entry.size;
    this.revoke(entry.url);
  }
}

/**
 * The phone's side of `media.get`: one signal per image, asked once while the
 * app runs and again after it failed or left the cache.
 */
export function mediaControls(send: (message: Outgoing) => Promise<unknown>, makeUrl = (bytes: Uint8Array, type: string) => URL.createObjectURL(new Blob([bytes as BlobPart], { type }))) {
  const states = new Map<string, [Accessor<ImageState>, Setter<ImageState>]>();
  const types = new Map<string, string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const parts = new Reassembly();
  // An evicted image is asked for again the next time a row or the viewer reads it.
  const cache = new MediaCache(CACHE_BYTES, undefined, id => states.delete(id));

  function fail(id: string) {
    parts.forget(id);
    clearTimeout(timers.get(id));
    timers.delete(id);
    states.get(id)?.[1]({ status: "failed" });
  }

  /** Waits for the next part; none in time fails the image, which a tap asks for again. */
  function waitForPart(id: string) {
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => fail(id), PART_WAIT_MS));
  }

  function image(sessionId: string, ref: ImageRef): Accessor<ImageState> {
    const held = states.get(ref.id);
    if (held && held[0]().status !== "failed") return held[0];
    const entry = held ?? createSignal<ImageState>({ status: "loading" });
    states.set(ref.id, entry);
    if (ref.size > IMAGE_BYTES_MAX) {
      entry[1]({ status: "too-large" });
      return entry[0];
    }
    if (!SHOWN_TYPES.has(ref.type)) {
      entry[1]({ status: "failed" });
      return entry[0];
    }
    entry[1]({ status: "loading" });
    types.set(ref.id, ref.type);
    parts.expect(ref.id);
    waitForPart(ref.id);
    void send({ type: "media.get", sessionId, mediaId: ref.id });
    return entry[0];
  }

  /** Takes the computer's answers to `media.get`; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type === "media.refused") {
      if (!parts.isWaiting(message.mediaId)) return true;
      if (message.reason === "too-large") {
        parts.forget(message.mediaId);
        clearTimeout(timers.get(message.mediaId));
        states.get(message.mediaId)?.[1]({ status: "too-large" });
      } else fail(message.mediaId);
      return true;
    }
    if (message.type !== "media.chunk") return false;
    const id = message.mediaId;
    if (!parts.isWaiting(id)) return true;
    const bytes = parts.add(message);
    if (!bytes) {
      waitForPart(id);
      return true;
    }
    clearTimeout(timers.get(id));
    timers.delete(id);
    const url = makeUrl(bytes, types.get(id) ?? "image/png");
    cache.put(id, url, bytes.length);
    states.get(id)?.[1]({ status: "ready", url });
    return true;
  }

  return { image, receive };
}
