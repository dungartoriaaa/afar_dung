import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { homeEntries, needsYou, projectGroups } from "../model/home";
import type { RemoteClient } from "./client";
import { createDemoClient, type DemoCues } from "./demo";
import { demoScene, SCENES } from "./demo-scenes";

const cues = () => (globalThis as { __afarDemo?: DemoCues }).__afarDemo!;
const row = (client: RemoteClient, sessionId: string, id: string) => client.open(sessionId).items().find(i => i.id === id);
const state = (client: RemoteClient, id: string) => client.sessions().find(s => s.id === id)?.state;

function inScene(name: string): RemoteClient {
  vi.stubGlobal("location", { search: `?demo&scene=${name}&clean`, origin: "http://127.0.0.1:5175" });
  return createDemoClient();
}

describe("the demo's scenes for the README clips", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (globalThis as { __afarDemo?: DemoCues }).__afarDemo;
  });

  it("knows every scene the storyboard names, and none without ?scene", () => {
    for (const name of SCENES) expect(demoScene(`?demo&scene=${name}`)).toBeDefined();
    expect(demoScene("?demo")).toBeUndefined();
    expect(demoScene("?demo&scene=nope")).toBeUndefined();
  });

  it("leaves the usual demo without cues", () => {
    vi.stubGlobal("location", { search: "?demo" });
    createDemoClient();
    expect((globalThis as { __afarDemo?: DemoCues }).__afarDemo).toBeUndefined();
  });

  it("leave-on-time: tests, a migration allowed on the phone, then the finished turn with its changes", async () => {
    const client = inScene("leave-on-time");
    expect(demoScene("?scene=leave-on-time")?.computers).toEqual(["build-01"]);
    expect(state(client, "s-cents")).toBe("working");
    expect(client.open("s-cents").tasks().find(t => t.status === "in_progress")?.text).toBe("Add a migration for stored totals");

    cues().step("tests");
    expect(row(client, "s-cents", "st4")).toMatchObject({ tool: "Bash", title: "Run npm test", status: "running" });
    cues().step("tests-done");
    expect(row(client, "s-cents", "st4")).toMatchObject({ title: "Ran npm test", status: "done" });
    vi.advanceTimersByTime(5_000);
    expect(row(client, "s-cents", "c2")).toMatchObject({ markdown: "Tests pass. Next, the migration for stored totals." });

    cues().step("ask");
    const decision = client.open("s-cents").decision();
    expect(decision).toMatchObject({ kind: "command", command: "npm run migrate:dev -- --step 0042", cwd: "~/code/shop-api" });
    // The choices the mod offers a phone: the computer's own, a lasting rule held.
    expect(decision && "choices" in decision && decision.choices.map(c => [c.label, c.isLasting === true])).toEqual([["Yes", false],
      ["Yes, and don't ask again for npm run migrate:dev commands in ~/code/shop-api", true], ["No, and tell Claude what to do differently", false]]);

    await client.answer("s-cents", { decisionId: "d-migrate", choiceIds: ["yes"] });
    expect(client.open("s-cents").decision()).toBeUndefined();
    expect(row(client, "s-cents", "st5")).toMatchObject({ title: "Run npm run migrate:dev -- --step 0042", status: "running" });
    cues().step("migrated");
    expect(row(client, "s-cents", "st5")).toMatchObject({ title: "Ran npm run migrate:dev -- --step 0042", status: "done" });

    cues().step("done");
    expect(state(client, "s-cents")).toBe("idle");
    expect(row(client, "s-cents", "c3")).toMatchObject({ markdown: "Done. Totals round once now, and a test covers the coupon case." });
    const changed = client.open("s-cents").items().flatMap(i => (i.kind === "step" && i.change ? [i.change] : []));
    expect(changed).toHaveLength(3);
    expect(changed.reduce((sum, c) => sum + c.added, 0)).toBe(31);
    expect(changed.reduce((sum, c) => sum + c.removed, 0)).toBe(7);
    expect(client.open("s-cents").tasks().every(t => t.status === "completed")).toBe(true);

    await client.sendPrompt("s-cents", "Open a draft PR");
    expect(client.open("s-cents").items().at(-1)).toMatchObject({ kind: "user", text: "Open a draft PR", from: "phone" });
    expect(state(client, "s-cents")).toBe("working");
  });

  it("approve: the second decision answered at the computer leaves the phone and writes the file", async () => {
    const client = inScene("approve");
    await client.answer("s-checkout", { decisionId: "d-migrate", choiceIds: ["yes"] });
    cues().step("migrated");
    expect(row(client, "s-checkout", "st5")).toMatchObject({ status: "done" });
    cues().step("ask-test");
    expect(client.open("s-checkout").decision()).toMatchObject({ kind: "edit", id: "d-test", diff: { isNew: true, added: 7 } });

    cues().resolveElsewhere("d-test");
    expect(client.open("s-checkout").decision()).toBeUndefined();
    expect(row(client, "s-checkout", "st6")).toMatchObject({ title: "Wrote src/order/totals.test.ts", change: { added: 7, removed: 0 } });
    expect(() => cues().resolveElsewhere("d-test")).toThrow();

    cues().step("done");
    vi.advanceTimersByTime(5_000);
    expect(state(client, "s-checkout")).toBe("idle");
  });

  it("home: one session needs you, shop holds a working and a closed one, and a search finds the old one", async () => {
    const client = inScene("home");
    client.loadProjects();
    client.loadConversations();
    vi.advanceTimersByTime(2_000);
    const entries = homeEntries(client.sessions(), client.conversations().conversations);
    expect(needsYou(entries).map(e => e.title)).toEqual(["Check the pricing page"]);
    const groups = projectGroups(entries, client.projects().projects, client.projects().home);
    expect(groups.map(g => g.name)).toEqual(["shop", "site", "tools", "garden"]);
    expect(groups[0]!.entries.map(e => [e.title, e.state])).toEqual([["Paginate the orders endpoint", "working"], ["Cache the product images", "closed"]]);

    client.searchConversations("cache");
    vi.advanceTimersByTime(1_000);
    expect(client.foundConversations().conversations.map(c => c.title)).toEqual(["Cache the product images"]);

    const opened = client.openSession("/home/dev/code/site", undefined, undefined, "Self-host the web fonts");
    vi.advanceTimersByTime(3_500);
    const result = await opened;
    if (!("sessionId" in result)) throw new Error("not opened");
    expect(state(client, result.sessionId)).toBe("working");
    cues().step("first-row");
    expect(client.open(result.sessionId).items().map(i => i.kind)).toEqual(["user", "step", "step"]);
  });

  it("chrome: shows the chosen profile, then every browser step, then a new site the person declines", async () => {
    const client = inScene("chrome");
    expect(client.open("s-pricing").decision()).toBeUndefined();
    expect(row(client, "s-pricing", "profile-report")).toMatchObject({ kind: "claude", markdown: expect.stringContaining("Work Chrome profile") });
    expect(row(client, "s-pricing", "st1")).toMatchObject({ title: "Chose Chrome profile “Work”" });
    expect(client.sessions()[0]?.chrome).toEqual({ profile: "Work", isConnected: true });

    for (const cue of ["opened", "shot-monthly", "click", "shot-yearly", "console", "network"]) cues().step(cue);
    const titles = client.open("s-pricing").items().filter(i => i.kind === "step").map(i => i.kind === "step" && i.title);
    expect(titles).toEqual(["Chose Chrome profile “Work”", "Opened example.com/pricing", "Took a screenshot", "Clicked “Yearly”",
      "Took a screenshot", "Read the page's console", "Looked at network requests"]);

    cues().step("site");
    const decision = client.open("s-pricing").decision();
    expect(decision?.kind === "question" && decision.questions[0]).toMatchObject({
      text: "Claude wants to open pay.example.net in Work. Allow example.net?",
      options: ["Allow for this session", "Always allow example.net", "Not now"].map(label => ({ id: label, label })),
    });
    await client.answer("s-pricing", { decisionId: "d-site", choiceIds: ["answer"], answers: [{ labels: ["Not now"] }] });
    expect(row(client, "s-pricing", "c3")).toMatchObject({ markdown: "I won't open example.net. The pricing page itself is right." });
    expect(state(client, "s-pricing")).toBe("idle");
  });

  it("refuses a step the scene does not have, so a recorder typo fails loudly", () => {
    inScene("approve");
    expect(() => cues().step("nope")).toThrow(/no step/);
  });

  it("posts what appears on the phone to the page around it, for the stage's computer", async () => {
    const posted: { type: string }[] = [];
    vi.stubGlobal("window", { parent: { postMessage: (message: { source: string; type: string }) => posted.push(message) } });
    const client = inScene("leave-on-time");
    cues().step("tests");
    cues().step("ask");
    await client.answer("s-cents", { decisionId: "d-migrate", choiceIds: ["yes"] });
    await client.sendPrompt("s-cents", "Open a draft PR");
    expect(posted.map(m => m.type)).toEqual(["row", "decision", "cleared", "row", "prompt"]);
    expect(posted.every(m => (m as { source?: string }).source === "afar-demo")).toBe(true);
  });
});
