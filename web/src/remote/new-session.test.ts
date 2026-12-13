import type { Message } from "@afar/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Conversation, ConversationsState, Project } from "../model/types";
import { pathsKey } from "../model/project-filter";
import { firstPrompt, foldersFrom, lastSeen, newSessionControls, OPEN_WAIT_MS, openingFor, openingOf, LATE_MS } from "./new-session";
import type { Outgoing } from "./wire";

const places: Project[] = [
  { path: "/h/code/shop", folder: "~/code/shop", name: "shop" },
  { path: "/h/code", folder: "~/code", name: "code" },
];

type FoldersList = Extract<Message, { type: "folders.list" }>;
const list = (more: Partial<FoldersList> = {}): FoldersList =>
  ({ v: 1, type: "folders.list", requestId: "f", path: "/h/code", folder: "~/code", folders: [{ name: "shop", path: "/h/code/shop" }],
    parent: "/h", isTrusted: true, canOpen: true, ...more });

describe("firstPrompt", () => {
  const photo = { id: "p1", bytes: new Uint8Array([1]), type: "image/png" as const, url: "blob:p1" };
  const file = { id: "f1", name: "notes.txt", size: 3, file: new Blob(["abc"]) };

  it("sends a text-only prompt with the ask to open the session", () => {
    expect(firstPrompt("  Add a frost warning ", undefined)).toEqual({ withAsk: "Add a frost warning" });
    expect(firstPrompt("Add a frost warning", { photos: [], files: [] })).toEqual({ withAsk: "Add a frost warning" });
  });

  it("keeps a prompt with photos or files out of the ask, to go with them once the session opens", () => {
    expect(firstPrompt("What is wrong here?", { photos: [photo], files: [] })).toEqual({ after: { text: "What is wrong here?", photos: [photo], files: [] } });
    expect(firstPrompt(undefined, { photos: [], files: [file] })).toEqual({ after: { text: "", photos: [], files: [file] } });
  });

  it("opens the session with no prompt when there is nothing to send", () => {
    expect(firstPrompt("   ", undefined)).toEqual({});
  });

  it("includes the prompt once when the computer takes attachments with the opening request", () => {
    const carried = { photos: [photo], files: [file] };
    expect(firstPrompt("  Review both  ", carried, true)).toEqual({ withAsk: "Review both" });
    expect(firstPrompt(undefined, carried, true)).toEqual({});
  });
});

describe("openingFor", () => {
  it("names a listed project by its name and display folder", () => {
    expect(openingFor(places, "/h/code/shop", undefined, 5)).toEqual({ name: "shop", folder: "~/code/shop", at: 5 });
  });

  it("puts a new folder inside its parent's display folder, with the separator it uses", () => {
    expect(openingFor(places, "/h/code", "garden", 5)).toEqual({ name: "garden", folder: "~/code/garden", at: 5 });
    expect(openingFor([{ path: "D:\\Work", folder: "D:\\Work", name: "Work" }], "D:\\Work", "garden", 5).folder).toBe("D:\\Work\\garden");
  });
});

describe("openingOf", () => {
  it("names a resumed conversation by its title, else its folder's name", () => {
    expect(openingOf({ sessionId: "c", title: "Cart rounding", folder: "~/code/shop", usedAt: 1 }, 5))
      .toEqual({ name: "Cart rounding", folder: "~/code/shop", at: 5 });
    expect(openingOf({ sessionId: "c", title: "", folder: "D:\\Work\\shop", usedAt: 1 }, 5).name).toBe("shop");
  });
});

describe("foldersFrom", () => {
  it("shows a listing, the start, and a folder that could not be read", () => {
    expect(foldersFrom(list({ truncated: true }))).toEqual({ status: "ready", path: "/h/code", folder: "~/code",
      folders: [{ name: "shop", path: "/h/code/shop" }], parent: "/h", isTrusted: true, canOpen: true, places: [], truncated: true });
    const start = foldersFrom(list({ path: "", folder: "", folders: [], parent: undefined, isTrusted: undefined, canOpen: undefined,
      places: [{ path: "/h", folder: "~", name: "h" }] }));
    expect([start.status, start.path, start.canOpen, start.places.length]).toEqual(["ready", undefined, false, 1]);
    expect(foldersFrom(list({ folders: [], reason: "unreadable", isTrusted: undefined, canOpen: undefined })).status).toBe("unreadable");
  });
});

