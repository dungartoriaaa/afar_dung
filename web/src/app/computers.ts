import { createSignal } from "solid-js";

import { allSessions, sessionCounts, type TaggedSession } from "../model/computers";
import { reachState, type ReachState } from "../model/reach";
import { activeRoom, clientOf, computerChoices, switchComputer } from "./remote";
import { navigate, route } from "./router";

// The switcher's side of several paired computers: each one's link and counts,
// read from its own client (app/remote.ts keeps one per computer), the view of
// all of them at once, and the moves that show another.

export type ComputerStatus = { room: string; name: string; isShown: boolean; reach: ReachState | "unknown"; running: number; needs: number };

/** Each paired computer as the switcher shows it, in pairing order. `now` dates the last word heard. */
export function computerStatuses(now: number): ComputerStatus[] {
  return computerChoices().map(({ room, name }) => {
    const client = clientOf(room);
    const counts = client ? sessionCounts(client.sessions(), client.waiting()) : { running: 0, needs: 0 };
    const reach = client ? reachState(client.connection(), client.linkTimes(), now, navigator.onLine) : "unknown";
    return { room, name, isShown: room === activeRoom(), reach, ...counts };
  });
}

/** Every computer's sessions, each tagged with its computer (model/computers.ts). */
export function everySession(query = ""): TaggedSession[] {
  return allSessions(computerChoices().flatMap(({ room, name }) => {
    const client = clientOf(room);
    return client ? [{ room, name, sessions: client.sessions(), waiting: client.waiting() }] : [];
  }), query);
}

/** Sessions on the computers not shown that wait on the person: always in view, wherever the person is. */
export const needsElsewhere = () => everySession().filter(t => t.needsYou && t.room !== activeRoom());

const [isAllShown, setAllShown] = createSignal(false);
/** The list shows every computer's sessions, not the shown computer's. */
export { isAllShown };

export function showAll(): void {
  setAllShown(true);
}

/** The current thread belongs to the old computer. Its unfinished start must also leave browser history. */
function leaveThread(replace: boolean): void {
  const name = route().name;
  if (name === "thread" || name === "new") navigate({ name: "home" }, { replace: replace || name === "new" });
}

/** Shows another computer's list. */
export async function pickComputer(room: string): Promise<void> {
  setAllShown(false);
  if (room === activeRoom()) return;
  leaveThread(false);
  await switchComputer(room);
}

/** Opens a session of any paired computer, showing that computer first. */
export async function openOn(room: string, sessionId: string): Promise<void> {
  if (room !== activeRoom()) {
    leaveThread(true);
    await switchComputer(room);
  }
  navigate({ name: "thread", sessionId });
}
