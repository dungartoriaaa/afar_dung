import type { Message } from "@afar/protocol";

import type { ArchivedSession } from "../model/session-actions";

import { sessionActionControls } from "./session-actions";
import type { Outgoing } from "./wire";

// The demo computer's side of rename, delete, archive and restore, answered as a computer with this Afar would: through the same
// controls the live client uses, so the demo shows the real pending, refused and done states. Pins are the demo
// device's own, kept only while it is open.

/** A conversation Claude Desktop keeps: deleting it waits for the person to confirm it there first. */
export const DEMO_DESKTOP_SESSION = "c-dark";
/** How long the demo's person takes to confirm at the computer. */
export const DEMO_CONFIRM_MS = 1_500;
/** How long the demo computer takes to answer. */
const ANSWER_MS = 300;

/** What the demo computer knows of its sessions, and how it changes its own lists. */
export interface DemoSessionsHost {
  /** With `?demo&archive`, Desktop confirms by archiving the session. */
  desktopArchives?: boolean;
  /** A turn still running there (or waiting on the person): a delete is refused. An idle session is deleted. */
  isRunning(sessionId: string): boolean;
  renamed(sessionId: string, title: string): void;
  deleted(sessionId: string): void;
  /** Its Claude Desktop sessions, live or closed: only these are archived. */
  isDesktop?(sessionId: string): boolean;
  /** What an archived session showed, to list it under Archived. */
  describe?(sessionId: string): { title: string; path?: string } | undefined;
}

const DAY_MS = 86_400_000;

/** Sessions archived on the demo computer before the demo opened, by Claude Desktop's id. */
export function demoArchived(now: number): ArchivedSession[] {
  return [
    { id: "local_0d5b7c1e-2f43-4a8e-9b61-3c7d2e9f1a04", title: "Spike: offline cache for the docs", path: "/home/dev/code/site", activeAt: now - 3 * DAY_MS },
    { id: "local_7a19e4c2-5b8d-4f60-8e2a-1d3c6b9f0e57", title: "Try the new checkout flow", path: "/home/dev/code/shop-api", activeAt: now - 9 * DAY_MS },
    { id: "local_c3f8a2d1-9e47-4b5c-a016-7e2b4d8c9f31", title: "Garden photo gallery", path: "/home/dev/code/garden", activeAt: now - 21 * DAY_MS },
  ];
}

export function demoSessionActions(host: DemoSessionsHost, answerMs = ANSWER_MS, confirmMs = DEMO_CONFIRM_MS) {
  const controls = sessionActionControls(async message => answer(message));
  const deliver = (message: Message) => controls.receive(message);
  // The computer's session list says it takes changes: the demo's does from the start.
  deliver({ v: 1, type: "session.list", sessions: [], canManage: true, canArchive: true });
  let archived = demoArchived(Date.now());

  function answer(message: Outgoing) {
    if (message.type === "archived.get") {
      const { requestId } = message;
      const sessions = archived.map(a => ({ sessionId: a.id, title: a.title, ...(a.path && { path: a.path }),
        ...(a.activeAt !== undefined && { activeAt: a.activeAt }) }));
      return setTimeout(() => deliver({ v: 1, type: "archived.list", requestId, sessions }), answerMs);
    }
    if (message.type !== "session.change") return;
    const { sessionId, requestId, action } = message;
    const reply = (result: string, more: { reason?: string; title?: string; restoredIds?: string[] } = {}) =>
      deliver({ v: 1, type: "session.changed", sessionId, action, requestId, result, ...more });
    const tellAll = (more: { title?: string; restoredIds?: string[] } = {}) =>
      deliver({ v: 1, type: "session.changed", sessionId, action, result: "done", ...more });
    const later = (work: () => void, ms = answerMs) => setTimeout(work, ms);

    if (action === "rename" && message.title) {
      const title = message.title;
      return later(() => {
        host.renamed(sessionId, title);
        reply("done", { title });
        tellAll({ title });
      });
    }
    if (action === "unarchive") {
      if (!archived.some(a => a.id === sessionId)) return later(() => reply("refused", { reason: "missing" }));
      return later(() => {
        archived = archived.filter(a => a.id !== sessionId);
        const restored = { restoredIds: [sessionId.slice("local_".length)] };
        reply("done", restored);
        tellAll(restored);
      });
    }
    const archivesOnDelete = action === "delete" && sessionId === DEMO_DESKTOP_SESSION && host.desktopArchives;
    if (action === "archive" || archivesOnDelete) {
      if (!archivesOnDelete && !host.isDesktop?.(sessionId)) return later(() => reply("refused", { reason: "no-archive" }));
      if (host.isRunning(sessionId)) return later(() => reply("refused", { reason: "running" }));
      const shown = host.describe?.(sessionId);
      return later(() => {
        reply("waiting");
        later(() => {
          archived = [{ id: `local_${sessionId}`, title: shown?.title ?? "", ...(shown?.path && { path: shown.path }), activeAt: Date.now() },
            ...archived];
          const result = archivesOnDelete ? "archived" : "done";
          reply(result);
          deliver({ v: 1, type: "session.changed", sessionId, action, result });
        }, confirmMs);
      });
    }
    if (action !== "delete") return later(() => reply("refused", { reason: "bad-request" }));
    if (host.isRunning(sessionId)) return later(() => reply("refused", { reason: "running" }));
    const remove = () => {
      host.deleted(sessionId);
      reply("done");
      tellAll();
    };
    if (sessionId !== DEMO_DESKTOP_SESSION) return later(remove);
    later(() => {
      reply("waiting");
      later(remove, confirmMs);
    });
  }

  return controls;
}
