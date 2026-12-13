import { matches } from "./home";
import type { Decision, Session } from "./types";

// Several paired computers at once (app/computers.ts): what the switcher says
// of each, and the sessions of all of them in one list.

/** How many of a computer's sessions work now, and how many wait on the person (a decision, or waiting). */
export function sessionCounts(sessions: readonly Session[], waiting: readonly Decision[]): { running: number; needs: number } {
  const needing = new Set(waiting.map(d => d.sessionId));
  for (const s of sessions) if (s.state === "waiting") needing.add(s.id);
  return { running: sessions.filter(s => s.state === "working").length, needs: needing.size };
}

export type ComputerSessions = { room: string; name: string; sessions: readonly Session[]; waiting: readonly Decision[] };
export type TaggedSession = { room: string; computer: string; session: Session; needsYou: boolean };

/** Ended sessions stay on their own computer's list; here, the ones that need the person, then those working, then the newest. */
export function allSessions(computers: readonly ComputerSessions[], query = ""): TaggedSession[] {
  const tagged = computers.flatMap(c => {
    const needing = new Set(c.waiting.map(d => d.sessionId));
    return c.sessions.filter(s => s.state !== "ended" && matches(s, query))
      .map(session => ({ room: c.room, computer: c.name, session, needsYou: needing.has(session.id) || session.state === "waiting" }));
  });
  const rank = (t: TaggedSession) => (t.needsYou ? 0 : t.session.state === "working" ? 1 : 2);
  return tagged.sort((a, b) => rank(a) - rank(b) || b.session.updatedAt - a.session.updatedAt);
}

/**
 * The switcher's keys: Alt+Shift with 1 to 9 shows that computer, with 0 all
 * of them. Read by the key's place (`code`), since Alt or Shift change the
 * character it types; no browser keeps this chord for itself.
 */
export function computerKey(e: Pick<KeyboardEvent, "altKey" | "shiftKey" | "ctrlKey" | "metaKey" | "code">): number | "all" | undefined {
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return undefined;
  const digit = /^Digit(\d)$/.exec(e.code)?.[1];
  if (digit === undefined) return undefined;
  return digit === "0" ? "all" : Number(digit) - 1;
}
