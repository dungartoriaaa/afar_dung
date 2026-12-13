import { describe, expect, it } from "vitest";

import { TITLE_MAX, archivedStatus, canArchive, changeReason, cleanTitle, pinnedFirst, withPin } from "./session-actions";

const rows = (...ids: string[]) => ids.map(id => ({ id }));

describe("a new session name", () => {
  it("is trimmed and kept on one line", () => {
    expect(cleanTitle("  Fix the footer  ")).toBe("Fix the footer");
    expect(cleanTitle("Fix the\nfooter\r\n links")).toBe("Fix the footer links");
  });

  it("is refused when empty or longer than the computer keeps", () => {
    expect(cleanTitle("   ")).toBeUndefined();
    expect(cleanTitle("\n")).toBeUndefined();
    expect(cleanTitle("a".repeat(TITLE_MAX))).toBe("a".repeat(TITLE_MAX));
    expect(cleanTitle("a".repeat(TITLE_MAX + 1))).toBeUndefined();
  });
});

describe("pinned sessions", () => {
  it("come first in the computer's pin order, out of the rest", () => {
    const { pinned, rest } = pinnedFirst(rows("a", "b", "c", "d"), ["c", "a"]);
    expect(pinned.map(e => e.id)).toEqual(["c", "a"]);
    expect(rest.map(e => e.id)).toEqual(["b", "d"]);
  });

  it("show only where the device has a row for them", () => {
    expect(pinnedFirst(rows("a", "b"), ["z", "b"]).pinned.map(e => e.id)).toEqual(["b"]);
    expect(pinnedFirst(rows("a"), []).rest.map(e => e.id)).toEqual(["a"]);
  });

  it("put a new pin first and take an unpinned one out", () => {
    expect(withPin(["a", "b"], "c", true)).toEqual(["c", "a", "b"]);
    expect(withPin(["a", "b"], "b", true)).toEqual(["b", "a"]);
    expect(withPin(["a", "b"], "a", false)).toEqual(["b"]);
  });
});

describe("a computer's reason", () => {
  it("reads as itself when known and as a plain failure when not", () => {
    expect(changeReason("running")).toBe("running");
    expect(changeReason("no-desktop")).toBe("no-desktop");
    expect(changeReason("something-new")).toBe("failed");
    expect(changeReason(undefined)).toBe("failed");
  });
});

describe("archive", () => {
  it("is offered for a Claude Desktop session, live there or closed, and never for a terminal one", () => {
    expect(canArchive({ surface: "desktop" })).toBe(true);
    expect(canArchive({ isDesktop: true })).toBe(true);
    expect(canArchive({ surface: "cli", isDesktop: true })).toBe(false);
    expect(canArchive({ surface: "vscode" })).toBe(false);
    expect(canArchive({})).toBe(false);
  });

  it("reads the computer's reason for an empty Archived list, anything new as failed", () => {
    expect(archivedStatus(undefined)).toBe("ready");
    expect(archivedStatus("no-desktop")).toBe("no-desktop");
    expect(archivedStatus("something-new")).toBe("failed");
    expect(changeReason("no-archive")).toBe("no-archive");
  });
});
