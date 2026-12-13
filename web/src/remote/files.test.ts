import { b64urlDecode, b64urlEncode, type Message } from "@afar/protocol";
import { describe, expect, it, vi } from "vitest";

import { FILE_PART_BYTES, type FileDraft } from "../model/files";
import { filesControls, sendFileParts } from "./files";
import type { Outgoing } from "./wire";

const bytes = (length: number) => Uint8Array.from({ length }, (_, i) => (i * 7) % 256);

function controls() {
  const sent: Outgoing[] = [];
  const made: string[] = [];
  const revoked: string[] = [];
  const files = filesControls(async m => void sent.push(m), (data, type) => { made.push(`${type}:${data.length}`); return `blob:${made.length}`; },
    url => void revoked.push(url));
  return { files, sent, made, revoked };
}

describe("files panel on the phone", () => {
  it("asks for a folder and shows its entries, the changed files, or why not", () => {
    const { files, sent } = controls();
    const root = files.list("s", "", false);
    const ask = sent[0] as Extract<Outgoing, { type: "files.get" }>;
    expect(ask).toEqual({ type: "files.get", sessionId: "s", requestId: ask.requestId });
    expect(root().status).toBe("loading");
    files.receive({ v: 1, type: "files.list", sessionId: "s", requestId: ask.requestId, path: "", changed: ["docs/a.md"], isHome: true,
      entries: [{ name: "docs", path: "docs", kind: "folder", isChanged: true }, { name: "x.md", path: "x.md", kind: "file", size: 3 }] });
    expect(root()).toEqual({ status: "ready", isCut: false, isHome: true, entries: [
      { name: "docs", path: "docs", kind: "folder", isChanged: true }, { name: "x.md", path: "x.md", kind: "file", size: 3 }] });
    expect(files.changed("s")).toEqual(["docs/a.md"]);

    const hidden = files.list("s", "secret", true);
    const second = sent[1] as Extract<Outgoing, { type: "files.get" }>;
    expect([second.path, second.showHidden]).toEqual(["secret", true]);
    files.receive({ v: 1, type: "files.list", sessionId: "s", requestId: second.requestId, path: "secret", entries: [], reason: "denied" });
    expect(hidden()).toEqual({ status: "refused", reason: "denied" });
  });

  it("says the computer did not answer after a while", () => {
    vi.useFakeTimers();
    const { files } = controls();
    const found = files.search("s", "brief", false);
    vi.advanceTimersByTime(10_001);
    expect(found()).toEqual({ status: "no-answer" });
    vi.useRealTimers();
  });

  it("puts a file's parts together, counting them in, and keeps it for the next look", () => {
    const { files, sent, made } = controls();
    const whole = bytes(FILE_PART_BYTES + 20);
    const file = files.download("s", "docs/brief.pdf", whole.length);
    const ask = sent[0] as Extract<Outgoing, { type: "file.get" }>;
    expect([ask.type, ask.path]).toEqual(["file.get", "docs/brief.pdf"]);
    const part = (index: number): Message => ({ v: 1, type: "file.chunk", sessionId: "s", fileId: ask.fileId, index, total: 2,
      data: b64urlEncode(whole.subarray(index * FILE_PART_BYTES, (index + 1) * FILE_PART_BYTES)) });
    files.receive(part(1));
    expect(file()).toEqual({ status: "loading", received: FILE_PART_BYTES, total: whole.length });
    files.receive(part(0));
    expect(file()).toEqual({ status: "ready", url: "blob:1", bytes: whole });
    expect(made).toEqual([`application/pdf:${whole.length}`]);
    expect(files.download("s", "docs/brief.pdf", whole.length)).toBe(file);
    expect(sent.length).toBe(1);
  });

  it("asks for a file Claude sent by its absolute path, and types it by its own name on any computer", () => {
    const { files, sent, made } = controls();
    const file = files.download("s", "C:\\scratch\\shot.png", 3);
    const ask = sent[0] as Extract<Outgoing, { type: "file.get" }>;
    expect(ask.path).toBe("C:\\scratch\\shot.png");
    files.receive({ v: 1, type: "file.chunk", sessionId: "s", fileId: ask.fileId, index: 0, total: 1, data: b64urlEncode(bytes(3)) });
    expect(file().status).toBe("ready");
    expect(made).toEqual(["image/png:3"]);
  });

  it("shows a refusal, takes an empty file, and refuses past 25 MB without asking", () => {
    const { files, sent } = controls();
    const denied = files.download("s", ".env");
    files.receive({ v: 1, type: "file.refused", sessionId: "s", fileId: (sent[0] as { fileId: string }).fileId, reason: "denied" });
    expect(denied()).toEqual({ status: "refused", reason: "denied" });
    const empty = files.download("s", "empty.txt", 0);
    files.receive({ v: 1, type: "file.chunk", sessionId: "s", fileId: (sent[1] as { fileId: string }).fileId, index: 0, total: 1, data: "" });
    expect(empty()).toMatchObject({ status: "ready", bytes: new Uint8Array() });
    expect(files.download("s", "huge.bin", 25_000_001)()).toEqual({ status: "refused", reason: "too-large" });
    expect(sent.length).toBe(2);
  });

  it("sends a message's files in parts, an empty one as one empty part, and says how far each went", async () => {
    const sent: Outgoing[] = [];
    const whole = bytes(FILE_PART_BYTES * 2 + 1);
    const drafts: FileDraft[] = [
      { id: "a", name: "big.bin", size: whole.length, file: new Blob([whole]) },
      { id: "b", name: "empty.txt", size: 0, file: new Blob([]) },
    ];
    const progress: [string, number][] = [];
    let paced = 0;
    await sendFileParts(async m => void sent.push(m), "s", drafts, (id, n) => progress.push([id, n]), async () => void paced++);
    const parts = sent as Extract<Outgoing, { type: "file.chunk" }>[];
    expect(parts.map(p => [p.fileId, p.index, p.total])).toEqual([["a", 0, 3], ["a", 1, 3], ["a", 2, 3], ["b", 0, 1]]);
    expect(new Uint8Array(parts.slice(0, 3).flatMap(p => [...b64urlDecode(p.data)]))).toEqual(whole);
    expect(parts[3]!.data).toBe("");
    expect(progress).toEqual([["a", FILE_PART_BYTES], ["a", FILE_PART_BYTES * 2], ["a", whole.length], ["b", 0]]);
    expect(paced).toBe(4);
  });
});
