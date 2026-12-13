import { describe, expect, it } from "vitest";

import { stepLabel } from "./tool-names";

describe("a tool row's name", () => {
  it("reads an MCP tool in words with its server as a tag, never the raw name", () => {
    expect(stepLabel("mcp__planner__update_plan", "mcp__planner__update_plan")).toEqual({ title: "Update plan", server: "planner" });
    expect(stepLabel("Update plan", "mcp__planner__update_plan")).toEqual({ title: "Update plan", server: "planner" });
    expect(stepLabel("", "mcp__plugin_notes_notes__searchIssues")).toEqual({ title: "Search issues", server: "notes" });
  });

  it("keeps Claude's label for other tools, and Afar's own tools need no tag", () => {
    expect(stepLabel("Ran npm test", "Bash")).toEqual({ title: "Ran npm test" });
    expect(stepLabel("Opened example.com", "mcp__afar__browser_open")).toEqual({ title: "Opened example.com" });
  });
});
