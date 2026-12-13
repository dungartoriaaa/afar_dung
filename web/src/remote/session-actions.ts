import { createSignal, type Accessor } from "solid-js";
import type { Message } from "@afar/protocol";

import { newId } from "../model/ids";
import { keepPins, readPins } from "../model/pins";
import { keepRemoved, readRemoved } from "../model/removed";
import {
  archivedStatus, changeReason, cleanTitle, withPin, type ArchivedState, type ChangeProgress, type SessionAction,
} from "../model/session-actions";
import type { ConversationSearch, ConversationsState, Session } from "../model/types";
import type { Outgoing } from "./wire";

// Rename, delete, archive and restore a session on one computer (protocol `session.change`), list the archived ones
// (`archived.get`), and pin a session on this device. The computer
// answers each ask by its id, `waiting` first when the person has to confirm it there, and tells every device of a
// change done, so each list shows the new name or drops the session. Its session list says it takes them
// (`canManage`); an older Afar does not, so only Pin is offered there, and an ask ends in `timeout` after a wait.
// Pins are this device's own, kept by the computer's room (model/pins.ts) and never sent.

/** How long an ask waits for the computer's first answer. */
export const ANSWER_WAIT_MS = 20_000;
/** How long it waits once the computer said the person has to confirm it there; the computer gives up first. */
export const CONFIRM_WAIT_MS = 180_000;

type Changed = Extract<Message, { type: "session.changed" }>;

