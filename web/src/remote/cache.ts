import type { ThreadItem } from "../model/types";
import { CACHE, run, write } from "./db";
import type { Snapshot } from "./live-state";

// The last state of every thread, so a reopened app (or one opened from a
// notification) paints at once and then catches up. Per paired computer: the
// list and what goes with it in one record, each thread's newest rows in a
// record of its own, so a save writes only the threads that changed and an
// opening reads only the thread it shows before painting. The rest are read
// after the first paint. Stored as the app stores everything else here: the
// browser's own storage for this origin, not encrypted by Afar.

const SAVE_AFTER_MS = 1_500;
/** Rows kept per thread, threads kept per computer, and about how much storage they may take in all. */
export const THREAD_ROWS = 300;
export const THREADS_KEPT = 50;
export const CACHE_CHARS = 25_000_000;

/** A thread kept: when it was last opened or changed, and its size in JSON characters (two bytes each). */
export type KeptThread = { usedAt: number; size: number };

/** The record of a computer: its snapshot without the threads, which are kept apart. */
type Stored = Omit<Snapshot, "threads"> & { threads?: Snapshot["threads"] };

const rowsKey = (room: string, sessionId: string) => `rows\u0000${room}\u0000${sessionId}`;
const roomRows = (room: string) => IDBKeyRange.bound(`rows\u0000${room}\u0000`, `rows\u0000${room}\u0001`, false, true);

/**
 * The threads kept, newest first: those of sessions still listed, at most
 * THREADS_KEPT, as long as they fit in CACHE_CHARS together.
 */
export function keptThreads(kept: Record<string, KeptThread>, listed: ReadonlySet<string>): Set<string> {
  const keep = new Set<string>();
  let total = 0;
  for (const [id, thread] of Object.entries(kept).sort(([, a], [, b]) => b.usedAt - a.usedAt)) {
    if (!listed.has(id) || keep.size >= THREADS_KEPT || total + thread.size > CACHE_CHARS) continue;
    keep.add(id);
    total += thread.size;
  }
  return keep;
}

export interface CacheWriter {
  /** Saves soon, at most once per interval. */
  save(): void;
  /** Saves now, without the mark: the page stays but this client goes. */
  flush(): void;
  /** Threads read from storage, and the list of those kept: saved already, so written again only once they change. */
  known(threads: Snapshot["threads"], kept?: Record<string, KeptThread>): void;
  /** A thread opened: the last to go when storage runs short. */
  touch(sessionId: string): void;
  /** Stops for good: no pending save, none when the page goes. */
  dispose(): void;
}

/** The writers running in this page, by room, so wiping a room stops its writer first. */
const writers = new Map<CacheWriter, string>();

export const threadCache = {
  /** The computer's record, with the thread `first` (the one the app opens on) read along. */
  async load(room: string, first?: string): Promise<Snapshot | undefined> {
    const stored = await run<Stored | undefined>(CACHE, "readonly", store => store.get(room)).catch(() => undefined);
    if (!stored) return undefined;
    // Saved before threads were kept apart: they are in the record, and are written apart at the next save.
    if (stored.threads) return { ...stored, threads: stored.threads };
    const rows = first ? await run<ThreadItem[] | undefined>(CACHE, "readonly", store => store.get(rowsKey(room, first))).catch(() => undefined) : undefined;
    return { ...stored, threads: rows ? { [first!]: rows } : {} };
  },
  /** Every thread kept for the computer, by session. */
  async threads(room: string): Promise<Snapshot["threads"]> {
    const [keys, values] = await Promise.all([
      run<IDBValidKey[]>(CACHE, "readonly", store => store.getAllKeys(roomRows(room))),
      run<ThreadItem[][]>(CACHE, "readonly", store => store.getAll(roomRows(room))),
    ]).catch(() => [[], []] as [IDBValidKey[], ThreadItem[][]]);
    return Object.fromEntries(keys.map((key, i) => [String(key).split("\u0000")[2]!, values[i]!]));
  },
  /** Wipes a room. Its writer stops first: unpairing reloads the page, and the unload would save it all again. */
  remove(room: string) {
    for (const [writer, of] of writers) if (of === room) writer.dispose();
    return write(CACHE, store => {
      store.delete(room);
      store.delete(roomRows(room));
    });
  },
};

/**
 * What goes with each save: `mark` is read in the same moment as the snapshot,
 * and `saved` gets it once that snapshot is in IndexedDB (the read position
 * the snapshot holds, live.ts).
 */
export type SaveMark<T> = { mark(): T; saved(mark: T): void };

/** Saves at most once per interval, and once more when the page is hidden, until disposed. */
export function cacheWriter<T>(room: string, take: () => Snapshot, after?: SaveMark<T>): CacheWriter {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isDisposed = false;
  /** Each thread's rows as last written, by session: only threads whose rows changed are written. */
  const written = new Map<string, ThreadItem[]>();
  let kept: Record<string, KeptThread> = {};
  const opened = new Map<string, number>();

  /** One transaction: the record and the threads that changed are stored together, or none of them. */
  const store = (snapshot: Snapshot) => {
    const now = Date.now();
    const changed: [string, ThreadItem[], ThreadItem[]][] = [];
    const next = { ...kept };
    for (const [id, rows] of Object.entries(snapshot.threads)) {
      // An empty thread was not read yet, or has nothing to keep: what storage holds for it stays.
      if (!rows.length || written.get(id) === rows) continue;
      const tail = rows.slice(-THREAD_ROWS);
      changed.push([id, rows, tail]);
      next[id] = { usedAt: now, size: JSON.stringify(tail).length };
    }
    for (const [id, at] of opened) if (next[id]) next[id] = { ...next[id]!, usedAt: Math.max(next[id]!.usedAt, at) };
    opened.clear();
    const keep = keptThreads(next, new Set(snapshot.sessions.map(session => session.id)));
    const gone = Object.keys(next).filter(id => !keep.has(id));
    for (const id of gone) delete next[id];
    kept = next;
    const { threads: _threads, ...record } = snapshot;
    return write(CACHE, objects => {
      objects.put({ ...record, kept: next }, room);
      for (const [id, , tail] of changed) if (keep.has(id)) objects.put(tail, rowsKey(room, id));
      for (const id of gone) objects.delete(rowsKey(room, id));
    }).then(() => {
      for (const [id, rows] of changed) written.set(id, rows);
      for (const id of gone) written.delete(id);
    });
  };
  const flush = (withMark = true) => {
    clearTimeout(timer);
    timer = undefined;
    const mark = withMark ? after?.mark() : undefined;
    void store(take()).then(() => withMark && after?.saved(mark as T), () => undefined);
  };
  const onPageHide = () => flush();
  const onHidden = () => {
    if (document.visibilityState === "hidden" && timer) flush();
  };
  const writer: CacheWriter = {
    save() {
      if (!isDisposed) timer ??= setTimeout(flush, SAVE_AFTER_MS);
    },
    flush() {
      if (!isDisposed) flush(false);
    },
    known(threads, held) {
      for (const [id, rows] of Object.entries(threads)) written.set(id, rows);
      if (held) kept = { ...held, ...kept };
    },
    touch(sessionId) {
      opened.set(sessionId, Date.now());
    },
    dispose() {
      isDisposed = true;
      clearTimeout(timer);
      timer = undefined;
      removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onHidden);
      writers.delete(writer);
    },
  };
  addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onHidden);
  writers.set(writer, room);
  return writer;
}
