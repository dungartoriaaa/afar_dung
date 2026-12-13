import type { ThreadItem } from "./types";

/** A prompt older than this did not start the turn under way (the engine started it, say). */
const PROMPT_STARTS_WITHIN_MS = 30 * 60_000;

/**
 * When the turn under way began: the newest prompt row if it is newer than the moment this phone
 * saw the session start working and not too old, else that moment. A thread opened mid-turn
 * then still counts from the prompt, as Claude Code's own spinner does.
 */
export function workingSince(items: readonly ThreadItem[], seenAt: number | undefined, now = Date.now()): number | undefined {
  if (seenAt === undefined) return undefined;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!;
    if (item.kind !== "user") continue;
    return item.at <= seenAt && now - item.at < PROMPT_STARTS_WITHIN_MS ? item.at : seenAt;
  }
  return seenAt;
}
