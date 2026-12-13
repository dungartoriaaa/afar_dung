// A decision's notification waits a day for a phone that is off (plugin
// push/sender.ts) and stays until it is tapped. One answered meanwhile, on this
// phone, another one or the computer, must not stay behind asking: while Afar
// is on screen, the notifications of sessions that wait on nothing close.

/** The tag the service worker shows a session's notification of one kind under: a newer one replaces it. */
export function noticeTag(sessionId: string, kind: string): string {
  return `${sessionId}:${kind}`;
}

/** The decision tags of the sessions listed that wait on nothing: neither waiting nor holding a decision here. */
export function settledDecisionTags(sessions: readonly { id: string; state: string }[], waiting: readonly { sessionId: string }[]): Set<string> {
  const asked = new Set(waiting.map(d => d.sessionId));
  return new Set(sessions.filter(s => s.state !== "waiting" && !asked.has(s.id)).map(s => noticeTag(s.id, "decision")));
}

type Shown = { tag: string; close(): void };

/** Closes the notifications shown under one of `tags`; a browser that cannot list them keeps them. */
export async function closeNotices(registration: { getNotifications?(): Promise<Shown[]> } | undefined, tags: ReadonlySet<string>): Promise<void> {
  if (!tags.size) return;
  for (const shown of (await registration?.getNotifications?.()) ?? []) if (tags.has(shown.tag)) shown.close();
}