describe("newSessionControls", () => {
  afterEach(() => vi.useRealTimers());

  function controls() {
    const sent: Outgoing[] = [];
    const opened: unknown[] = [];
    const c = newSessionControls(async m => sent.push(m), (sessionId, opening) => opened.push([sessionId, opening.name, opening.folder]));
    const asked = () => sent.filter((m): m is Extract<Outgoing, { type: "folders.get" }> => m.type === "folders.get");
    return { c, sent, opened, asked };
  }

  it("asks for the start, then a folder, and shows only the newest answer", () => {
    const { c, asked } = controls();
    c.browse();
    expect(asked()).toEqual([{ type: "folders.get", requestId: expect.stringMatching(/\S/) }]);
    c.browse("/h/code", "~/code");
    expect(c.folders()).toMatchObject({ status: "loading", path: "/h/code", folder: "~/code" });
    // The start's late answer is not shown over the folder asked for since.
    expect(c.receive({ ...list({ path: "", folder: "", folders: [] }), requestId: asked()[0]!.requestId })).toBe(true);
    expect(c.folders().status).toBe("loading");
    c.receive({ ...list(), requestId: asked()[1]!.requestId });
    expect(c.folders()).toMatchObject({ status: "ready", path: "/h/code", folders: [{ name: "shop", path: "/h/code/shop" }] });
  });

  it("gives up on a computer that does not answer", () => {
    vi.useFakeTimers();
    const { c } = controls();
    c.browse("/h/code");
    vi.advanceTimersByTime(10_000);
    expect(c.folders()).toMatchObject({ status: "no-answer", path: "/h/code", folder: "/h/code" });
  });

  it("names a session opened in the folder being browsed by that folder", async () => {
    const { c, sent, opened, asked } = controls();
    c.browse("/h/work/api");
    c.receive({ ...list({ path: "/h/work/api", folder: "~/work/api", parent: "/h/work" }), requestId: asked()[0]!.requestId });
    const result = c.open("/h/work/api");
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    c.receive({ v: 1, type: "session.opened", requestId: ask.requestId, sessionId: "s1" });
    expect(await result).toEqual({ sessionId: "s1" });
    expect(opened).toEqual([["s1", "api", "~/work/api"]]);
  });

  const projectsList = (projects: Project[]): Extract<Message, { type: "projects.list" }> =>
    ({ v: 1, type: "projects.list", projects, home: { path: "/h", folder: "~", name: "h" } });

  it("lists a session's new folder as a project at once, then asks the computer for its projects again", async () => {
    const { c, sent } = controls();
    c.receive(projectsList(places));
    const result = c.open("/h/code", "garden", undefined, "Plant tomatoes");
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    const asksBefore = sent.filter(m => m.type === "projects.get").length;
    c.receive({ v: 1, type: "session.opened", requestId: ask.requestId, sessionId: "s1" });
    await result;
    expect(c.projects().projects[0]).toMatchObject({ path: "/h/code/garden", folder: "~/code/garden", name: "garden", isTrusted: true });
    expect(sent.filter(m => m.type === "projects.get").length).toBe(asksBefore + 1);
    // The computer's list takes its place, and keeps it as a project.
    c.receive(projectsList([{ path: "/h/code/garden", folder: "~/code/garden", name: "garden", usedAt: 9 }, ...places]));
    expect(c.projects().projects.filter(p => p.path === "/h/code/garden")).toHaveLength(1);
  });

  it("adds no second row for a session opened in a folder already listed", async () => {
    const { c, sent } = controls();
    c.receive(projectsList(places));
    const result = c.open("/h/code/shop");
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    c.receive({ v: 1, type: "session.opened", requestId: ask.requestId, sessionId: "s1" });
    await result;
    expect(c.projects().projects).toHaveLength(places.length);
  });

  it("asks for the projects again once a session another device started shows in a folder not listed", () => {
    const { c, sent } = controls();
    c.receive(projectsList(places));
    const asks = () => sent.filter(m => m.type === "projects.get").length;
    c.noticeSessions([{ id: "a", folder: "~/code/shop" }]);
    c.noticeSessions([{ id: "a", folder: "~/code/shop" }, { id: "b", folder: "~/code/shop" }]);
    expect(asks()).toBe(0);
    c.noticeSessions([{ id: "a", folder: "~/code/shop" }, { id: "b", folder: "~/code/shop" }, { id: "c", folder: "~/code/garden" }]);
    expect(asks()).toBe(1);
    // Once per new session: the same list again asks nothing more.
    c.receive(projectsList(places));
    c.noticeSessions([{ id: "a", folder: "~/code/shop" }, { id: "b", folder: "~/code/shop" }, { id: "c", folder: "~/code/garden" }]);
    expect(asks()).toBe(1);
  });

  const cart: Conversation = { sessionId: "5f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d", title: "Cart rounding", folder: "~/code/shop", usedAt: 7 };

  it("keeps the home folder the computer names, and its conversations once they come", () => {
    const { c, sent } = controls();
    c.load();
    c.loadConversations();
    expect(sent.map(m => m.type)).toEqual(["projects.get", "conversations.get"]);
    expect(c.conversations().status).toBe("loading");
    c.receive({ v: 1, type: "projects.list", projects: [], home: { path: "/h", folder: "~", name: "h" } });
    expect(c.projects().home).toEqual({ path: "/h", folder: "~", name: "h" });
    expect(c.receive({ v: 1, type: "conversations.list", conversations: [{ ...cart, isTrusted: true }] })).toBe(true);
    expect(c.conversations()).toEqual({ status: "ready", conversations: [{ ...cart, isTrusted: true }] });
  });

  it("does not wait for conversations from a computer whose Afar predates them, which names no home folder", () => {
    const { c } = controls();
    c.load();
    c.loadConversations();
    c.receive({ v: 1, type: "projects.list", projects: [] });
    expect(c.conversations().status).toBe("no-answer");
  });

  it("stops waiting for conversations from a computer that does not answer, keeping the last list", () => {
    vi.useFakeTimers();
    const { c } = controls();
    c.loadConversations();
    c.receive({ v: 1, type: "conversations.list", conversations: [cart] });
    c.loadConversations();
    vi.advanceTimersByTime(10_000);
    expect(c.conversations()).toEqual({ status: "no-answer", conversations: [cart] });
  });

  it("resumes a conversation by its id alone, and opens it under its title", async () => {
    const { c, sent, opened } = controls();
    const result = c.resume(cart, true);
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.resume" }> => m.type === "session.resume")!;
    expect(ask).toEqual({ type: "session.resume", requestId: ask.requestId, sessionId: cart.sessionId, trust: true });
    c.receive({ v: 1, type: "session.opened", requestId: ask.requestId, sessionId: cart.sessionId });
    expect(await result).toEqual({ sessionId: cart.sessionId });
    expect(opened).toEqual([[cart.sessionId, "Cart rounding", "~/code/shop"]]);
  });

  it("passes on why a resume was refused, and asks without trust unless the person gave it", async () => {
    const { c, sent, opened } = controls();
    const result = c.resume(cart);
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.resume" }> => m.type === "session.resume")!;
    expect("trust" in ask).toBe(false);
    c.receive({ v: 1, type: "session.refused", requestId: ask.requestId, reason: "not-trusted" });
    expect(await result).toEqual({ reason: "not-trusted" });
    expect(opened).toEqual([]);
  });

  it("waits past the first wait for a late answer, which still opens the session and settles the ask", async () => {
    vi.useFakeTimers();
    const { c, sent, opened } = controls();
    let resumed: unknown;
    let started: unknown;
    void c.resume(cart).then(result => (resumed = result));
    void c.open("/h/code/shop", undefined, undefined, "Add a README").then(result => (started = result));
    const resumeAsk = sent.find((m): m is Extract<Outgoing, { type: "session.resume" }> => m.type === "session.resume")!;
    const newAsk = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + 40_000);
    expect([resumed, started]).toEqual([undefined, undefined]);
    // An idle computer read them at its next poll.
    c.receive({ v: 1, type: "session.opened", requestId: resumeAsk.requestId, sessionId: cart.sessionId });
    c.receive({ v: 1, type: "session.opened", requestId: newAsk.requestId, sessionId: "s1" });
    await vi.advanceTimersByTimeAsync(0);
    expect([resumed, started]).toEqual([{ sessionId: cart.sessionId }, { sessionId: "s1" }]);
    expect(opened).toEqual([[cart.sessionId, "Cart rounding", "~/code/shop"], ["s1", "/h/code/shop", "/h/code/shop"]]);
  });

  it("passes on why a late refusal came, rather than no answer", async () => {
    vi.useFakeTimers();
    const { c, sent } = controls();
    let resumed: unknown;
    void c.resume(cart).then(result => (resumed = result));
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.resume" }> => m.type === "session.resume")!;
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + 30_000);
    c.receive({ v: 1, type: "session.refused", requestId: ask.requestId, reason: "missing" });
    await vi.advanceTimersByTimeAsync(0);
    expect(resumed).toEqual({ reason: "missing" });
  });

  it("sends a new session ask that got no answer again under the same id, so the computer opens it once", async () => {
    vi.useFakeTimers();
    const { c, sent } = controls();
    const asks = () => sent.filter((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new");
    const first = c.open("/h/code/shop", undefined, undefined, "Add a README");
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + LATE_MS);
    expect(await first).toEqual({ reason: "no-answer" });
    const retry = c.open("/h/code/shop", undefined, undefined, "Add a README");
    expect(asks()[1]!.requestId).toBe(asks()[0]!.requestId);
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + LATE_MS);
    expect(await retry).toEqual({ reason: "no-answer" });
    const edited = c.open("/h/code/shop", undefined, undefined, "Add a README and a license");
    expect(asks()[2]!.requestId).not.toBe(asks()[0]!.requestId);
    c.receive({ v: 1, type: "session.opened", requestId: asks()[2]!.requestId, sessionId: "s2" });
    expect(await edited).toEqual({ sessionId: "s2" });
  });

  it("opens a separate session when a timed-out start is retried with a different file", async () => {
    vi.useFakeTimers();
    const { c, sent, opened } = controls();
    const photo = ["p1"];
    const start = (fileId: string) => c.open("/h/code/shop", undefined, undefined, "Review both", undefined, {}, undefined,
      { mediaIds: photo, files: [{ fileId, name: "notes.txt", size: 3 }] });
    const first = start("f1");
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + LATE_MS);
    expect(await first).toEqual({ reason: "no-answer" });
    const retry = start("f2");
    const [oldAsk, newAsk] = sent.filter(m => m.type === "session.new");
    expect(newAsk).toMatchObject({ prompt: "Review both", mediaIds: ["p1"], files: [{ fileId: "f2", name: "notes.txt", size: 3 }] });
    expect(newAsk!.requestId).not.toBe(oldAsk!.requestId);
    c.receive({ v: 1, type: "session.opened", requestId: oldAsk!.requestId, sessionId: "old" });
    expect(opened).toEqual([]);
    c.receive({ v: 1, type: "session.opened", requestId: newAsk!.requestId, sessionId: "new" });
    expect(await retry).toEqual({ sessionId: "new" });
    expect(opened).toHaveLength(1);
  });

  it("says whether the computer took the prompt sent with the ask", async () => {
    const sent: Outgoing[] = [];
    const heard: unknown[] = [];
    const c = newSessionControls(async m => sent.push(m), (sessionId, _opening, prompt, hasPrompt) => heard.push([sessionId, prompt, hasPrompt]));
    const started = c.open("/h/code/shop", undefined, undefined, "Add a README");
    const resumed = c.resume(cart, undefined, "Run the tests");
    const [newAsk, resumeAsk] = sent as [Extract<Outgoing, { requestId: string }>, Extract<Outgoing, { requestId: string }>];
    c.receive({ v: 1, type: "session.opened", requestId: newAsk.requestId, sessionId: "s1", hasPrompt: true });
    // An older computer says nothing of it.
    c.receive({ v: 1, type: "session.opened", requestId: resumeAsk.requestId, sessionId: cart.sessionId });
    await Promise.all([started, resumed]);
    expect(heard).toEqual([["s1", "Add a README", true], [cart.sessionId, "Run the tests", false]]);
  });

  it("uses a new request when a timed-out start is retried under the computer's default account", async () => {
    vi.useFakeTimers();
    const { c, sent } = controls();
    const first = c.open("/h/code/shop", undefined, undefined, "Add a README", "personal");
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + LATE_MS);
    expect(await first).toEqual({ reason: "no-answer" });
    const retry = c.open("/h/code/shop", undefined, undefined, "Add a README");
    const asks = sent.filter((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new");
    expect([asks[0]!.account, "account" in asks[1]!]).toEqual(["personal", false]);
    expect(asks[1]!.requestId).not.toBe(asks[0]!.requestId);
    c.receive({ v: 1, type: "session.opened", requestId: asks[1]!.requestId, sessionId: "s2" });
    expect(await retry).toEqual({ sessionId: "s2" });
  });

  it("names where a new session starts, with no account for Claude Desktop, which starts it under its own sign-in", () => {
    const { c, sent } = controls();
    void c.open("/h/code/shop", undefined, undefined, "Add a README", "personal", {}, "desktop");
    void c.open("/h/code/shop", undefined, undefined, "Add a README", "personal", {}, "terminal");
    const asks = sent.filter((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new");
    expect(asks.map(a => [a.environment, a.account])).toEqual([["desktop", undefined], ["terminal", "personal"]]);
    expect("account" in asks[0]!).toBe(false);
  });

  it("keeps the settings a computer offers a new session, and sends the ones picked, the session placed from the tap", async () => {
    vi.useFakeTimers();
    const sent: Outgoing[] = [];
    const openings: number[] = [];
    const c = newSessionControls(async m => sent.push(m), (_id, opening) => openings.push(opening.at));
    const settings = [{ key: "model", label: "Model", kind: "choice", value: "default", options: ["default", "opus"] }];
    c.receive({ v: 1, type: "projects.list", projects: [], settings });
    expect(c.projects().settings).toEqual(settings);
    const tap = Date.now();
    const result = c.open("/h/code/shop", undefined, undefined, "Add a README", undefined, { model: "opus", permissionMode: "plan" });
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    expect([ask.model, ask.permissionMode, "effort" in ask]).toEqual(["opus", "plan", false]);
    await vi.advanceTimersByTimeAsync(5_000);
    c.receive({ v: 1, type: "session.opened", requestId: ask.requestId, sessionId: "s1", hasPrompt: true });
    expect(await result).toEqual({ sessionId: "s1" });
    // The start line counts from the tap, not from the computer's answer.
    expect(openings).toEqual([tap]);
  });

  it("asks to resume anyway only when the person said so", () => {
    const { c, sent } = controls();
    void c.resume(cart, true, "Go on", true);
    void c.resume(cart);
    const asks = sent.filter((m): m is Extract<Outgoing, { type: "session.resume" }> => m.type === "session.resume");
    expect([asks[0]!.anyway, "anyway" in asks[1]!]).toEqual([true, false]);
  });

  it("sends the first prompt with a new session and a resume, and hands it on with the opened session", async () => {
    const sent: Outgoing[] = [];
    const prompts: unknown[] = [];
    const withPrompts = newSessionControls(async m => sent.push(m), (sessionId, _opening, prompt) => prompts.push([sessionId, prompt]));
    const started = withPrompts.open("/h/code/shop", undefined, undefined, "Add a README");
    const resumed = withPrompts.resume(cart, undefined, "Run the tests again");
    const newAsk = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    const resumeAsk = sent.find((m): m is Extract<Outgoing, { type: "session.resume" }> => m.type === "session.resume")!;
    expect(newAsk).toEqual({ type: "session.new", requestId: newAsk.requestId, path: "/h/code/shop", prompt: "Add a README" });
    expect(resumeAsk).toEqual({ type: "session.resume", requestId: resumeAsk.requestId, sessionId: cart.sessionId, prompt: "Run the tests again" });
    withPrompts.receive({ v: 1, type: "session.opened", requestId: newAsk.requestId, sessionId: "s1" });
    withPrompts.receive({ v: 1, type: "session.opened", requestId: resumeAsk.requestId, sessionId: cart.sessionId });
    await Promise.all([started, resumed]);
    expect(prompts).toEqual([["s1", "Add a README"], [cart.sessionId, "Run the tests again"]]);
  });

  it("names a session started in a folder only a conversation ran in by that folder's name", async () => {
    const { c, sent, opened } = controls();
    c.receive({ v: 1, type: "conversations.list", conversations: [{ ...cart, path: "/h/code/shop" }] });
    const result = c.open("/h/code/shop", undefined, undefined, "Go");
    const ask = sent.find((m): m is Extract<Outgoing, { type: "session.new" }> => m.type === "session.new")!;
    c.receive({ v: 1, type: "session.opened", requestId: ask.requestId, sessionId: "s2" });
    await result;
    expect(opened).toEqual([["s2", "shop", "~/code/shop"]]);
  });

  it("adds an older page under the list, and a fresh list replaces it", () => {
    const { c, sent } = controls();
    const at = (sessionId: string, usedAt: number) => ({ ...cart, sessionId, usedAt });
    c.loadConversations();
    c.receive({ v: 1, type: "conversations.list", conversations: [at("a", 30), at("b", 20)], hasMore: true });
    expect(c.conversations()).toMatchObject({ status: "ready", hasMore: true });
    c.loadOlder();
    expect(sent.at(-1)).toEqual({ type: "conversations.get", before: 20, beforeId: "b" });
    c.receive({ v: 1, type: "conversations.list", conversations: [at("b", 20), at("c", 10)] });
    expect(c.conversations().conversations.map(x => x.sessionId)).toEqual(["a", "b", "c"]);
    expect(c.conversations().hasMore).toBeUndefined();
    // Nothing more to ask for.
    c.loadOlder();
    expect(sent.filter(m => m.type === "conversations.get")).toHaveLength(2);
    c.loadConversations();
    c.receive({ v: 1, type: "conversations.list", conversations: [at("d", 40)] });
    expect(c.conversations().conversations.map(x => x.sessionId)).toEqual(["d"]);
  });

  it("keeps a search's matches apart from the list, and drops an answer to an older search", () => {
    vi.useFakeTimers();
    const { c, sent } = controls();
    c.receive({ v: 1, type: "conversations.list", conversations: [cart] });
    c.search(" rate ");
    expect(sent.at(-1)).toEqual({ type: "conversations.get", query: "rate" });
    c.search("limits");
    c.receive({ v: 1, type: "conversations.list", query: "rate", conversations: [{ ...cart, sessionId: "old" }] });
    expect(c.found()).toEqual({ status: "loading", query: "limits", conversations: [] });
    c.receive({ v: 1, type: "conversations.list", query: "limits", conversations: [{ ...cart, sessionId: "lim" }] });
    expect(c.found()).toMatchObject({ status: "ready", query: "limits", conversations: [{ sessionId: "lim" }] });
    expect(c.conversations().conversations).toEqual([cart]);
    // A computer that cannot search never answers one: the search stops waiting.
    c.search("fonts");
    vi.advanceTimersByTime(10_000);
    expect(c.found().status).toBe("no-answer");
    c.search("");
    expect(c.found()).toEqual({ status: "idle", query: "", conversations: [] });
  });

  it("stops waiting for an ask nobody answers once it is too late", async () => {
    vi.useFakeTimers();
    const { c, sent, opened } = controls();
    let resumed: unknown;
    void c.resume(cart).then(result => (resumed = result));
    const started = c.open("/h/code/shop");
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS + LATE_MS - 1);
    expect(resumed).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect([resumed, await started]).toEqual([{ reason: "no-answer" }, { reason: "no-answer" }]);
    // Too late now: an answer after that opens nothing here.
    for (const m of sent) if (m.type === "session.resume" || m.type === "session.new") {
      c.receive({ v: 1, type: "session.opened", requestId: m.requestId, sessionId: cart.sessionId });
    }
    expect(opened).toEqual([]);
  });

  describe("pages of conversations", () => {
    const at = (sessionId: string, usedAt: number) => ({ ...cart, sessionId, usedAt });
    const list = (c: ReturnType<typeof controls>["c"], conversations: Conversation[], more: object = {}) =>
      c.receive({ v: 1, type: "conversations.list", conversations, ...more });
    const ids = (c: ReturnType<typeof controls>["c"]) => c.conversations().conversations.map(x => x.sessionId).join(",");

    it("starts the next page after the oldest one seen, the computer's way", () => {
      expect(lastSeen([at("b", 20), at("a", 30), at("c", 20)])).toEqual({ before: 20, beforeId: "c" });
      expect(lastSeen([])).toBeUndefined();
    });

    it("keeps an older page when the first ask is answered twice, or late after it, from an older computer", () => {
      const { c } = controls();
      // Answered twice: while the computer's index refreshed, then whole.
      c.loadConversations();
      list(c, [at("s10", 10), at("s9", 9), at("s8", 8)], { hasMore: true });
      c.loadOlder();
      list(c, [at("s7", 7)], { hasMore: true });
      list(c, [at("s7", 7), at("s6", 6)]);
      expect(ids(c)).toBe("s10,s9,s8,s7,s6");
      expect(c.conversations().hasMore).toBeUndefined();
      // The first ask's whole answer after Show older was tapped: the older page still goes under it.
      c.loadConversations();
      list(c, [at("s10", 10), at("s9", 9)], { hasMore: true });
      c.loadOlder();
      list(c, [at("s10", 10), at("s9", 9), at("s8", 8)], { hasMore: true });
      expect(c.conversations().status).toBe("loading");
      list(c, [at("s8", 8), at("s7", 7)]);
      expect([ids(c), c.conversations().status]).toEqual(["s10,s9,s8,s7", "ready"]);
    });

    it("tells pages apart by the ask they echo", () => {
      const { c } = controls();
      c.loadConversations();
      list(c, [at("s10", 10), at("s9", 9)], { hasMore: true });
      c.loadOlder();
      // The first ask's later answer names no page: the list's head, while the older page is awaited.
      list(c, [at("s11", 11), at("s10", 10), at("s9", 9)], { hasMore: true });
      expect([ids(c), c.conversations().status]).toEqual(["s11,s10,s9", "loading"]);
      list(c, [at("s8", 8)], { hasMore: true, before: 9, beforeId: "s9" });
      expect([ids(c), c.conversations().hasMore, c.conversations().status]).toEqual(["s11,s10,s9,s8", true, "ready"]);
      c.loadOlder();
      // A late copy of the page before is stale.
      list(c, [at("s8", 8), at("x", 1)], { before: 9, beforeId: "s9" });
      expect([ids(c), c.conversations().hasMore, c.conversations().status]).toEqual(["s11,s10,s9,s8", true, "loading"]);
      list(c, [at("s7", 7)], { before: 8, beforeId: "s8" });
      expect([ids(c), c.conversations().hasMore, c.conversations().status]).toEqual(["s11,s10,s9,s8,s7", undefined, "ready"]);
      // Asked anew, an older page still on its way is stale too.
      c.loadConversations();
      list(c, [at("s7", 7)], { before: 8, beforeId: "s8" });
      expect(c.conversations().status).toBe("loading");
    });
  });
});

