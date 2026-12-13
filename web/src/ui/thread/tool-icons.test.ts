import { describe, expect, it } from "vitest";

import { toolIcon } from "./tool-icons";

describe("a tool row's icon", () => {
  it("says what each of Afar's browser tools does to the page", () => {
    expect(toolIcon("mcp__afar__browser_choose_profile")).toBe("chrome");
    expect(toolIcon("mcp__afar__browser_open")).toBe("globe");
    expect(toolIcon("mcp__afar__browser_navigate")).toBe("globe");
    expect(toolIcon("mcp__afar__browser_read")).toBe("eye");
    expect(toolIcon("mcp__afar__browser_find")).toBe("magnifier");
    expect(toolIcon("mcp__afar__browser_act")).toBe("cursorClick");
    expect(toolIcon("mcp__afar__browser_screenshot")).toBe("image");
    expect(toolIcon("mcp__afar__browser_keep_tab")).toBe("chrome");
    expect(toolIcon("mcp__afar__browser_status")).toBe("chrome");
  });

  it("keeps Claude Code's own tools, other browser tools and other MCP tools as they were", () => {
    expect(toolIcon("Bash")).toBe("terminal");
    expect(toolIcon("mcp__playwright__browser_click")).toBe("cursorClick");
    expect(toolIcon("mcp__afar__something_else")).toBe("puzzle");
    expect(toolIcon("mcp__github__create_issue")).toBe("puzzle");
    expect(toolIcon("Mystery")).toBe("wrench");
  });
});
