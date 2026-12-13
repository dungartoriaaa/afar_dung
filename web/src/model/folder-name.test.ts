import { describe, expect, it } from "vitest";

import { browsedProject, folderNameProblem, insideFolder, refusalKey, sessionName } from "./folder-name";

describe("folderNameProblem", () => {
  it("accepts an ordinary name, trimmed", () => {
    expect(folderNameProblem("  my shop-2  ")).toBeUndefined();
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    [".", "dots"],
    [" .. ", "dots"],
    ["a".repeat(81), "long"],
    ["a/b", "chars"],
    ["a\b", "chars"],
    ["what?", "chars"],
    ["a|b", "chars"],
    ["tab\tname", "chars"],
  ])("refuses %j as %s", (name, problem) => {
    expect(folderNameProblem(name)).toBe(problem);
  });

  it("allows exactly 80 characters", () => {
    expect(folderNameProblem("a".repeat(80))).toBeUndefined();
  });
});

describe("refusalKey", () => {
  it("names each known reason and falls back for the rest", () => {
    expect(refusalKey("exists")).toBe("newSession.refused.exists");
    expect(refusalKey("not-folder")).toBe("newSession.refused.not-folder");
    expect(refusalKey("no-account")).toBe("newSession.refused.no-account");
    expect(refusalKey("no-answer")).toBe("newSession.refused.no-answer");
    expect(refusalKey("home-folder")).toBe("newSession.refused.home-folder");
    expect(refusalKey("root")).toBe("newSession.refused.root");
    expect(refusalKey("missing")).toBe("newSession.refused.missing");
    expect(refusalKey("gone")).toBe("newSession.refused.gone");
    expect(refusalKey("failed")).toBe("newSession.refused.failed");
    expect(refusalKey("something-new")).toBe("newSession.refused.failed");
  });

  it("says why a start could not go on and how to fix it, on the CLI and in Claude Desktop", () => {
    for (const reason of ["signed-out", "onboarding", "claude-old", "not-started", "desktop-unavailable", "desktop-unlinked",
      "desktop-account", "desktop-resume", "needs-prompt", "no-desktop", "no-cli", "prompt-too-long"]) {
      expect(refusalKey(reason)).toBe(`newSession.refused.${reason}`);
    }
  });
});

describe("sessionName", () => {
  it("is the title, or the folder's last part before there is one", () => {
    expect(sessionName({ title: "Fix rounding", folder: "~/code/shop" })).toBe("Fix rounding");
    expect(sessionName({ title: "", folder: "~/code/shop" })).toBe("shop");
    expect(sessionName({ title: " ", folder: "D:\\Work\\garden\\" })).toBe("garden");
    expect(sessionName({ title: "" })).toBe("");
  });

  it("reads a title that is only a path as its last folder, and leaves a slash command or words alone", () => {
    expect(sessionName({ title: "/home/dev/WORKSPACE/shop-api", folder: "~/WORKSPACE/shop-api" })).toBe("shop-api");
    expect(sessionName({ title: "C:\\Users\\dev\\code\\garden\\", folder: "~" })).toBe("garden");
    expect(sessionName({ title: "~/code/site" })).toBe("site");
    expect(sessionName({ title: "/review" })).toBe("/review");
    expect(sessionName({ title: "Fix /api/orders paging" })).toBe("Fix /api/orders paging");
  });
});

describe("browsedProject", () => {
  const state = { status: "ready" as const, path: "D:\\Work\\api", folder: "D:\\Work\\api", folders: [], canOpen: true, places: [], truncated: false };

  it("is the listed folder as a row, named by its last part", () => {
    expect(browsedProject({ ...state, isTrusted: false })).toEqual({ path: "D:\\Work\\api", folder: "D:\\Work\\api", name: "api", isTrusted: false });
  });

  it("is nothing at the start, while loading, or for a folder that could not be read", () => {
    const { path: _, ...start } = state;
    for (const s of [start, { ...state, status: "loading" as const }, { ...state, status: "unreadable" as const }]) expect(browsedProject(s)).toBeUndefined();
  });
});

describe("insideFolder", () => {
  it("joins with the separator the folder already shows", () => {
    expect(insideFolder("~/code", "shop")).toBe("~/code/shop");
    expect(insideFolder("D:\\Work", "shop")).toBe("D:\\Work\\shop");
    expect(insideFolder("D:\\", "Work")).toBe("D:\\Work");
    expect(insideFolder("/", "home")).toBe("/home");
    expect(insideFolder("~", "code")).toBe("~/code");
  });
});
