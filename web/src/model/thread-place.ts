import type { ThreadItem } from "./types";

// What came in a thread while the person read above its end (ui/thread/thread-scroll.ts):
// counted from the newest row they last saw at the end, for the jump button's "N new".

/** Messages (the person's and Claude's) after the row `lastId`; none when that row is unknown. */
export function newMessages(items: readonly ThreadItem[], lastId: string | undefined): number {
  if (!lastId) return 0;
  const at = items.findIndex(item => item.id === lastId);
  if (at < 0) return 0;
  let count = 0;
  for (let i = at + 1; i < items.length; i++) if (items[i]!.kind === "claude" || items[i]!.kind === "user") count++;
  return count;
}
