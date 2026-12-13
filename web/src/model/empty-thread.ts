/**
 * What a thread with no rows on screen shows instead, so it is never blank:
 * the transcript's shape while its first page is on the way (`loading`, then
 * `slow` once that takes a while), and a quiet line once a page came with
 * nothing in it (`empty`), or that none will come, from a computer that no
 * longer knows this device (`gone`). Nothing while rows show or a new session is being
 * started (its own notice shows), nor while a thread opened with rows is read
 * again: those come back in a moment.
 */
export type EmptyThread = "loading" | "slow" | "empty" | "gone";

export function emptyThread(thread: {
  hasRows: boolean;
  isOpening: boolean;
  /** Opened with no rows, within the first seconds of waiting for its page. */
  isWaiting: boolean;
  /** Opened with no rows. */
  openedEmpty: boolean;
  /** A page came in this run (HistoryState.isRead). */
  isRead?: boolean;
  /** Its computer no longer knows this device: no page will come. */
  isGone?: boolean;
}): EmptyThread | undefined {
  if (thread.hasRows || thread.isOpening) return undefined;
  if (thread.isRead) return "empty";
  if (thread.isGone) return "gone";
  if (thread.isWaiting) return "loading";
  return thread.openedEmpty ? "slow" : undefined;
}
