import { describe, expect, it } from "vitest";

import {
  defaultEnvironment, environmentChoiceLabel, environmentChoices, environmentLabel, environmentReason, sessionAccountText,
  sessionBadge, sessionWhere, startIn,
} from "./environment";
import type { Account, Session, StartEnvironment } from "./types";

const MAIN: Account = { id: "default", label: "Main", email: "dev@example.com", isOrganization: false, isDefault: true };
const WORK: Account = { id: "work", label: "Work", email: "work@example.com", isOrganization: true, isDefault: false };
const BARE: Account = { id: "side", label: "Side", isOrganization: false, isDefault: false };
const ALL = [WORK, MAIN, BARE];

const runs = (surface: Session["surface"], accountId: string, email?: string) => ({ surface, accountId, ...(email && { email }) });

describe("where a session runs", () => {
  it("names Claude Desktop, a terminal and VS Code, and nothing for a session with no window", () => {
    expect([environmentLabel("desktop"), environmentLabel("cli"), environmentLabel("vscode"), environmentLabel("background")])
      .toEqual(["Desktop", "Terminal", "VS Code", undefined]);
  });

  it("names the account by the email the computer gives, else by the profile a terminal or VS Code session runs under", () => {
    expect(sessionAccountText(runs("desktop", "default", "me@example.com"), ALL)).toBe("me@example.com");
    expect(sessionAccountText(runs("cli", "work"), ALL)).toBe("work@example.com");
    expect(sessionAccountText(runs("vscode", "side"), ALL)).toBe("Side");
    expect(sessionAccountText(runs("cli", "gone"), ALL)).toBeUndefined();
  });

  it("never names the default profile's account for a Claude Desktop session, which signs in on its own", () => {
    expect(sessionAccountText(runs("desktop", "default"), ALL)).toBeUndefined();
    expect(sessionWhere(runs("desktop", "default"), ALL)).toBe("Desktop");
    expect(sessionBadge(runs("desktop", "default"), ALL)).toEqual({ text: "Desktop", title: "Desktop" });
  });

  it("puts where and on which account on the sheet's line, or the part known", () => {
    expect(sessionWhere(runs("cli", "work"), ALL)).toBe("Terminal · work@example.com");
    expect(sessionWhere(runs("background", "work"), ALL)).toBe("work@example.com");
    expect(sessionWhere(runs("background", "gone"), [])).toBe("");
  });

  it("adds the account's short name to a row's badge only when the computer has more than one, the full one as its tooltip", () => {
    expect(sessionBadge(runs("cli", "work"), ALL)).toEqual({ text: "Terminal · Work", title: "Terminal · work@example.com" });
    expect(sessionBadge(runs("desktop", "x", "work@example.com"), ALL)).toEqual({ text: "Desktop · Work", title: "Desktop · work@example.com" });
    expect(sessionBadge(runs("vscode", "x", "new@example.com"), ALL)).toEqual({ text: "VS Code · new@example.com", title: "VS Code · new@example.com" });
    expect(sessionBadge(runs("cli", "default"), [MAIN])).toEqual({ text: "Terminal", title: "Terminal · dev@example.com" });
    expect(sessionBadge(runs("background", "default"), ALL)).toBeUndefined();
  });
});

const env = (id: StartEnvironment["id"], canStart: boolean, more: Partial<StartEnvironment> = {}): StartEnvironment =>
  ({ id, canStart, isDefault: false, ...more });

describe("where a new session starts", () => {
  it("offers Claude Desktop, a terminal per account and VS Code, as the computer lists them", () => {
    const choices = environmentChoices([env("desktop", true), env("terminal", true), env("vscode", false, { reason: "vscode" })], [WORK, MAIN]);
    expect(choices.map(c => [c.key, environmentChoiceLabel(c, [WORK, MAIN]), c.reason])).toEqual([
      ["desktop", "Claude Desktop", undefined],
      ["terminal:work", "Terminal · Work", undefined],
      ["terminal:default", "Terminal · Default", undefined],
      ["vscode", "VS Code", "vscode"],
    ]);
    expect(environmentChoices([env("terminal", true)], [MAIN]).map(c => environmentChoiceLabel(c, [MAIN]))).toEqual(["Terminal · dev@example.com"]);
    expect(environmentChoices([env("terminal", true)], []).map(c => [c.key, c.account])).toEqual([["terminal", undefined]]);
  });

  it("shows a place that cannot start now with the computer's reason, and VS Code never as one to start", () => {
    const choices = environmentChoices([env("desktop", false), env("terminal", false, { reason: "no-cli" }), env("vscode", true)], [MAIN]);
    expect(choices.map(c => c.reason)).toEqual(["no-desktop", "no-cli", "vscode"]);
    expect(environmentReason("no-desktop", "DEV-LAPTOP")).toBe("Open Claude Desktop on DEV-LAPTOP first.");
    expect(environmentReason("no-cli", "DEV-LAPTOP")).toBe("Open Claude Code in a terminal on DEV-LAPTOP first, or turn on /afar keep-on.");
    expect(environmentReason("vscode", "DEV-LAPTOP")).toBe("Start VS Code sessions in VS Code on DEV-LAPTOP.");
    expect(environmentReason("signed-out", "DEV-LAPTOP")).toMatch(/sign/i);
  });

  it("picks the place last used where it can start, else Claude Desktop, else a terminal on the default account", () => {
    const pick = (environments: StartEnvironment[], accounts = [WORK, MAIN]) =>
      defaultEnvironment(environmentChoices(environments, accounts), environments, accounts)?.key;
    expect(pick([env("desktop", true), env("terminal", true, { isDefault: true })])).toBe("terminal:default");
    expect(pick([env("desktop", true), env("terminal", true)])).toBe("desktop");
    expect(pick([env("desktop", false, { isDefault: true }), env("terminal", true)])).toBe("terminal:default");
    expect(pick([env("desktop", false), env("terminal", true)], [WORK, BARE])).toBe("terminal:work");
    expect(pick([env("vscode", true, { isDefault: true }), env("terminal", true)])).toBe("terminal:default");
  });

  it("keeps the place last used when none can start, so the computer's refusal says why", () => {
    const environments = [env("desktop", false), env("terminal", false, { isDefault: true }), env("vscode", false)];
    expect(defaultEnvironment(environmentChoices(environments, [MAIN]), environments, [MAIN])?.key).toBe("terminal:default");
    const unmarked = [env("vscode", false), env("desktop", false)];
    expect(defaultEnvironment(environmentChoices(unmarked, []), unmarked, [])?.key).toBe("desktop");
    expect(defaultEnvironment([], [], [])).toBeUndefined();
  });

  it("asks for Claude Desktop or a terminal, never VS Code", () => {
    const [desktop, terminal, vscode] = environmentChoices([env("desktop", true), env("terminal", true), env("vscode", false)], [MAIN]);
    expect([startIn(desktop), startIn(terminal), startIn(vscode), startIn(undefined)]).toEqual(["desktop", "terminal", undefined, undefined]);
  });
});
