import { createSignal, type Accessor, type Setter } from "solid-js";
import type { Message } from "@afar/protocol";

import { FILE_BYTES_MAX, FILE_PART_BYTES, baseName, filePart, partCount, typeOf, type FileDraft } from "../model/files";
import { newPhotoId } from "../model/photos";
import type { FileDownload, FileEntry, FolderListing } from "../model/types";
import { Reassembly } from "./media";
import type { Outgoing } from "./wire";

// The phone's side of the Files panel (docs/phone-app.md): folders listed and
// names searched on the computer, files fetched in parts as images are, and a
// message's files sent in parts ahead of it.

/** How long a list may take before the panel says the computer did not answer. */
const LIST_WAIT_MS = 10_000;
/** How long a file may go without a part before it counts as failed. */
const PART_WAIT_MS = 20_000;
/** Downloaded files kept at once; the oldest goes past this. */
const KEPT_FILES = 6;

type Send = (message: Outgoing) => Promise<unknown>;
type Entry = Extract<Message, { type: "files.list" }>["entries"][number];

function entryOf(e: Entry): FileEntry {
  return {
    name: e.name, path: e.path, kind: e.kind === "folder" ? "folder" : "file",
    ...(e.size !== undefined && { size: e.size }),
    ...(e.mtimeMs !== undefined && { mtimeMs: e.mtimeMs }),
    ...(e.isChanged && { isChanged: true }),
    ...(e.isHidden && { isHidden: true }),
  };
}

/** Sends a message's files part by part, reporting each file's sent bytes; `pace` waits while the link is full. */
export async function sendFileParts(send: Send, sessionId: string, files: readonly FileDraft[],
  progress: (id: string, sent: number) => void = () => {}, pace: () => Promise<void> = async () => {}): Promise<void> {
  for (const file of files) {
    const total = partCount(file.size);
    for (let index = 0; index < total; index++) {
      await pace();
      const data = file.size ? await filePart(file.file, index) : "";
      await send({ type: "file.chunk", sessionId, fileId: file.id, index, total, data });
      progress(file.id, Math.min(file.size, (index + 1) * FILE_PART_BYTES));
    }
  }
}

export function filesControls(send: Send, makeUrl = (bytes: Uint8Array, type: string) => URL.createObjectURL(new Blob([bytes as BlobPart], { type })),
  revoke = (url: string) => URL.revokeObjectURL(url)) {
  const lists = new Map<string, Setter<FolderListing>>();
  const [changed, setChanged] = createSignal<Record<string, string[]>>({});
  const downloads = new Map<string, { sessionId: string; path: string; name: string; set: Setter<FileDownload>; get: Accessor<FileDownload> }>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const parts = new Reassembly(Math.ceil(FILE_BYTES_MAX / FILE_PART_BYTES), FILE_PART_BYTES, true);
  /** Ready downloads by session and path, newest last. */
  const kept = new Map<string, string>();

  function ask(sessionId: string, fields: { path?: string; query?: string; showHidden?: boolean }): Accessor<FolderListing> {
    const requestId = newPhotoId();
    const [listing, setListing] = createSignal<FolderListing>({ status: "loading" });
    lists.set(requestId, setListing);
    setTimeout(() => {
      if (lists.get(requestId) === setListing && listing().status === "loading") setListing({ status: "no-answer" });
    }, LIST_WAIT_MS);
    void send({ type: "files.get", sessionId, requestId, ...fields });
    return listing;
  }

  /** One folder of the session's project ('' for the folder itself), asked for now. */
  function list(sessionId: string, path: string, showHidden: boolean): Accessor<FolderListing> {
    return ask(sessionId, { ...(path && { path }), ...(showHidden && { showHidden: true }) });
  }

  /** Files and folders anywhere in the project whose name holds `query`. */
  function search(sessionId: string, query: string, showHidden: boolean): Accessor<FolderListing> {
    return ask(sessionId, { query, ...(showHidden && { showHidden: true }) });
  }

  function forget(key: string) {
    const download = downloads.get(key);
    clearTimeout(timers.get(key));
    timers.delete(key);
    parts.forget(key);
    if (download?.get().status === "ready") revoke((download.get() as { url: string }).url);
    downloads.delete(key);
  }

  function waitForPart(fileId: string) {
    clearTimeout(timers.get(fileId));
    timers.set(fileId, setTimeout(() => {
      parts.forget(fileId);
      downloads.get(fileId)?.set({ status: "failed" });
    }, PART_WAIT_MS));
  }

  /** A file of the project: asked for once while it is kept, again after it failed. */
  function download(sessionId: string, path: string, size = 0): Accessor<FileDownload> {
    const keptId = kept.get(`${sessionId}\n${path}`);
    const held = keptId ? downloads.get(keptId) : undefined;
    if (held && held.get().status !== "failed") return held.get;
    const fileId = newPhotoId();
    const [get, set] = createSignal<FileDownload>({ status: "loading", received: 0, total: size });
    // A file Claude sent may be named by a Windows path.
    const name = baseName(path);
    downloads.set(fileId, { sessionId, path, name, get, set });
    kept.delete(`${sessionId}\n${path}`);
    kept.set(`${sessionId}\n${path}`, fileId);
    for (const [key, id] of [...kept]) {
      if (kept.size <= KEPT_FILES) break;
      kept.delete(key);
      forget(id);
    }
    if (size > FILE_BYTES_MAX) {
      set({ status: "refused", reason: "too-large" });
      return get;
    }
    parts.expect(fileId);
    waitForPart(fileId);
    void send({ type: "file.get", sessionId, fileId, path });
    return get;
  }

  /** Takes the computer's answers; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type === "files.list") {
      const set = lists.get(message.requestId);
      if (!set) return true;
      lists.delete(message.requestId);
      if (message.changed) setChanged(all => ({ ...all, [message.sessionId]: message.changed! }));
      set(message.reason
        ? { status: "refused", reason: message.reason }
        : { status: "ready", entries: message.entries.map(entryOf), isCut: message.truncated === true, ...(message.isHome && { isHome: true }) });
      return true;
    }
    if (message.type === "file.refused") {
      const held = downloads.get(message.fileId);
      if (!held || !parts.isWaiting(message.fileId)) return true;
      parts.forget(message.fileId);
      clearTimeout(timers.get(message.fileId));
      held.set({ status: "refused", reason: message.reason });
      return true;
    }
    if (message.type !== "file.chunk") return false;
    const held = downloads.get(message.fileId);
    if (!held || !parts.isWaiting(message.fileId)) return true;
    const bytes = parts.add({ mediaId: message.fileId, index: message.index, total: message.total, data: message.data });
    if (!bytes) {
      const total = held.get().status === "loading" ? (held.get() as { total: number }).total : 0;
      held.set({ status: "loading", received: Math.min(total || Infinity, parts.received(message.fileId) * FILE_PART_BYTES), total });
      waitForPart(message.fileId);
      return true;
    }
    clearTimeout(timers.get(message.fileId));
    timers.delete(message.fileId);
    held.set({ status: "ready", url: makeUrl(bytes, typeOf(held.name)), bytes });
    return true;
  }

  /** Files Claude changed in the session, as the computer last said. */
  const changedIn = (sessionId: string) => changed()[sessionId] ?? [];

  return { list, search, download, receive, changed: changedIn };
}
