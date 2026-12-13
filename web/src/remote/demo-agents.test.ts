import { createRoot } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDemoClient, type DemoCues } from "./demo";

const cues = () => (globalThis as { __afarDemo?: DemoCues }).__afarDemo!;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the agents scene", () => {
  it("runs three agents, ends the turn with one in the background, then shows that one's end in the thread", () => createRoot(dispose => {
    vi.useFakeTimers();
    vi.stubGlobal("location", { search: "?demo&scene=agents&clean", origin: "http://127.0.0.1:5175" });
    const client = createDemoClient();
    const view = client.open("s-agents");
    const working = () => view.agents().filter(a => a.status === "running").map(a => a.id);
    expect(working()).toEqual(["ag-tests", "ag-rounding", "ag-docs"]);
    const docs = client.agent("s-agents", "ag-docs");
    vi.advanceTimersByTime(400);
    expect(docs().status).toBe("ready");
    cues().step("foreground-done");
    expect(working()).toEqual(["ag-docs"]);
    expect(client.sessions().find(s => s.id === "s-agents")).toMatchObject({ state: "idle", agents: 1 });
    cues().step("background-done");
    expect(working()).toEqual([]);
    const note = view.items().at(-1);
    expect(note).toMatchObject({ kind: "note", note: "agent", agentId: "ag-docs", status: "done" });
    const now = docs();
    expect(now.status === "ready" && [now.agent.status, now.agent.report?.slice(0, 26)]).toEqual(["done", "Two endpoints differ from "]);
    dispose();
  }));

  it("fills up to 20 agents of 200 steps, and streams one agent's step at a time", () => createRoot(dispose => {
    vi.useFakeTimers();
    vi.stubGlobal("location", { search: "?demo&scene=agents&clean", origin: "http://127.0.0.1:5175" });
    const client = createDemoClient();
    const view = client.open("s-agents");
    cues().step("load");
    expect(view.agents()).toHaveLength(20);
    const first = client.agent("s-agents", "ag-L0");
    vi.advanceTimersByTime(400);
    expect(first().status).toBe("ready");
    const before = view.agents();
    cues().step("tick");
    const now = first();
    expect(now.status === "ready" && [now.agent.steps.length, now.agent.skipped, now.agent.steps.at(-1)!.status]).toEqual([200, 1, "running"]);
    for (let i = 0; i < 9; i++) cues().step("tick");
    // The list follows every tenth step, and only the agents that changed get new rows.
    expect(view.agents().filter((agent, i) => agent !== before[i]).map(agent => agent.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `ag-L${i}`));
    dispose();
  }));
});