describe("lists kept with the cache", () => {
  it("show as last listed at once, keep the conversations' first page, and say when the computer listed anew", () => {
    let changes = 0;
    const project: Project = { path: "/h/code/shop", folder: "~/code/shop", name: "shop" } as Project;
    const conversations = Array.from({ length: 40 }, (_, i) => ({ sessionId: `c${i}`, title: `Talk ${i}`, folder: "~/code", usedAt: 100 - i }));
    const c = newSessionControls(async () => undefined, () => undefined,
      { projects: { status: "ready", projects: [project], parents: [] }, conversations: { status: "ready", conversations } as ConversationsState }, () => changes++);
    expect(c.projects()).toMatchObject({ status: "ready", projects: [project] });
    expect(c.conversations().conversations).toHaveLength(40);
    const kept = c.keep();
    expect(kept.conversations?.conversations).toHaveLength(30);
    expect(kept.conversations?.hasMore).toBe(true);
    c.receive({ v: 1, type: "projects.list", projects: [] });
    expect(changes).toBe(1);
    expect(c.keep().projects?.projects).toEqual([]);
  });

  it("keeps nothing the computer never listed", () => {
    expect(newSessionControls(async () => undefined, () => undefined).keep()).toEqual({});
  });
});

describe("conversations narrowed by a project filter", () => {
  afterEach(() => vi.useRealTimers());

  const shop = { path: "/h/code/shop", name: "shop", folder: "~/code/shop" };
  const site = { path: "/h/code/site", name: "site", folder: "~/code/site" };
  const talk = (sessionId: string, usedAt: number, project = shop): Conversation =>
    ({ sessionId, title: sessionId, folder: project.folder, path: project.path, usedAt });
  const ids = (state: { conversations: Conversation[] }) => state.conversations.map(c => c.sessionId).join(",");

  function controls(filter = [shop], kept = {}) {
    const sent: Outgoing[] = [];
    const c = newSessionControls(async m => sent.push(m), () => undefined, kept, () => undefined, filter);
    const asks = () => sent.filter(m => m.type === "conversations.get");
    const list = (conversations: Conversation[], more: object = {}) => c.receive({ v: 1, type: "conversations.list", conversations, ...more });
    return { c, sent, asks, list };
  }

  it("names the chosen paths on the first page, an older page and a search, but not on a search of all projects", () => {
    const { c, asks, list } = controls([shop, site]);
    const paths = [shop.path, site.path];
    c.loadConversations();
    expect(asks().at(-1)).toEqual({ type: "conversations.get", paths });
    list([talk("a", 9), talk("b", 8, site)], { hasMore: true, paths });
    c.loadOlder();
    expect(asks().at(-1)).toEqual({ type: "conversations.get", paths, before: 8, beforeId: "b" });
    c.search(" rate ");
    expect(asks().at(-1)).toEqual({ type: "conversations.get", query: "rate", paths });
    c.search("rate", true);
    expect(asks().at(-1)).toEqual({ type: "conversations.get", query: "rate" });
    expect(c.found()).toMatchObject({ status: "loading", query: "rate", isEverywhere: true });
  });

  it("shows a new filter's list at once from the All list, and asks once the ticking stops, a search under way too", () => {
    vi.useFakeTimers();
    const { c, asks, list } = controls([]);
    c.loadConversations();
    expect(asks().at(-1)).toEqual({ type: "conversations.get" });
    list([talk("a", 9), talk("b", 8, site), talk("x", 7, { path: "/h/code/x", name: "x", folder: "~/code/x" })], { hasMore: true });
    c.search("a");
    c.setFilter([shop]);
    expect([ids(c.conversations()), c.conversations().status, c.conversations().hasMore]).toEqual(["a", "loading", true]);
    vi.advanceTimersByTime(100);
    c.setFilter([shop, site]);
    expect(ids(c.conversations())).toBe("a,b");
    expect(asks()).toHaveLength(2);
    vi.advanceTimersByTime(250);
    // One ask for the list and one for the search, both narrowed to the filter as it stood when the ticking stopped.
    expect(asks().slice(2)).toEqual([
      { type: "conversations.get", paths: [shop.path, site.path] }, { type: "conversations.get", query: "a", paths: [shop.path, site.path] },
    ]);
    list([talk("a", 9), talk("c", 3, site)], { paths: [site.path, shop.path] });
    expect([ids(c.conversations()), c.conversations().status]).toEqual(["a,c", "ready"]);
  });

  it("keeps an answer for another filter for when it shows again, and a late All answer once the computer has echoed", () => {
    const { c, list } = controls([shop]);
    c.loadConversations();
    list([talk("a", 9)], { paths: [shop.path] });
    c.setFilter([site]);
    expect([ids(c.conversations()), c.conversations().status]).toEqual(["", "loading"]);
    // A later answer to the shop ask, then a late answer to an ask for All: neither is the site list.
    list([talk("a2", 10), talk("a", 9)], { paths: [shop.path] });
    list([talk("a2", 10), talk("b", 8, site)]);
    expect([ids(c.conversations()), c.conversations().status]).toEqual(["", "loading"]);
    c.setFilter([]);
    expect(ids(c.conversations())).toBe("a2,b");
    c.setFilter([shop]);
    expect(ids(c.conversations())).toBe("a2,a");
  });

  it("narrows an older Afar's whole list here, and pages it past the conversations the filter leaves out", () => {
    const { c, asks, list } = controls([shop]);
    c.loadConversations();
    list([talk("s10", 10, site), talk("s9", 9), talk("s8", 8, site)], { hasMore: true });
    expect([ids(c.conversations()), c.conversations().status, c.conversations().hasMore]).toEqual(["s9", "ready", true]);
    c.loadOlder();
    expect(asks().at(-1)).toEqual({ type: "conversations.get", paths: [shop.path], before: 8, beforeId: "s8" });
    list([talk("s7", 7), talk("s6", 6, site)]);
    expect([ids(c.conversations()), c.conversations().status, c.conversations().hasMore]).toEqual(["s9,s7", "ready", undefined]);
    // Its search answers hold every project's matches too.
    c.search("s");
    list([talk("s7", 7), talk("s6", 6, site)], { query: "s" });
    expect(c.found()).toMatchObject({ status: "ready", query: "s", conversations: [{ sessionId: "s7" }] });
    // Back to All, its whole list shows at once.
    c.setFilter([]);
    expect(ids(c.conversations())).toBe("s10,s9,s8");
  });

  it("takes a search's answer only for the search shown: within the same filter, or across all projects", () => {
    const { c, list } = controls([shop]);
    c.loadConversations();
    list([talk("a", 9)], { paths: [shop.path] });
    c.search("cart", true);
    list([talk("a", 9)], { query: "cart", paths: [shop.path] });
    expect(c.found().status).toBe("loading");
    list([talk("a", 9), talk("b", 8, site)], { query: "cart" });
    expect(c.found()).toMatchObject({ status: "ready", isEverywhere: true, conversations: [{ sessionId: "a" }, { sessionId: "b" }] });
    c.search("cart");
    expect(c.found()).toMatchObject({ status: "loading", conversations: [{ sessionId: "a" }] });
    expect(c.found().isEverywhere).toBeUndefined();
    list([talk("a", 9), talk("b", 8, site)], { query: "cart" });
    list([talk("a", 9)], { query: "cart", paths: [site.path] });
    expect(c.found().status).toBe("loading");
    list([talk("a", 9)], { query: "cart", paths: [shop.path] });
    expect(c.found()).toMatchObject({ status: "ready", conversations: [{ sessionId: "a" }] });
  });

  it("keeps the shown filter's list with the cache, and never shows a kept list as another filter's unnarrowed", () => {
    const { c, list } = controls([shop]);
    c.loadConversations();
    list([talk("a", 9)], { paths: [shop.path] });
    const kept = c.keep();
    expect(kept.filterKey).toBe(pathsKey([shop.path]));
    expect(ids(controls([shop], kept).c.conversations())).toBe("a");
    // Kept for one filter: nothing to show for All or another filter until the computer answers.
    expect(controls([], kept).c.conversations().status).toBe("idle");
    expect(controls([site], kept).c.conversations().status).toBe("idle");
    // A kept All list (an older cache names no filter) shows narrowed.
    const all = { conversations: { status: "ready", conversations: [talk("a", 9), talk("b", 8, site)] } as ConversationsState };
    expect(ids(controls([site], all).c.conversations())).toBe("b");
    expect(controls([], all).c.keep().filterKey).toBeUndefined();
  });
});
