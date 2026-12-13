import { describe, expect, it } from "vitest";

import { keepStartSettings, readStartSettings, rowsFor, startChoices, startRows } from "./start-settings";
import type { SettingRow } from "./types";

const offered: SettingRow[] = [
  { key: "model", label: "Model", kind: "choice", value: "default", options: ["default", "opus"] },
  { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", options: ["default", "plan"],
    choices: [{ value: "default" }, { value: "acceptEdits", disabled: "computer" }, { value: "plan" }] },
];

describe("a new session's settings", () => {
  it("keep the picks the computer still offers, and fall back to its default for the rest", () => {
    const picked = { model: "haiku", effort: "high", permissionMode: "plan" };
    expect(startChoices(offered, picked)).toEqual({ permissionMode: "plan" });
    expect(startChoices(offered, { permissionMode: "acceptEdits" })).toEqual({});
    expect(startRows(offered, picked).map(r => [r.key, r.value])).toEqual([["model", "default"], ["permissionMode", "plan"]]);
  });

  it("follow the place the session starts in: Claude Desktop's modes or the terminal's, one row each", () => {
    const terminal: SettingRow = { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", environment: "terminal",
      options: ["default", "plan"], choices: [{ value: "default" }, { value: "plan" }, { value: "bypassPermissions", disabled: "consent" }] };
    const desktop: SettingRow = { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", environment: "desktop",
      options: ["auto", "default", "plan", "bypassPermissions"],
      choices: [{ value: "auto", recommended: true }, { value: "default" }, { value: "plan" }, { value: "bypassPermissions" }] };
    const rows = [offered[0]!, terminal, desktop];
    expect(rowsFor(rows, "desktop")).toEqual([offered[0], desktop]);
    expect(rowsFor(rows, "terminal")).toEqual([offered[0], terminal]);
    // No place picked, or one with no row of its own: the first of each key, as an older phone reads them.
    expect(rowsFor(rows, undefined)).toEqual([offered[0], terminal]);
    expect(rowsFor([offered[0]!, desktop], "terminal")).toEqual([offered[0], desktop]);
    // An older computer's single row holds everywhere.
    expect(rowsFor(offered, "desktop")).toEqual(offered);
    // Bypass, greyed for a terminal start, may start in Desktop.
    expect(startChoices(rowsFor(rows, "terminal"), { permissionMode: "bypassPermissions" })).toEqual({});
    expect(startChoices(rowsFor(rows, "desktop"), { permissionMode: "bypassPermissions" })).toEqual({ permissionMode: "bypassPermissions" });
  });

  it("are remembered per computer, and a stored value that is not one reads as none", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    keepStartSettings("room-a", { model: "opus" }, offered, storage);
    expect(readStartSettings("room-a", offered, storage)).toEqual({ model: "opus" });
    expect(readStartSettings("room-b", offered, storage)).toEqual({});
    store.set("afar:start-settings:room-c", JSON.stringify({ model: 3, effort: "" }));
    expect(readStartSettings("room-c", offered, storage)).toEqual({});
    store.set("afar:start-settings:room-d", "{ not json");
    expect(readStartSettings("room-d", offered, storage)).toEqual({});
  });

  it("keep a wider pick for this start only and recheck saved modes against the current default", () => {
    const modes = (value: string): SettingRow[] => [{ ...offered[1]!, value, choices: ["plan", "default", "auto"].map(value => ({ value })) }];
    const room = "room-modes";
    const key = "afar:start-settings:" + room;
    const wider = { model: "opus", effort: "high", permissionMode: "auto" };
    expect(startChoices(modes("default"), wider)).toEqual({ permissionMode: "auto" });
    keepStartSettings(room, wider, modes("default"));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ model: "opus", effort: "high" });

    // Older phones could store any mode, and a computer or environment can lower its default later.
    localStorage.setItem(key, JSON.stringify(wider));
    expect(readStartSettings(room, modes("default"))).toEqual({ model: "opus", effort: "high" });
    expect(readStartSettings(room, [])).toEqual({ model: "opus", effort: "high" });
    expect(readStartSettings(room, modes("auto"))).toEqual(wider);
    keepStartSettings(room, { permissionMode: "default" }, modes("auto"));
    expect(readStartSettings(room, modes("default"))).toEqual({ permissionMode: "default" });
    expect(startChoices(modes("default"), { permissionMode: "default" })).toEqual({ permissionMode: "default" });
    expect(readStartSettings(room, modes("plan"))).toEqual({});
    expect(readStartSettings(room, modes("new-mode"))).toEqual({});
  });
});
