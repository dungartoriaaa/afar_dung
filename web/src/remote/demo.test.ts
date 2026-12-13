import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RemoteClient } from "./client";
import { homeEntries, projectGroups } from "../model/home";
import { createDemoClient, DEMO_COMPUTERS, type DemoFeed } from "./demo";

const state = (client: RemoteClient, id: string) => client.sessions().find(s => s.id === id)?.state;
const row = (client: RemoteClient, sessionId: string, id: string) => client.open(sessionId).items().find(i => i.id === id);

describe("the demo client's scripted sessions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("location", { search: "?demo" });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("offers only remotely runnable examples in the live and cached command picker", async () => {
    const client = createDemoClient();
    const listed = await client.commands("s-pricing");
    expect(listed.map(c => c.name)).toEqual(["compact", "review", "context", "deploy-preview"]);
    expect(client.knownCommands("s-pricing")).toEqual(listed);
  });

  it("shows files Claude sent from outside the project as a card, each served by its exact path and no other", () => {
    const client = createDemoClient();
    const card = client.open("s-pricing").items().find(i => i.kind === "step" && i.tool === "SendUserFile");
    const sent = card?.kind === "step" ? card.sent : undefined;
    expect(sent?.files.map(f => f.name)).toEqual(["pricing-yearly.png", "pricing-page.zip"]);
    const got = sent!.files.map(file => client.fileDownload("s-pricing", file.path, file.size));
    const other = client.fileDownload("s-pricing", "/home/dev/scratch/other.png");
    vi.advanceTimersByTime(1_000);
    const bytes = got.map(download => {
      const now = download();
      return now.status === "ready" ? now.bytes : new Uint8Array();
    });
    expect(bytes.map(b => b.length)).toEqual(sent!.files.map(f => f.size));
    expect([...bytes[0]!.subarray(1, 4)].map(c => String.fromCharCode(c)).join("")).toBe("PNG");
    expect([...bytes[1]!.subarray(0, 2)].map(c => String.fromCharCode(c)).join("")).toBe("PK");
    expect(other()).toEqual({ status: "refused", reason: "missing" });
  });

  it("shows one session also visible in the Claude app, so its sheet row and home mark can be seen", () => {
    const client = createDemoClient();
    expect(client.sessions().filter(s => s.alsoVisible).map(s => s.id)).toEqual(["s-pricing"]);
  });

  it("streams the landing-page reply only once its thread is opened, then finishes the edit", () => {
    const client = createDemoClient();
    vi.advanceTimersByTime(10_000);
    expect(state(client, "s-landing")).toBe("working");

    const view = client.open("s-landing");
    vi.advanceTimersByTime(1_000);
    const partial = view.items().find(i => i.id === "c1");
    expect(partial?.kind === "claude" && partial.markdown.length).toBeGreaterThan(0);

    vi.advanceTimersByTime(10_000);
    expect(row(client, "s-landing", "st2")).toMatchObject({ status: "done", title: "Edited src/pages/index.astro" });
    expect(state(client, "s-landing")).toBe("idle");
  });

  it("runs the allowed migration, then asks about a new test file and finishes once it is allowed", async () => {
    const client = createDemoClient();
    await client.answer("s-checkout", { decisionId: "d-migrate", choiceIds: ["yes"] });
    expect(row(client, "s-checkout", "st5")).toMatchObject({ tool: "Bash", status: "running" });

    vi.advanceTimersByTime(10_000);
    expect(row(client, "s-checkout", "st5")).toMatchObject({ status: "done" });
    expect(client.open("s-checkout").decision()).toMatchObject({ kind: "edit", id: "d-test", diff: { isNew: true, added: 7 } });
    expect(state(client, "s-checkout")).toBe("waiting");

    await client.answer("s-checkout", { decisionId: "d-test", choiceIds: ["yes"] });
    expect(client.open("s-checkout").decision()).toBeUndefined();
    expect(row(client, "s-checkout", "st6")).toMatchObject({ status: "done", change: { added: 7, removed: 0 } });
    vi.advanceTimersByTime(2_000);
    expect(state(client, "s-checkout")).toBe("idle");
    expect(row(client, "s-checkout", "c3")).toMatchObject({ kind: "claude" });
  });

  it("clears only the answered request and ignores a stale answer beside the next one", async () => {
    vi.stubGlobal("location", { search: "?demo&feed" });
    const client = createDemoClient();
    const feed = (globalThis as { __afarFeed?: DemoFeed }).__afarFeed!;
    const sessionId = "s-notes";
    try {
      for (const id of ["first", "second"]) {
        feed.ask({ sessionId, id, kind: "tool", tool: "Read", summary: "Read notes", choices: [{ id: "yes", label: "Yes" }] });
      }
      const answer = { decisionId: "first", choiceIds: ["yes"] };
      await client.answer(sessionId, answer);
      await client.answer(sessionId, answer);
      expect(client.open(sessionId).decision()?.id).toBe("second");
      expect(state(client, sessionId)).toBe("waiting");
      expect(feed.answers).toEqual([{ sessionId, answer }]);
    } finally {
      delete (globalThis as { __afarFeed?: DemoFeed }).__afarFeed;
    }
  });

  it.each(["Allow for this session", "Always allow example.net"])("shows the chosen profile and opens the site after %s", async label => {
    const client = createDemoClient();
    const steps = client.open("s-pricing").items().filter(i => i.kind === "step");
    expect(steps.filter(s => s.tool.startsWith("mcp__afar__browser_")).map(s => s.title)).toEqual([
      "Chose Chrome profile “Personal”", "Opened example.com/pricing", "Took a screenshot", "Read the page",
      "Clicked “Yearly”", "Took a screenshot",
    ]);
    const shots = steps.filter(s => s.tool === "mcp__afar__browser_screenshot");
    expect(shots.map(s => s.images?.map(i => i.id))).toEqual([["demo-monthly"], ["demo-yearly"]]);
    const decision = client.open("s-pricing").decision();
    expect(decision).toMatchObject({ kind: "question", id: "d-site", choices: [{ id: "answer" }] });
    expect(decision?.kind === "question" && decision.questions[0]!.text).toBe("Claude wants to open pay.example.net in Personal. Allow example.net?");
    expect(decision?.kind === "question" && decision.questions[0]!.options.map(o => o.label)).toEqual(["Allow for this session", "Always allow example.net", "Not now"]);

    await client.answer("s-pricing", { decisionId: "d-site", choiceIds: ["answer"], answers: [{ labels: [label] }] });
    expect(client.open("s-pricing").decision()).toBeUndefined();
    expect(row(client, "s-pricing", "st8")).toMatchObject({ tool: "mcp__afar__browser_navigate", status: "running" });
    vi.advanceTimersByTime(2_000);
    expect(row(client, "s-pricing", "st8")).toMatchObject({ status: "done", title: "Went to pay.example.net/checkout" });
    expect(state(client, "s-pricing")).toBe("idle");
  });

  it("leaves the new site alone when the person says not now", async () => {
    const client = createDemoClient();
    await client.answer("s-pricing", { decisionId: "d-site", choiceIds: ["answer"], answers: [{ labels: ["Not now"] }] });
    expect(row(client, "s-pricing", "st8")).toBeUndefined();
    expect(row(client, "s-pricing", "c3")).toMatchObject({ kind: "claude" });
    expect(state(client, "s-pricing")).toBe("idle");
  });

  it("goes no further when the migration is refused", async () => {
    const client = createDemoClient();
    await client.answer("s-checkout", { decisionId: "d-migrate", choiceIds: ["no"], text: "Not on dev" });
    vi.advanceTimersByTime(10_000);
    expect(row(client, "s-checkout", "st5")).toBeUndefined();
    expect(client.open("s-checkout").decision()).toBeUndefined();
  });

  it("shows every home state: two computers, projects with live and closed sessions, the home folder's, and enough to search", () => {
    const client = createDemoClient(DEMO_COMPUTERS[1]);
    expect(DEMO_COMPUTERS).toHaveLength(2);
    expect(client.computer()?.name).toBe(DEMO_COMPUTERS[1]);
    client.loadProjects();
    client.loadConversations();
    vi.advanceTimersByTime(2_000);
    const { conversations, hasMore } = client.conversations();
    expect(hasMore).toBe(true);
    const entries = homeEntries(client.sessions(), conversations);
    expect(new Set(entries.map(e => e.state))).toEqual(new Set(["working", "waiting", "idle", "active", "closed"]));
    const groups = projectGroups(entries, client.projects().projects, client.projects().home);
    expect(groups.length).toBeGreaterThanOrEqual(5);
    expect(groups.some(g => g.isHome && g.entries.length > 0)).toBe(true);

    client.loadOlderConversations();
    vi.advanceTimersByTime(1_000);
    expect(client.conversations().conversations.length).toBeGreaterThanOrEqual(30);
    client.searchConversations("signing");
    vi.advanceTimersByTime(1_000);
    expect(client.foundConversations()).toMatchObject({ status: "ready", query: "signing", conversations: [{ sessionId: "c-signing", folder: "~" }] });
  });

  it("narrows its lists to the projects picked, kept per demo computer, with its asks readable for the e2e", () => {
    const client = createDemoClient(DEMO_COMPUTERS[0]);
    client.loadProjects();
    client.loadConversations();
    vi.advanceTimersByTime(2_000);
    const pick = client.projects().projects.filter(p => p.name === "garden" || p.name === "tools").map(({ path, name, folder }) => ({ path, name, folder }));
    client.setProjectFilter(pick);
    // At once from what it holds, then as the computer sends it.
    expect(new Set(client.conversations().conversations.map(c => c.folder))).toEqual(new Set(["~/code/garden", "~/code/tools"]));
    vi.advanceTimersByTime(2_000);
    expect(client.conversations()).toMatchObject({ status: "ready" });
    expect(new Set(client.conversations().conversations.map(c => c.folder))).toEqual(new Set(["~/code/garden", "~/code/tools"]));
    const asks = () => (globalThis as { __afarDemoAsks?: unknown[] }).__afarDemoAsks ?? [];
    const paths = pick.map(p => p.path);
    expect(asks().at(-1)).toEqual({ type: "conversations.get", paths });
    // Needs you still has a waiting session outside the filter to show.
    expect(client.sessions().some(s => s.state === "waiting" && !pick.some(p => p.folder === s.folder))).toBe(true);
    client.searchConversations("the");
    client.searchConversations("the", true);
    expect(asks().slice(-2)).toEqual([{ type: "conversations.get", query: "the", paths }, { type: "conversations.get", query: "the" }]);
    vi.advanceTimersByTime(1_000);
    expect(client.foundConversations()).toMatchObject({ status: "ready", isEverywhere: true });
    expect(client.foundConversations().conversations.some(c => c.folder === "~/code/site")).toBe(true);
    // Kept for that demo computer alone, as after a reload.
    expect(createDemoClient(DEMO_COMPUTERS[0]).projectFilter()).toEqual(pick);
    expect(createDemoClient(DEMO_COMPUTERS[1]).projectFilter()).toEqual([]);
    client.setProjectFilter([]);
    expect(createDemoClient(DEMO_COMPUTERS[0]).projectFilter()).toEqual([]);
  });

  it("reads a closed conversation's transcript, and resuming it with a prompt runs that prompt", async () => {
    const client = createDemoClient();
    expect(client.open("c-cache").items().map(i => i.kind)).toEqual(["user", "step", "claude"]);
    const result = client.resumeSession({ sessionId: "c-cache", title: "Cache the product images", folder: "~/code/shop-api", usedAt: 1 }, undefined, "Also the thumbnails");
    expect(client.open("c-cache").items().at(-1)).toMatchObject({ kind: "user", text: "Also the thumbnails" });
    vi.advanceTimersByTime(1_000);
    expect(await result).toEqual({ sessionId: "c-cache" });
    vi.advanceTimersByTime(2_500);
    expect(state(client, "c-cache")).toBe("working");
    vi.advanceTimersByTime(20_000);
    expect(state(client, "c-cache")).toBe("idle");
  });

  it("wakes a closed conversation with nothing sent, and finds it by its id as the computer does", async () => {
    const client = createDemoClient();
    const before = client.open("c-cache").items().length;
    const result = client.resumeSession({ sessionId: "c-cache", title: "", folder: "", usedAt: 1 });
    vi.advanceTimersByTime(3_000);
    expect(await result).toEqual({ sessionId: "c-cache" });
    expect(client.open("c-cache").items()).toHaveLength(before);
    expect(client.sessions().find(s => s.id === "c-cache")).toMatchObject({ title: "Cache the product images", folder: "~/code/shop-api", state: "idle" });
  });

  it("resumes with a file of any type, shown with the prompt", async () => {
    const client = createDemoClient();
    const file = { id: "f1", name: "dump.bin", size: 4, type: "application/octet-stream", file: new Blob(["abcd"]) } as never;
    const result = client.resumeSession({ sessionId: "c-cache", title: "Cache the product images", folder: "~/code/shop-api", usedAt: 1 }, undefined,
      "Read this dump", undefined, { photos: [], files: [file] });
    expect(client.open("c-cache").items().at(-1)).toMatchObject({ kind: "user", text: "Read this dump", files: ["dump.bin"] });
    vi.advanceTimersByTime(1_000);
    expect(await result).toEqual({ sessionId: "c-cache" });
  });

  it("asks before resuming in a folder Claude Code has not trusted", async () => {
    const client = createDemoClient();
    const brush = { sessionId: "c-brush", title: "Try a canvas brush engine", folder: "~/code/sketchbook", usedAt: 1, isTrusted: false };
    expect(await client.resumeSession(brush, undefined, "Add a pencil")).toEqual({ reason: "not-trusted" });
  });

  it("opens the home folder after the trust question each time, as a session with no window", async () => {
    const client = createDemoClient();
    expect(await client.openSession("/home/dev", undefined, undefined, "Tidy the desktop")).toEqual({ reason: "not-trusted" });
    const opened = client.openSession("/home/dev", undefined, true, "Tidy the desktop");
    vi.advanceTimersByTime(3_000);
    const result = await opened;
    expect("sessionId" in result && client.sessions().find(s => s.id === result.sessionId)?.surface).toBe("background");
    const downloads = { sessionId: "c-downloads", title: "Clean up the Downloads folder", folder: "~", path: "/home/dev", usedAt: 1, isTrusted: false };
    expect(await client.resumeSession(downloads, undefined, "Again")).toEqual({ reason: "not-trusted" });
  });

  it("starts a new session with its first prompt in a project", async () => {
    const client = createDemoClient();
    const result = client.openSession("/home/dev/code/garden", undefined, undefined, "Add a frost warning");
    vi.advanceTimersByTime(1_000);
    const opened = await result;
    expect("sessionId" in opened).toBe(true);
    if (!("sessionId" in opened)) return;
    expect(client.open(opened.sessionId).items()).toMatchObject([{ kind: "user", text: "Add a frost warning", from: "phone" }]);
    vi.advanceTimersByTime(2_500);
    expect(client.sessions().find(s => s.id === opened.sessionId)?.folder).toBe("~/code/garden");
  });

  it("offers Claude Desktop and a terminal per account, and starts a session where it was picked", async () => {
    const client = createDemoClient();
    expect(client.environments().map(e => [e.id, e.canStart])).toEqual([["desktop", true], ["terminal", true], ["vscode", false]]);
    expect(client.accounts()).toHaveLength(2);
    const inDesktop = client.openSession("/home/dev/code/garden", undefined, undefined, "Add a frost warning", undefined, undefined, undefined, "desktop");
    const inTerminal = client.openSession("/home/dev/code/garden", undefined, undefined, "Water the beds", "personal", undefined, undefined, "terminal");
    vi.advanceTimersByTime(3_000);
    const [desk, term] = await Promise.all([inDesktop, inTerminal]);
    if (!("sessionId" in desk) || !("sessionId" in term)) throw new Error("not opened");
    const listed = (id: string) => client.sessions().find(s => s.id === id);
    expect([listed(desk.sessionId)?.surface, listed(term.sessionId)?.surface, listed(term.sessionId)?.accountId]).toEqual(["desktop", "cli", "personal"]);
  });

  it("starts a new session with the photos and files its first prompt carries", async () => {
    const client = createDemoClient();
    const photo = { id: "p-frost", bytes: new Uint8Array([1]), type: "image/png" as const, url: "blob:p-frost" };
    const file = { id: "f-notes", name: "notes.txt", size: 3, file: new Blob(["abc"]) };
    const result = client.openSession("/home/dev/code/garden", undefined, undefined, "What is wrong here?", undefined, undefined, { photos: [photo], files: [file] });
    vi.advanceTimersByTime(1_000);
    const opened = await result;
    if (!("sessionId" in opened)) throw new Error("not opened");
    expect(client.open(opened.sessionId).items()).toMatchObject([{ kind: "user", text: "What is wrong here?", imageIds: ["p-frost"], files: ["notes.txt"] }]);
  });

  it("names each session's permission mode as Claude Code sends it, so the phone shows it in its own words", () => {
    const client = createDemoClient();
    const modes = client.sessions().map(s => client.settings(s.id)().rows.find(r => r.key === "permissionMode")?.value);
    expect(modes.length).toBeGreaterThan(0);
    for (const mode of modes) expect(["default", "acceptEdits", "plan", "auto", "dontAsk", "bypassPermissions"]).toContain(mode);
  });
});
