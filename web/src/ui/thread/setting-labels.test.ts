import { describe, expect, it } from "vitest";

import { choiceLabel, menuChoice, modelName, optionLabel, pillText, refusalLabel, rowChoices, startsMore, valueLabel } from "./setting-labels";

describe("setting labels", () => {
  it("spells every model the engine offers readably, the wide-context ones included", () => {
    const models = ["default", "sonnet", "opus", "haiku", "fable", "best", "sonnet[1m]", "opus[1m]", "fable[1m]", "opusplan"];
    expect(models.map(value => choiceLabel("model", value))).toEqual([
      "Default", "Sonnet", "Opus", "Haiku", "Fable", "Best", "Sonnet 1M", "Opus 1M", "Fable 1M", "Opus in plan mode",
    ]);
  });

  it("names modes, effort levels and fast mode in the phone's words", () => {
    expect(["default", "plan", "acceptEdits", "dontAsk"].map(value => choiceLabel("permissionMode", value)))
      .toEqual(["Manual", "Plan", "Accept edits", "Don't ask"]);
    expect(["low", "xhigh", "max", "auto"].map(value => choiceLabel("effort", value)))
      .toEqual(["Low", "Extra high", "Max", "Model default"]);
    expect(["on", "off"].map(value => choiceLabel("fast", value))).toEqual(["On", "Off"]);
    expect(valueLabel({ key: "fast", value: "" })).toBe("Unknown");
  });

  it("names each mode as the computer's own mode menu does: its mark, what it does, and why one is greyed", () => {
    expect(menuChoice("permissionMode", { value: "auto", recommended: true }))
      .toEqual({ label: "Auto (Recommended)", detail: "Runs what it judges lower-risk, blocks the rest, rarely asks" });
    expect(["default", "acceptEdits", "plan", "bypassPermissions"].map(value => menuChoice("permissionMode", { value }))).toEqual([
      { label: "Manual", detail: "Asks before edits and most commands" },
      { label: "Accept edits", detail: "Edits and deletes project files without asking" },
      { label: "Plan", detail: "Explores and presents a plan before editing" },
      { label: "Bypass permissions", detail: "Runs even dangerous commands without asking" },
    ]);
    expect(menuChoice("permissionMode", { value: "later" })).toEqual({ label: "Later" });
    expect(["consent", "desktop", "host"].map(refusalLabel)).toEqual([
      "Accept this mode once in Claude Code on the computer to start it from here.",
      "Claude Desktop does not start sessions in this mode.",
      "Claude Desktop starts sessions from here only up to the mode of the session Afar runs in.",
    ]);
  });

  it("lists a row's choices in the computer's order, and an older computer's options as all pickable", () => {
    const choices = [{ value: "default" }, { value: "acceptEdits", disabled: "computer" }, { value: "plan" }];
    expect(rowChoices({ options: ["default", "plan"], choices })).toBe(choices);
    expect(rowChoices({ options: ["default", "plan"] })).toEqual([{ value: "default" }, { value: "plan" }]);
    expect(rowChoices({})).toEqual([]);
  });

  it("says in plain words why a mode is greyed, and something plain for a reason it does not know", () => {
    expect(["computer", "settings", "start", "later"].map(refusalLabel)).toEqual([
      "Only the computer can switch to this mode.",
      "Turned off in Claude Code's settings.",
      "Only from the computer, in a session started with bypass allowed.",
      "Not available in this session.",
    ]);
  });

  it("sums the session up as model, effort and mode, leaving out effort while the computer knows no level", () => {
    const rows = [
      { key: "permissionMode", value: "bypassPermissions" }, { key: "fast", value: "on" },
      { key: "effort", value: "xhigh" }, { key: "model", value: "Opus 5.5" },
    ];
    expect(pillText(rows)).toBe("Opus 5.5 · Extra high · Bypass permissions");
    expect(pillText(rows.map(r => (r.key === "effort" ? { ...r, value: "" } : r)))).toBe("Opus 5.5 · Bypass permissions");
    expect(pillText([{ key: "fast", value: "on" }])).toBeUndefined();
  });

  it("shows nothing for a value the computer cannot read, and keeps unknown words as sent", () => {
    expect(choiceLabel("effort", "")).toBe("");
    expect(choiceLabel("theme", "darkDaltonized")).toBe("Dark daltonized");
    expect(optionLabel("Opus 5.5")).toBe("Opus 5.5");
  });
});

describe("model names from the ids Claude Code reports", () => {
  it("names a model with its version, a 1M variant and an older id", () => {
    expect(modelName("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelName("claude-opus-5")).toBe("Opus 5");
    expect(modelName("claude-opus-5-5[1m]")).toBe("Opus 5.5 1M");
    expect(modelName("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
    expect(modelName("claude-3-5-sonnet-20241022")).toBe("Sonnet 3.5");
    expect(modelName("opus")).toBeUndefined();
    expect(modelName("claude-opus-5-5-preview")).toBeUndefined();
  });

  it("shows Default as Claude Code's menu does, the model it resolves to beside it, and that model on the pill", () => {
    const row = { key: "model", value: "default", choices: [{ value: "default", model: "claude-opus-5-5" }, { value: "sonnet" }] };
    expect(menuChoice("model", row.choices[0]!)).toEqual({ label: "Default (recommended)", detail: "Opus 5.5" });
    expect(menuChoice("model", { value: "default" })).toEqual({ label: "Default (recommended)" });
    expect(menuChoice("model", { value: "opus", model: "claude-opus-5-5" })).toEqual({ label: "Opus 5.5" });
    expect(menuChoice("model", { value: "sonnet" })).toEqual({ label: "Sonnet" });
    expect(pillText([row, { key: "effort", value: "medium" }, { key: "permissionMode", value: "default" }])).toBe("Opus 5.5 · Medium · Manual");
    // A computer that names no model keeps the value's own words.
    expect(pillText([{ key: "model", value: "default" }])).toBe("Default");
  });

  it("opens More models at the first variant", () => {
    const choices = [{ value: "opus" }, { value: "opus[1m]", group: "more" }, { value: "opusplan", group: "more" }];
    expect(choices.map((_, i) => startsMore(choices, i))).toEqual([false, true, false]);
  });
});