interface Waiter {
  sessionId: string;
  action: SessionAction;
  title?: string;
  /** The name shown before an optimistic rename, to put back if it is refused. */
  shownBefore?: string;
  progress: Accessor<ChangeProgress>;
  set: (progress: ChangeProgress) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * `room`: the computer's, under which this device keeps its pins and the sessions deleted there; none keeps them only
 * while the app is open. `onDeleted` hears of each session deleted for good (not archived, which can come back), to
 * drop what this device holds of it.
 */
export function sessionActionControls(send: (message: Outgoing) => Promise<unknown>, room?: string,
  onDeleted: (sessionId: string) => void = () => {}, onRestored: () => void = () => {}) {
  const [pins, setPins] = createSignal<string[]>(readPins(room));
  /** The computer's session list says it renames and deletes sessions. */
  const [canChange, setCanChange] = createSignal(false);
  /** It also archives and restores Claude Desktop sessions and lists the archived ones. */
  const [canArchive, setCanArchive] = createSignal(false);
  /** The archived sessions as last asked; asked again after each archive or restore done while shown. */
  const [archived, setArchived] = createSignal<ArchivedState>({ status: "idle", sessions: [] });
  let archivedAsk: { requestId: string; timer: ReturnType<typeof setTimeout> } | undefined;
  /** Pins or unpins a session here, newest first, kept on this device. */
  const setPinned = (sessionId: string, isPinned: boolean) => {
    const next = withPin(pins(), sessionId, isPinned);
    setPins(next);
    keepPins(room, next);
  };
  /** Names given here or told by the computer, shown over the lists until those say the same. */
  const [titles, setTitles] = createSignal<ReadonlyMap<string, string>>(new Map());
  /** Sessions deleted (or archived) on the computer: gone from every list, whatever an older list or the cache still holds. */
  const deleted = new Set(readRemoved(room));
  const [removed, setRemoved] = createSignal<ReadonlySet<string>>(new Set(deleted));
  const waiters = new Map<string, Waiter>();
  /** Each renamed row as last shown, so a list read again keeps the same row while neither changed. */
  const shown = new WeakMap<object, { title: string; row: object }>();
  const named = <T extends object>(row: T, title: string): T => {
    const last = shown.get(row);
    if (last?.title === title) return last.row as T;
    const next = { ...row, title };
    shown.set(row, { title, row: next });
    return next;
  };

  const setTitle = (sessionId: string, title: string | undefined) => setTitles(names => {
    const next = new Map(names);
    if (title === undefined) next.delete(sessionId);
    else next.set(sessionId, title);
    return next;
  });
  /** `isDeleted`: gone for good, so kept gone after a reload too; an archived one can be restored. */
  const remove = (sessionId: string, isDeleted: boolean) => {
    setRemoved(gone => new Set([sessionId, ...gone]));
    if (isDeleted) {
      deleted.add(sessionId);
      keepRemoved(room, [sessionId, ...readRemoved(room).filter(id => id !== sessionId)]);
      onDeleted(sessionId);
    }
    // A deleted session's pin goes with it.
    if (pins().includes(sessionId)) setPinned(sessionId, false);
    setTitle(sessionId, undefined);
  };

  /** Renames (`title`, checked here as the computer checks it) or deletes a session; its progress follows. */
  function change(sessionId: string, action: SessionAction, title?: string): Accessor<ChangeProgress> {
    const name = action === "rename" ? cleanTitle(title ?? "") : undefined;
    if (action === "rename" && name === undefined) return () => ({ step: "refused", reason: "bad-request" });
    const [progress, setProgress] = createSignal<ChangeProgress>({ step: "asking" });
    const requestId = newId();
    const waiter: Waiter = {
      sessionId, action, ...(name !== undefined && { title: name }),
      ...(titles().has(sessionId) && { shownBefore: titles().get(sessionId) }),
      progress, set: setProgress, timer: setTimeout(() => settle(requestId, { step: "refused", reason: "timeout" }), ANSWER_WAIT_MS),
    };
    waiters.set(requestId, waiter);
    // A name changes at once, and goes back if the computer refuses; a delete waits for its answer.
    if (name !== undefined) setTitle(sessionId, name);
    // Answered once on the computer: never sent again, since a retry could delete or rename twice.
    void send({ type: "session.change", sessionId, requestId, action, ...(name !== undefined && { title: name }) });
    return progress;
  }

  function settle(requestId: string, progress: ChangeProgress) {
    const waiter = waiters.get(requestId);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    waiters.delete(requestId);
    if (progress.step === "refused") undo(waiter);
    waiter.set(progress);
  }

  /** Puts back what an optimistic rename showed. */
  function undo(waiter: Waiter) {
    if (waiter.action === "rename") setTitle(waiter.sessionId, waiter.shownBefore);
  }

  /** Asks the computer for its archived sessions; the list shown stays until the answer replaces it. */
  function loadArchived() {
    if (archivedAsk) clearTimeout(archivedAsk.timer);
    const requestId = newId();
    archivedAsk = { requestId, timer: setTimeout(() => answerArchived(requestId, "failed"), ANSWER_WAIT_MS) };
    setArchived(now => ({ status: now.status === "ready" ? "ready" : "loading", sessions: now.sessions }));
    void send({ type: "archived.get", requestId });
  }

  function answerArchived(requestId: string, status: ArchivedState["status"], sessions: ArchivedState["sessions"] = []) {
    if (archivedAsk?.requestId !== requestId) return;
    clearTimeout(archivedAsk.timer);
    archivedAsk = undefined;
    setArchived({ status, sessions });
  }

  /** What a change done on the computer means for the lists here, whichever device asked for it. */
  function apply(message: Changed, asked?: Waiter) {
    if (message.action === "delete" || message.action === "archive") {
      remove(message.sessionId, message.action === "delete" && message.result === "done");
      // An archived list asked before stays true only if asked again.
      if ((message.action === "archive" || message.result === "archived") && archived().status !== "idle") loadArchived();
      return;
    }
    if (message.action === "unarchive") {
      if (message.restoredIds?.length) {
        const back = new Set(message.restoredIds.filter(id => !deleted.has(id)));
        setRemoved(gone => new Set([...gone].filter(id => !back.has(id))));
      }
      setArchived(now => ({ ...now, sessions: now.sessions.filter(a => a.id !== message.sessionId) }));
      if (message.requestId === undefined) onRestored();
      return;
    }
    if (message.action === "rename") {
      const title = message.title ?? asked?.title;
      if (title) setTitle(message.sessionId, title);
    }
  }

  function answer(message: Changed, waiter: Waiter) {
    if (message.result === "waiting") {
      clearTimeout(waiter.timer);
      waiter.timer = setTimeout(() => settle(message.requestId!, { step: "refused", reason: "no-answer" }), CONFIRM_WAIT_MS);
      return waiter.set({ step: "waiting" });
    }
    if (message.result === "done" || message.result === "archived") {
      apply(message, waiter);
      return settle(message.requestId!, { step: "done", ...(message.result === "archived" && { isArchived: true }) });
    }
    if (message.result === "unknown" && (waiter.action === "unarchive" || waiter.action === "delete"))
      return settle(message.requestId!, { step: "unknown" });
    settle(message.requestId!, { step: "refused", reason: changeReason(message.reason) });
  }

  /**
   * Takes the answers and news of changes; false for any other message. A session list is only read for whether the
   * computer takes changes, and left to the rest.
   */
  function receive(message: Message): boolean {
    if (message.type === "session.list") {
      setCanChange(message.canManage === true);
      setCanArchive(message.canArchive === true);
      return false;
    }
    if (message.type === "archived.list") {
      answerArchived(message.requestId, archivedStatus(message.reason), message.sessions.map(a => ({
        id: a.sessionId, title: a.title, ...(a.path !== undefined && { path: a.path }),
        ...(a.activeAt !== undefined && { activeAt: a.activeAt }),
      })));
      return true;
    }
    if (message.type !== "session.changed") return false;
    const waiter = message.requestId !== undefined ? waiters.get(message.requestId) : undefined;
    if (waiter) answer(message, waiter);
    // Another device's change, or the news of this one's: only a change done moves the lists.
    else if (message.result === "done" || message.result === "archived") apply(message);
    return true;
  }

  /** The sessions as the lists show them: deleted ones gone, renamed ones under their new name. */
  function sessions(list: Session[]): Session[] {
    const names = titles();
    const gone = removed();
    if (names.size === 0 && gone.size === 0) return list;
    return list.filter(s => !gone.has(s.id)).map(s => (names.has(s.id) ? named(s, names.get(s.id)!) : s));
  }

  /** A list of conversations, live and closed, the same way. */
  function conversations<T extends ConversationsState | ConversationSearch>(state: T): T {
    const names = titles();
    const gone = removed();
    if (names.size === 0 && gone.size === 0) return state;
    return {
      ...state,
      conversations: state.conversations.filter(c => !gone.has(c.sessionId))
        .map(c => (names.has(c.sessionId) ? named(c, names.get(c.sessionId)!) : c)),
    };
  }

  return {
    pins: pins as Accessor<string[]>, setPinned, canChange: canChange as Accessor<boolean>, change, receive, sessions, conversations,
    /** The sessions deleted on the computer, as this device keeps them across reloads. */
    deleted: () => readRemoved(room),
    canArchive: canArchive as Accessor<boolean>, archived: archived as Accessor<ArchivedState>, loadArchived,
  };
}
