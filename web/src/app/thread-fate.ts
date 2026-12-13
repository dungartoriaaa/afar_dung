// Whether the session a thread's address names is one the computer knows. A
// link, a bookmark or the root's restore may name a session long gone: the
// computer then never sends its transcript, and the thread would wait on its
// skeleton for good. Such a thread goes home instead.

/** How long the link stays live with nothing heard of the session before it counts as gone. */
export const GONE_AFTER_MS = 10_000;

export interface ThreadFacts {
  /** In the session list, or in the computer's conversations (listed or found). */
  isListed: boolean;
  /** Being started from this device, not listed yet. */
  isOpening: boolean;
  /** The thread shows rows: from the cache, the computer or the device itself. */
  hasRows: boolean;
  /** A transcript page came in this run. */
  isRead: boolean;
  /** The computer's conversations are still being listed. */
  isListing: boolean;
  /** How long the link has been live while the thread was open; undefined while it is not live. */
  liveFor: number | undefined;
}

/** "known" stops the watch, "gone" goes home, "wait" looks again. Offline never counts against a session. */
export function threadFate(facts: ThreadFacts): "known" | "gone" | "wait" {
  if (facts.isListed || facts.isOpening || facts.hasRows) return "known";
  if (facts.liveFor === undefined || facts.isListing) return "wait";
  // The computer read its transcripts and has nothing under this id.
  if (facts.isRead) return "gone";
  return facts.liveFor >= GONE_AFTER_MS ? "gone" : "wait";
}
