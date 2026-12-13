import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { sessionControls } from "./controls";
import { ASK_AGAIN_MS } from "./patience";
import type { Outgoing } from "./wire";

const MODES = {
  key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", options: ["default", "plan"],
  choices: [{ value: "default" }, { value: "acceptEdits", disabled: "computer" }, { value: "plan" }, { value: "bypassPermissions", disabled: "start" }],
};

function controls() {
  const sent: Outgoing[] = [];
  return { controls: sessionControls(async message => { sent.push(message); }), sent };
}

describe("session settings", () => {
  it("clears the old effort when picking another model and accepts the computer's next reading", async () => {
    await createRoot(async dispose => {
      const { controls: c, sent } = controls();
      const settings = c.settingsOf("s");
      const model = { key: "model", label: "Model", kind: "choice", value: "opus", options: ["opus", "haiku"] };
      const effort = { key: "effort", label: "Effort", kind: "choice", value: "medium", options: ["medium", "xhigh"] };
      const report = (rows: typeof model[]) => c.receive({ v: 1, type: "config.state", sessionId: "s", rows });
      const values = () => settings().rows.map(row => row.value);

      report([model, effort]);
      await c.setSetting("s", "model", "opus");
      expect(values()).toEqual(["opus", "medium"]);

      const change = c.setSetting("s", "model", "haiku");
      expect(values()).toEqual(["haiku", ""]);
      expect(sent.at(-1)).toEqual({ type: "config.set", sessionId: "s", key: "model", value: "haiku" });
      await change;
      report([model, effort]);
      expect(values()).toEqual(["opus", "medium"]);

      await c.setSetting("s", "model", "haiku");
      const haiku = { ...model, value: "haiku" };
      report([haiku, { ...effort, value: "" }]);
      expect(values()).toEqual(["haiku", ""]);
      report([haiku, { ...effort, value: "xhigh" }]);
      expect(values()).toEqual(["haiku", "xhigh"]);
      dispose();
    });
  });

  it("keeps fast mode unknown after an explicit choice until the computer reports a value", async () => {
    await createRoot(async dispose => {
      const { controls: c, sent } = controls();
      const settings = c.settingsOf("s");
      const fast = { key: "fast", label: "Fast mode", kind: "choice", value: "", options: ["on", "off"] };
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [fast] });
      await c.setSetting("s", "fast", "on");
      expect(sent.at(-1)).toEqual({ type: "config.set", sessionId: "s", key: "fast", value: "on" });
      expect(settings().rows[0]?.value).toBe("");
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [{ ...fast, value: "off" }] });
      expect(settings().rows[0]?.value).toBe("off");
      dispose();
    });
  });

  it("keep each greyed mode's reason, and an older computer's rows as they came", () => {
    createRoot(dispose => {
      const { controls: c } = controls();
      const settings = c.settingsOf("s");
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [MODES] });
      expect(settings()).toEqual({ status: "ready", rows: [MODES] });
      const older = { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", options: ["default"] };
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [older] });
      expect(settings().rows).toEqual([older]);
      // Hide from phones only where the computer offers it.
      expect(settings().canHide).toBeUndefined();
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [older], canHide: true });
      expect(settings().canHide).toBe(true);
      dispose();
    });
  });

  it("send a mode the computer offers, never a greyed one, and take the computer's answer as the mode", async () => {
    await createRoot(async dispose => {
      const { controls: c, sent } = controls();
      const settings = c.settingsOf("s");
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [MODES] });
      sent.length = 0;
      await c.setSetting("s", "permissionMode", "bypassPermissions");
      await c.setSetting("s", "permissionMode", "acceptEdits");
      expect(sent).toEqual([]);
      expect(settings().rows[0]?.value).toBe("default");

      await c.setSetting("s", "permissionMode", "plan");
      expect(sent).toEqual([{ type: "config.set", sessionId: "s", key: "permissionMode", value: "plan" }]);
      expect(settings().rows[0]?.value).toBe("plan");
      // The computer answers with the mode it applied: a refusal puts the old one back.
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [MODES] });
      expect(settings().rows[0]?.value).toBe("default");
      dispose();
    });
  });

  it("show a mode the computer confirms as waiting there, then the mode it applied, or that it did not", async () => {
    await createRoot(async dispose => {
      const { controls: c, sent } = controls();
      const settings = c.settingsOf("s");
      const desktop = {
        ...MODES, options: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
        choices: [{ value: "default" }, { value: "acceptEdits", confirm: "computer" }, { value: "plan" },
          { value: "auto", confirm: "computer" }, { value: "bypassPermissions", confirm: "computer" }],
      };
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [desktop] });
      sent.length = 0;

      // Sent, and shown as waiting while the row keeps the mode the session is in.
      await c.setSetting("s", "permissionMode", "bypassPermissions");
      expect(sent).toEqual([{ type: "config.set", sessionId: "s", key: "permissionMode", value: "bypassPermissions" }]);
      expect([settings().rows[0]?.value, settings().rows[0]?.pending]).toEqual(["default", "bypassPermissions"]);
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [{ ...desktop, pending: "bypassPermissions" }] });
      expect(settings().rows[0]?.pending).toBe("bypassPermissions");

      // Declined at the computer: no longer waiting, the mode as it was, and the phone says so until the next pick.
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [desktop] });
      expect([settings().rows[0]?.value, settings().rows[0]?.pending, settings().rows[0]?.notApplied])
        .toEqual(["default", undefined, "bypassPermissions"]);
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [desktop] });
      expect(settings().rows[0]?.notApplied).toBe("bypassPermissions");

      // Asked again and approved: the mode the computer reports, nothing left to say.
      await c.setSetting("s", "permissionMode", "bypassPermissions");
      expect(settings().rows[0]?.notApplied).toBeUndefined();
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [{ ...desktop, pending: "bypassPermissions" }] });
      c.receive({ v: 1, type: "config.state", sessionId: "s", rows: [{ ...desktop, value: "bypassPermissions" }] });
      expect([settings().rows[0]?.value, settings().rows[0]?.pending, settings().rows[0]?.notApplied])
        .toEqual(["bypassPermissions", undefined, undefined]);

      // A mode that does less applies at once, as before.
      await c.setSetting("s", "permissionMode", "plan");
      expect([settings().rows[0]?.value, settings().rows[0]?.pending]).toEqual(["plan", undefined]);
      dispose();
    });
  });
});

