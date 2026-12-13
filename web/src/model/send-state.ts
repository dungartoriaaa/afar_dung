import type { ThreadItem } from "./types";

// A message bubble's quiet state, from what the protocol says today: the
// phone's own row ("p:" until the computer starts or queues its turn), a first
// prompt the computer took with the launch ("starting:"), a refusal. The relay
// storing a message says nothing about the computer, so it is no "delivered".
// Once delivery acknowledgements exist (fix/queue-and-notices), a "p:" row
// they confirm turns "delivered" before its turn starts.

export type SendState = "sending" | "delivered" | "failed";

/**
 * The state a phone's own message shows: sending while it is on its way,
 * delivered once the computer has it (only on the newest such message, so
 * older ones stay plain), failed when Claude Code did not take it.
 */
export function sendState(item: ThreadItem, newestOwnId: string | undefined): SendState | undefined {
  if (item.kind !== "user" || item.from !== "phone") return undefined;
  if (item.isRefused) return "failed";
  if (item.id.startsWith("p:")) return "sending";
  return item.id === newestOwnId ? "delivered" : undefined;
}

/** The newest message this phone sent that the computer has: the one that shows a check. */
export function newestOwn(items: readonly ThreadItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!;
    if (item.kind === "user" && item.from === "phone" && !item.isRefused && !item.id.startsWith("p:")) return item.id;
  }
  return undefined;
}
