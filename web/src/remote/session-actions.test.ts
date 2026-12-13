import { afterEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@afar/protocol";

import type { ConversationsState, Session } from "../model/types";
import { ANSWER_WAIT_MS, CONFIRM_WAIT_MS, sessionActionControls } from "./session-actions";
import type { Outgoing } from "./wire";

type Change = Extract<Outgoing, { type: "session.change" }>;

/** In-memory storage, as a device's localStorage keeps the pins. */
function storage() {
  const kept = new Map<string, string>();
  return {
    kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

function controls(room?: string) {
  const sent: Change[] = [];
  const actions = sessionActionControls(async message => {
    if (message.type === "session.change") sent.push(message);
  }, room);
  const hear = (message: Omit<Extract<Message, { type: "session.changed" }>, "v" | "type">) =>
    actions.receive({ v: 1, type: "session.changed", ...message });
  const listed = (canManage?: boolean) =>
    actions.receive({ v: 1, type: "session.list", sessions: [], ...(canManage !== undefined && { canManage }) });
  return { actions, sent, hear, listed };
}

const session = (id: string, title: string): Session =>
  ({ id, title, folder: "~/code/site", state: "idle", updatedAt: 1 } as Session);
const list = (...items: [string, string][]): ConversationsState =>
  ({ status: "ready", conversations: items.map(([sessionId, title]) => ({ sessionId, title, folder: "~/code/site", usedAt: 1 })) });

afterEach(() => vi.useRealTimers());

describe("session changes", () => {
  it("rename and delete only where the computer's session list says it takes them, leaving the list to the rest", () => {
    const { actions, listed } = controls();
    expect(actions.canChange()).toBe(false);
    expect(listed(true)).toBe(false);
    expect(actions.canChange()).toBe(true);
    // An older computer's list says nothing: only Pin is offered there.
    listed();
    expect(actions.canChange()).toBe(false);
  });

  it("keep a session deleted on the computer out of every list and search after a reload, and drop what this device holds of it", () => {
    const store = storage();
    vi.stubGlobal("localStorage", store);
    const dropped: string[] = [];
    const actions = sessionActionControls(async () => {}, "room-1", id => dropped.push(id));
    actions.receive({ v: 1, type: "session.changed", sessionId: "a", action: "delete", result: "done" });
    expect(dropped).toEqual(["a"]);
    // A reload: lists saved before the delete still name it, and nothing shows it.
    const again = sessionActionControls(async () => {}, "room-1");
    expect(again.deleted()).toEqual(["a"]);
    expect(again.sessions([session("a", "Cedar"), session("b", "Pine")]).map(s => s.id)).toEqual(["b"]);
    expect(again.conversations(list(["a", "Cedar"], ["b", "Pine"])).conversations.map(c => c.sessionId)).toEqual(["b"]);
    expect(sessionActionControls(async () => {}, "room-2").deleted()).toEqual([]);
    // Archived, it can be restored: hidden while this app runs, as before, never kept gone.
    actions.receive({ v: 1, type: "session.changed", sessionId: "b", action: "archive", result: "done" });
    expect([dropped, sessionActionControls(async () => {}, "room-1").deleted()]).toEqual([["a"], ["a"]]);
  });

  it("pin on this device alone, newest first, kept by the computer's room across a reload, and never sent", () => {
    const store = storage();
    vi.stubGlobal("localStorage", store);
    const { actions, sent } = controls("room-1");
    actions.setPinned("a", true);
    actions.setPinned("b", true);
    expect(actions.pins()).toEqual(["b", "a"]);
    expect(sent).toEqual([]);
    expect(JSON.parse(store.kept.get("afar:pins:room-1")!)).toEqual(["b", "a"]);
    expect(controls("room-1").actions.pins()).toEqual(["b", "a"]);
    expect(controls("room-2").actions.pins()).toEqual([]);
    actions.setPinned("b", false);
    actions.setPinned("a", false);
    expect(store.kept.has("afar:pins:room-1")).toBe(false);
    vi.unstubAllGlobals();
  });

  it("show a new name at once, keep the computer's once done, and put the old one back if refused", () => {
    const { actions, sent, hear } = controls();
    const done = actions.change("a", "rename", "  Footer links  ");
    expect(sent[0]).toMatchObject({ action: "rename", title: "Footer links" });
    expect(actions.sessions([session("a", "Old")])[0]!.title).toBe("Footer links");
    hear({ sessionId: "a", action: "rename", result: "done", title: "Footer links", requestId: sent[0]!.requestId });
    expect(done()).toEqual({ step: "done" });
    expect(actions.conversations(list(["a", "Old"])).conversations[0]!.title).toBe("Footer links");

    const refused = actions.change("a", "rename", "Second name");
    hear({ sessionId: "a", action: "rename", result: "refused", reason: "running", requestId: sent[1]!.requestId });
    expect(refused()).toEqual({ step: "refused", reason: "running" });
    expect(actions.sessions([session("a", "Old")])[0]!.title).toBe("Footer links");
  });

  it("never send a name the computer would refuse", () => {
    const { actions, sent } = controls();
    expect(actions.change("a", "rename", "   ")()).toEqual({ step: "refused", reason: "bad-request" });
    expect(sent).toEqual([]);
  });

  it("take another device's rename and delete into every list, and drop a deleted session's pin", () => {
    const { actions, hear } = controls();
    actions.setPinned("kept", true);
    actions.setPinned("gone", true);
    hear({ sessionId: "kept", action: "rename", result: "done", title: "New name" });
    hear({ sessionId: "gone", action: "delete", result: "archived" });
    hear({ sessionId: "kept", action: "delete", result: "refused", reason: "running" });
    expect(actions.pins()).toEqual(["kept"]);
    expect(actions.sessions([session("gone", "x"), session("kept", "y")]).map(s => [s.id, s.title])).toEqual([["kept", "New name"]]);
    expect(actions.conversations(list(["gone", "x"], ["kept", "y"])).conversations.map(c => c.title)).toEqual(["New name"]);
  });

  it("keep a renamed row the same while neither it nor its name changed", () => {
    const { actions, hear } = controls();
    hear({ sessionId: "a", action: "rename", result: "done", title: "New" });
    const sessions = [session("a", "Old")];
    expect(actions.sessions(sessions)[0]).toBe(actions.sessions(sessions)[0]);
  });

  it("leave the lists as they are while nothing changed", () => {
    const { actions } = controls();
    const sessions = [session("a", "A")];
    const state = list(["a", "A"]);
    expect(actions.sessions(sessions)).toBe(sessions);
    expect(actions.conversations(state)).toBe(state);
  });

  it("delete only once done, after the person confirmed it on the computer", () => {
    vi.useFakeTimers();
    const { actions, sent, hear } = controls();
    const progress = actions.change("a", "delete");
    expect(progress()).toEqual({ step: "asking" });
    hear({ sessionId: "a", action: "delete", result: "waiting", requestId: sent[0]!.requestId });
    expect(progress()).toEqual({ step: "waiting" });
    vi.advanceTimersByTime(ANSWER_WAIT_MS + 1);
    expect(progress()).toEqual({ step: "waiting" });
    expect(actions.sessions([session("a", "A")])).toHaveLength(1);
    hear({ sessionId: "a", action: "delete", result: "done", requestId: sent[0]!.requestId });
    expect(progress()).toEqual({ step: "done" });
    expect(actions.sessions([session("a", "A")])).toHaveLength(0);
  });

  it("say archived when Claude Desktop archived it instead", () => {
    const { actions, sent, hear } = controls();
    const progress = actions.change("a", "delete");
    hear({ sessionId: "a", action: "delete", result: "archived", requestId: sent[0]!.requestId });
    expect(progress()).toEqual({ step: "done", isArchived: true });
    expect(actions.conversations(list(["a", "A"])).conversations).toEqual([]);
  });

  it("delete an idle session open on the computer, and say plainly where to end one Afar cannot end", () => {
    const { actions, sent, hear } = controls();
    const idle = actions.change("a", "delete");
    hear({ sessionId: "a", action: "delete", result: "done", requestId: sent[0]!.requestId });
    expect(idle()).toEqual({ step: "done" });
    expect(actions.sessions([session("a", "A")])).toHaveLength(0);

    const open = actions.change("b", "delete");
    hear({ sessionId: "b", action: "delete", result: "refused", reason: "end-first", requestId: sent[1]!.requestId });
    expect(open()).toEqual({ step: "refused", reason: "end-first" });
    expect(actions.sessions([session("b", "B")])).toHaveLength(1);
  });

  it("end in a timeout when an older computer never answers, and in no-answer when nobody confirms", () => {
    vi.useFakeTimers();
    const { actions, sent, hear } = controls();
    const silent = actions.change("a", "rename", "New");
    vi.advanceTimersByTime(ANSWER_WAIT_MS);
    expect(silent()).toEqual({ step: "refused", reason: "timeout" });
    expect(actions.sessions([session("a", "Old")])[0]!.title).toBe("Old");

    const unconfirmed = actions.change("b", "delete");
    hear({ sessionId: "b", action: "delete", result: "waiting", requestId: sent[1]!.requestId });
    vi.advanceTimersByTime(CONFIRM_WAIT_MS);
    expect(unconfirmed()).toEqual({ step: "refused", reason: "no-answer" });
  });

  it("ignore a late answer to an ask already settled, and other messages", () => {
    vi.useFakeTimers();
    const { actions, sent, hear } = controls();
    const progress = actions.change("a", "delete");
    vi.advanceTimersByTime(ANSWER_WAIT_MS);
    hear({ sessionId: "a", action: "delete", result: "refused", reason: "failed", requestId: sent[0]!.requestId });
    expect(progress()).toEqual({ step: "refused", reason: "timeout" });
    expect(actions.receive({ v: 1, type: "accounts.get" } as Message)).toBe(false);
  });
});

describe("archive and restore", () => {
  const DESKTOP_ID = "local_22222222-2222-4222-8222-222222222222";

  /** Controls that keep every message sent, the archived list's asks among them. */
  function archiving() {
    const sent: Outgoing[] = [];
    const actions = sessionActionControls(async message => void sent.push(message));
    const hear = (message: Omit<Extract<Message, { type: "session.changed" }>, "v" | "type">) =>
      actions.receive({ v: 1, type: "session.changed", ...message });
    const asked = () => sent.filter((m): m is Extract<Outgoing, { type: "archived.get" }> => m.type === "archived.get");
    return { actions, sent, hear, asked };
  }

  it("is offered only where the computer's session list says it archives", () => {
    const { actions } = archiving();
    expect(actions.canArchive()).toBe(false);
    actions.receive({ v: 1, type: "session.list", sessions: [], canManage: true, canArchive: true });
    expect(actions.canArchive()).toBe(true);
    actions.receive({ v: 1, type: "session.list", sessions: [], canManage: true });
    expect(actions.canArchive()).toBe(false);
  });

  it("lists the archived sessions as the computer answers, or why it could not", () => {
    vi.useFakeTimers();
    const { actions, asked } = archiving();
    expect(actions.archived().status).toBe("idle");
    actions.loadArchived();
    expect(actions.archived().status).toBe("loading");
    const requestId = asked()[0]!.requestId;
    expect(actions.receive({ v: 1, type: "archived.list", requestId,
      sessions: [{ sessionId: DESKTOP_ID, title: "Fix login", path: "/home/me/code/site", activeAt: 5 }] })).toBe(true);
    expect(actions.archived()).toEqual({ status: "ready", sessions: [{ id: DESKTOP_ID, title: "Fix login", path: "/home/me/code/site", activeAt: 5 }] });

    actions.loadArchived();
    // Asked again, the list shown stays until the answer.
    expect(actions.archived().status).toBe("ready");
    actions.receive({ v: 1, type: "archived.list", requestId: asked()[1]!.requestId, sessions: [], reason: "no-desktop" });
    expect(actions.archived()).toEqual({ status: "no-desktop", sessions: [] });
    // A stale answer is left alone; no answer at all reads as failed.
    actions.loadArchived();
    actions.receive({ v: 1, type: "archived.list", requestId: requestId, sessions: [] });
    vi.advanceTimersByTime(ANSWER_WAIT_MS);
    expect(actions.archived().status).toBe("failed");
  });

  it("an archive done leaves every list and refreshes an archived list shown; a restore done leaves the archived list", () => {
    vi.useFakeTimers();
    const { actions, sent, hear, asked } = archiving();
    actions.loadArchived();
    actions.receive({ v: 1, type: "archived.list", requestId: asked()[0]!.requestId,
      sessions: [{ sessionId: DESKTOP_ID, title: "Fix login" }] });

    const progress = actions.change("a", "archive");
    const ask = sent.find((m): m is Change => m.type === "session.change")!;
    expect(ask).toMatchObject({ sessionId: "a", action: "archive" });
    hear({ sessionId: "a", action: "archive", result: "waiting", requestId: ask.requestId });
    expect(progress()).toEqual({ step: "waiting" });
    hear({ sessionId: "a", action: "archive", result: "done", requestId: ask.requestId });
    expect(progress()).toEqual({ step: "done" });
    expect(actions.conversations(list(["a", "Archived"], ["b", "Kept"])).conversations.map(c => c.sessionId)).toEqual(["b"]);
    expect(asked()).toHaveLength(2);

    // Restored on another device: told to every device without a request id.
    hear({ sessionId: DESKTOP_ID, action: "unarchive", result: "done", restoredIds: ["a"] });
    expect(actions.archived().sessions).toEqual([]);
    expect(actions.conversations(list(["a", "Restored"], ["b", "Kept"])).conversations.map(c => c.sessionId)).toEqual(["a", "b"]);
  });

  it("a terminal session's archive is refused with its own reason", () => {
    vi.useFakeTimers();
    const { actions, sent, hear } = archiving();
    const progress = actions.change("t", "archive");
    const ask = sent.find((m): m is Change => m.type === "session.change")!;
    hear({ sessionId: "t", action: "archive", result: "refused", reason: "no-archive", requestId: ask.requestId });
    expect(progress()).toEqual({ step: "refused", reason: "no-archive" });
    expect(actions.conversations(list(["t", "Terminal"])).conversations).toHaveLength(1);
  });

  it("leaves an unverified restore hidden until a later broadcast confirms the transcript", () => {
    const { actions, sent, hear } = archiving();
    hear({ sessionId: "a", action: "archive", result: "done" });
    const progress = actions.change(DESKTOP_ID, "unarchive");
    const ask = sent.find((m): m is Change => m.type === "session.change")!;
    hear({ sessionId: DESKTOP_ID, action: "unarchive", result: "unknown", requestId: ask.requestId });
    expect(progress()).toEqual({ step: "unknown" });
    expect(actions.conversations(list(["a", "Archived"])).conversations).toHaveLength(0);
    hear({ sessionId: DESKTOP_ID, action: "unarchive", result: "done", restoredIds: ["a"] });
    expect(actions.conversations(list(["a", "Restored"])).conversations).toHaveLength(1);
  });

  it("keeps the terminal transcript visible when the computer cannot confirm its exit", () => {
    const { actions, sent, hear } = archiving();
    const progress = actions.change("t", "delete");
    const ask = sent.find((m): m is Change => m.type === "session.change")!;
    hear({ sessionId: "t", action: "delete", result: "unknown", requestId: ask.requestId });
    expect(progress()).toEqual({ step: "unknown" });
    expect(actions.conversations(list(["t", "Terminal"])).conversations).toHaveLength(1);
  });
});
