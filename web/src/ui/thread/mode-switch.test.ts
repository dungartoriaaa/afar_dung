import { describe, expect, it } from "vitest";

import type { SettingRow } from "../../model/types";
import { confirmWay, typedMode, widensMode } from "./mode-switch";

describe("mode switch", () => {
  it("asks to confirm a mode that lets Claude do more without asking, in Claude Desktop's order", () => {
    const order = ["plan", "default", "acceptEdits", "auto", "bypassPermissions"];
    for (const [i, from] of order.entries()) {
      expect(order.map(to => widensMode(from, to))).toEqual(order.map((_, j) => j > i));
    }
    // Don't ask allows only what rules allow, as Default does; a mode the phone does not know is confirmed.
    expect([widensMode("dontAsk", "default"), widensMode("dontAsk", "acceptEdits"), widensMode("default", "dontAsk")])
      .toEqual([false, true, false]);
    expect([widensMode("default", "later"), widensMode("later", "plan")]).toEqual([true, true]);
    expect([widensMode("default", "constructor"), widensMode("toString", "plan")]).toEqual([true, true]);
  });

  it("confirms with the screen lock where the app lock has a passkey, else with a hold", () => {
    expect([confirmWay("passkey"), confirmWay("pin"), confirmWay(undefined)]).toEqual(["passkey", "hold", "hold"]);
  });

  it("takes /plan typed alone as the menu's Plan, only where the computer offers it", () => {
    const row = (change: Partial<SettingRow>): SettingRow[] =>
      [{ key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", ...change }];
    const offered = row({ choices: [{ value: "default" }, { value: "plan" }, { value: "acceptEdits", disabled: "computer" }] });
    expect([typedMode("plan", "", offered), typedMode("PLAN", "  ", offered), typedMode("plan", undefined, offered)])
      .toEqual(["plan", "plan", "plan"]);
    // Words after it, another command, no mode row, or Plan greyed: it stays a command, which the computer refuses.
    expect(typedMode("plan", "open", offered)).toBeUndefined();
    expect(typedMode("compact", "", offered)).toBeUndefined();
    expect(typedMode("plan", "", [])).toBeUndefined();
    expect(typedMode("plan", "", row({ choices: [{ value: "default" }, { value: "plan", disabled: "computer" }] }))).toBeUndefined();
    // A computer before choices sends the options a phone may pick; one already in plan mode keeps it.
    expect([typedMode("plan", "", row({ options: ["plan"] })), typedMode("plan", "", row({ options: ["default"] }))])
      .toEqual(["plan", undefined]);
    expect(typedMode("plan", "", row({ value: "plan", options: [] }))).toBe("plan");
  });
});
