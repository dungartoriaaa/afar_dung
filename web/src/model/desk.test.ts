import { describe, expect, it } from "vitest";

import { choiceKey, clampPanel, deskShortcut, isUnread, markSeen, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, SEEN_MOST, panelTabOf } from "./desk";
import type { HomeEntry } from "./home";

const entry = (id: string, state: HomeEntry["state"], usedAt = 100, title = id): HomeEntry =>
  ({ id, title, folder: "~/code/shop", usedAt, state });

const keys = (key: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

describe("clampPanel", () => {
  it("keeps the panel inside its range", () => {
    expect(clampPanel(100)).toBe(PANEL_MIN);
    expect(clampPanel(900)).toBe(PANEL_MAX);
    expect(clampPanel(401.6)).toBe(402);
  });
  it("starts at the default from anything unreadable", () => {
    expect(clampPanel(Number("wide"))).toBe(PANEL_DEFAULT);
  });
});

describe("deskShortcut", () => {
  it("reads Ctrl off a Mac and Cmd on one", () => {
    expect(deskShortcut(keys("k", { ctrlKey: true }), false)).toBe("search");
    expect(deskShortcut(keys("K", { metaKey: true }), true)).toBe("search");
    expect(deskShortcut(keys("k", { metaKey: true }), false)).toBeUndefined();
    expect(deskShortcut(keys("k", { ctrlKey: true }), true)).toBeUndefined();
  });
  it("starts a session with Shift+O in a tab, and with N too only in the installed app", () => {
    expect(deskShortcut(keys("O", { ctrlKey: true, shiftKey: true }), false)).toBe("new");
    expect(deskShortcut(keys("o", { metaKey: true, shiftKey: true }), true)).toBe("new");
    expect(deskShortcut(keys("n", { ctrlKey: true }), false)).toBeUndefined();
    expect(deskShortcut(keys("n", { ctrlKey: true }), false, true)).toBe("new");
    expect(deskShortcut(keys("k", { ctrlKey: true, shiftKey: true }), false)).toBeUndefined();
  });
  it("refreshes with Alt+R, Option+R on a Mac, leaving the browser's own reload keys alone", () => {
    expect(deskShortcut(keys("r", { altKey: true }), false)).toBe("refresh");
    expect(deskShortcut({ ...keys("®", { altKey: true }), code: "KeyR" }, true)).toBe("refresh");
    expect(deskShortcut(keys("r", { ctrlKey: true }), false)).toBeUndefined();
    expect(deskShortcut(keys("R", { ctrlKey: true, shiftKey: true }), false)).toBeUndefined();
    expect(deskShortcut(keys("r", { metaKey: true }), true)).toBeUndefined();
    expect(deskShortcut(keys("R", { altKey: true, shiftKey: true }), false)).toBeUndefined();
  });
  it("knows search, sidebar and panel, and nothing with other modifiers", () => {
    expect(deskShortcut(keys("b", { ctrlKey: true }), false)).toBe("sidebar");
    expect(deskShortcut(keys(".", { ctrlKey: true }), false)).toBe("panel");
    expect(deskShortcut(keys("b", { ctrlKey: true, shiftKey: true }), false)).toBeUndefined();
    expect(deskShortcut(keys("x", { ctrlKey: true }), false)).toBeUndefined();
    expect(deskShortcut(keys("k"), false)).toBeUndefined();
  });
});

describe("unread", () => {
  const seen = { since: 50, at: { c: 120 } };
  it("marks a session at rest that changed since it was last seen, or since the record began", () => {
    expect(isUnread(entry("c", "idle", 150), seen)).toBe(true);
    expect(isUnread(entry("c", "idle", 110), seen)).toBe(false);
    expect(isUnread(entry("d", "closed", 60), seen)).toBe(true);
    expect(isUnread(entry("d", "closed", 40), seen)).toBe(false);
  });
  it("clears once any device opened it, up to the activity that device showed", () => {
    // Never opened here: another device's mark, kept by the computer, is enough.
    expect(isUnread({ ...entry("d", "idle", 150), seenAt: 150 }, seen)).toBe(false);
    expect(isUnread({ ...entry("d", "idle", 150), seenAt: 140 }, seen)).toBe(true);
    // A mark older than this phone's own look changes nothing.
    expect(isUnread({ ...entry("c", "idle", 110), seenAt: 60 }, seen)).toBe(false);
  });
  it("leaves working and waiting sessions to their own mark", () => {
    expect(isUnread(entry("a", "working", 900), seen)).toBe(false);
    expect(isUnread(entry("b", "waiting", 900), seen)).toBe(false);
  });
  it("records a look only forward, and keeps the newest looks", () => {
    expect(markSeen(seen, "c", 100)).toBe(seen);
    expect(markSeen(seen, "c", 200).at.c).toBe(200);
    let many = { since: 0, at: {} as Record<string, number> };
    for (let i = 0; i <= SEEN_MOST; i++) many = markSeen(many, `s${i}`, i + 1);
    expect(Object.keys(many.at)).toHaveLength(SEEN_MOST);
    expect(many.at.s0).toBeUndefined();
  });
});

describe("choiceKey", () => {
  const key = (k: string, mods = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });
  it("picks a choice by its number", () => {
    expect(choiceKey(key("1"), false, 3)).toBe(0);
    expect(choiceKey(key("3"), false, 3)).toBe(2);
  });
  it("leaves the decision untouched when a dialog or menu owns the keyboard", () => {
    expect(choiceKey(key("1"), false, 3, true)).toBeUndefined();
  });
  it("leaves typing, modified keys and numbers past the choices alone", () => {
    expect(choiceKey(key("1"), true, 3)).toBeUndefined();
    expect(choiceKey(key("1", { ctrlKey: true }), false, 3)).toBeUndefined();
    expect(choiceKey(key("4"), false, 3)).toBeUndefined();
    expect(choiceKey(key("0"), false, 3)).toBeUndefined();
    expect(choiceKey(key("a"), false, 3)).toBeUndefined();
  });
});

describe("panelTabOf", () => {
  it("keeps the tab picked for a session this visit, closed included", () => {
    expect(panelTabOf({ a: "files", b: undefined }, "a", true)).toBe("files");
    expect(panelTabOf({ a: "files", b: undefined }, "b", true)).toBeUndefined();
  });
  it("opens a session not seen yet on Environment only while the person keeps the panel open", () => {
    expect(panelTabOf({}, "c", true)).toBe("info");
    expect(panelTabOf({}, "c", false)).toBeUndefined();
  });
});
