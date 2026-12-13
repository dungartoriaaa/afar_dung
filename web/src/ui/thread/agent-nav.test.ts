import { describe, expect, it } from "vitest";

import { agentNav } from "./agent-nav";
import { knownFromRow } from "./agent-opener";

describe("agentNav", () => {
  it("goes back from a nested agent to its parent, and from one picked in the list to the list", () => {
    const nav = agentNav();
    nav.open({ id: "a" }, true);
    nav.push({ id: "b", known: { description: "Look" } });
    expect([nav.current()?.id, nav.canGoBack()]).toEqual(["b", true]);
    expect(nav.back()).toBe(true);
    expect(nav.current()?.id).toBe("a");
    expect([nav.canGoBack(), nav.back(), nav.current()]).toEqual([true, false, undefined]);
  });

  it("has no way back from an agent opened in the thread", () => {
    const nav = agentNav();
    nav.open({ id: "a" });
    expect(nav.canGoBack()).toBe(false);
    nav.push({ id: "b" });
    nav.clear();
    expect([nav.current(), nav.canGoBack()]).toEqual([undefined, false]);
  });
});

describe("knownFromRow", () => {
  it("reads the type and task from an Agent row's title", () => {
    expect(knownFromRow("Explore: Look in the order module", "running", 5)).toEqual(
      { description: "Look in the order module", type: "Explore", status: "running", startedAt: 5 });
    // Claude Code names an untyped one by the tool: no type to show.
    expect(knownFromRow("Agent: Dig", "done", 5)).toEqual({ description: "Dig", status: "done", startedAt: 5 });
    expect(knownFromRow("Dig: the plan", "done", 5).type).toBe("Dig");
    expect(knownFromRow("Plain words", "done", 5).description).toBe("Plain words");
  });
});