describe("kept with the cache", () => {
  it("retries a lost settings reply after reload even while the cached mode is visible", async () => {
    vi.useFakeTimers();
    try {
      const sent: Outgoing[] = [];
      const controls = sessionControls(async message => void sent.push(message), {
        settings: { s: { status: "ready", rows: [{ ...MODES, value: "plan" }] } },
      });
      const settings = controls.settingsOf("s");
      expect(settings().rows[0]?.value).toBe("plan");
      await vi.advanceTimersByTimeAsync(ASK_AGAIN_MS[0]);
      expect(sent).toEqual([{ type: "config.get", sessionId: "s" }, { type: "config.get", sessionId: "s" }]);
      controls.receive({ v: 1, type: "config.state", sessionId: "s", rows: [{ ...MODES, value: "auto" }] });
      await vi.runAllTimersAsync();
      expect(settings().rows[0]?.value).toBe("auto");
      expect(sent).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });

  it("shows a session's last settings and commands at once, asks again, and keeps only listed sessions'", async () => {
    await createRoot(async dispose => {
      const sent: Outgoing[] = [];
      let changes = 0;
      const command = { name: "review", description: "Review", source: "built-in" as const, takesArgs: false };
      const c = sessionControls(async message => void sent.push(message), {
        settings: { s: { status: "ready", rows: [MODES] }, gone: { status: "ready", rows: [] } },
        commands: { s: [command] },
      }, () => changes++);
      expect(c.settingsOf("s")()).toEqual({ status: "ready", rows: [MODES] });
      expect(await c.commands("s")).toEqual([command]);
      expect(sent.map(m => m.type)).toEqual(["config.get", "commands.get"]);
      c.receive({ v: 1, type: "commands.list", sessionId: "s", commands: [{ name: "cost", description: "Cost", source: "built-in" }] });
      expect(changes).toBe(1);
      expect(c.keep(new Set(["s"]))).toEqual({
        settings: { s: { status: "ready", rows: [MODES] } },
        commands: { s: [{ name: "cost", description: "Cost", source: "built-in", takesArgs: false }] },
      });
      dispose();
    });
  });
});
