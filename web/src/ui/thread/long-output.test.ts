import { describe, expect, it } from "vitest";

import { isLongOutput } from "./long-output";

describe("a command's output under it", () => {
  it("shows whole when short", () => {
    expect(isLongOutput("Done.")).toBe(false);
    expect(isLongOutput("One\nTwo\nThree\nFour")).toBe(false);
  });

  it("shows its first lines until tapped when longer than four lines or one long paragraph", () => {
    expect(isLongOutput("One\nTwo\nThree\nFour\nFive")).toBe(true);
    expect(isLongOutput("x".repeat(281))).toBe(true);
  });
});
