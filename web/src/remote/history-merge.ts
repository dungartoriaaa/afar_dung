import type { ThreadItem } from "../model/types";

// A history page replaces a thread whole (live-state.ts). Merged with the rows
// the thread held before, it keeps what was already right: rows that read the
// same keep their objects, so nothing on screen is drawn again, and rows older
// than the page stay while the transcript has more.

/** A row's content: when it arrived, and how long a thought took (timed live only), are not. */
function content(row: ThreadItem): string {
  const { at: _at, isPaged: _isPaged, took: _took, ...rest } = row as ThreadItem & { isPaged?: boolean; took?: number };
  return JSON.stringify(rest);
}

/**
 * The page, with each row that reads as before kept as the object held, and
 * the rows held before the first of the page's rows held in front of it when
 * the transcript has more than the page: the page is the transcript's end, so
 * those are older still. A page that shares no row (more came while the phone
 * was away than a page holds) keeps every row held in front: shown alone, it
 * left a turn's last rows with neither its prompt nor its words, and the
 * reader at the top of what little was left.
 */
/** Whether a page left rows out between the rows held and itself: it shares none of them, and more lies before it. */
export function leavesGap(before: readonly ThreadItem[], page: readonly ThreadItem[], hasMore: boolean): boolean {
  if (!hasMore || !before.length || !page.length) return false;
  const held = new Set(before.map(row => row.id));
  return !page.some(row => held.has(row.id));
}

/** The words of a row the live stream writes as it goes (a reply, a thought), else undefined. */
function words(row: ThreadItem): string | undefined {
  if (row.kind === "thinking") return row.text;
  if (row.kind === "claude") return row.markdown;
  return undefined;
}

/**
 * The page with each row it reads again under another id than the one it showed live under (the computer's page
 * names a block by its place in the transcript, the stream by its place in the turn) as that live row, in the page's
 * place: one row, never the same thought twice. The live row is the held one the page's row reads as, or as the
 * start of (it was still being written), newest first; the page's own copy of a live row, sent after it, goes.
 */
function withLiveRows(before: readonly ThreadItem[], page: ThreadItem[]): ThreadItem[] {
  const inPage = new Set(page.map(row => row.id));
  const heldIds = new Set(before.map(row => row.id));
  const heldTurn = turns(before);
  const pageTurn = turns(page);
  const live = before.filter(row => words(row) && !(row as ThreadItem & { isPaged?: boolean }).isPaged).reverse();
  if (!live.length) return page;
  const used = new Set<string>();
  const swapped = new Map<number, ThreadItem>();
  for (let i = page.length - 1; i >= 0; i--) {
    const row = page[i]!;
    const text = words(row);
    if (!text || heldIds.has(row.id)) continue;
    // Within the same turn only: the same words in another turn are another row.
    const match = live.find(held => !used.has(held.id) && held.kind === row.kind && heldTurn.get(held) === pageTurn.get(row) &&
      (words(held) === text || (words(held)!.length >= SAME_START && text.startsWith(words(held)!))));
    if (!match) continue;
    used.add(match.id);
    swapped.set(i, { ...row, id: match.id } as ThreadItem);
  }
  if (!swapped.size) return page;
  // Each live row now stands in the page's place; where the page also carried it under its live id, that copy goes.
  const placed = new Set([...swapped.values()].map(row => row.id));
  return page.flatMap((row, i) => swapped.get(i) ?? (placed.has(row.id) && inPage.has(row.id) ? [] : [row]));
}
/** Each row's turn: the id of the person's row it follows. */
function turns(rows: readonly ThreadItem[]): Map<ThreadItem, string | undefined> {
  const turn = new Map<ThreadItem, string | undefined>();
  let now: string | undefined;
  for (const row of rows) {
    if (row.kind === "user") now = row.id;
    turn.set(row, now);
  }
  return turn;
}
/** How long a live row's words must be to be matched as the start of a page's row, not only as all of it. */
const SAME_START = 24;

export function mergedPage(before: readonly ThreadItem[], fresh: ThreadItem[], hasMore: boolean): ThreadItem[] {
  if (!before.length || !fresh.length) return fresh;
  const page = withLiveRows(before, fresh);
  const held = new Map(before.map(row => [row.id, row]));
  const rows = page.map(row => {
    const was = held.get(row.id);
    if (!was || was.kind !== row.kind) return row;
    if (content(was) === content(row)) return was;
    // The page may finish a streamed answer or settle a step. Its arrival time still belongs to the original row.
    if (row.at === was.at && !!row.isPaged === !!was.isPaged) return row;
    const { isPaged: _source, ...next } = row;
    return { ...next, at: was.at, ...(was.isPaged && { isPaged: true }) };
  });
  if (!hasMore) return rows;
  const inPage = new Set(page.map(row => row.id));
  const first = before.findIndex(row => inPage.has(row.id));
  const older = first < 0 ? before : before.slice(0, first);
  return older.length ? [...older, ...rows] : rows;
}

/**
 * An older page put above the rows held: the rows held from the row it was asked from on stay as they are (the same
 * objects, so nothing on screen is drawn again), the page's rows go above them, and the rows held above that row,
 * named by where an earlier read began, go: the page holds them again under the names they keep. Undefined when the
 * rows held no longer hold that row: the page has no place among them.
 */
export function olderAbove(before: readonly ThreadItem[], page: readonly ThreadItem[], from: string): ThreadItem[] | undefined {
  const at = before.findIndex(row => row.id === from);
  if (at < 0) return undefined;
  const held = before.slice(at);
  const ids = new Set(held.map(row => row.id));
  return [...page.filter(row => !ids.has(row.id)), ...held];
}
