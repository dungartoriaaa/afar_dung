import { afterEach, describe, expect, it, vi } from "vitest";

import { accountLabel, accountLine, canMove, handOffDone, handOffFailure, leavingOrganization, startingAccount } from "../model/accounts";
import type { Account, Session } from "../model/types";
import { accountsFrom, handOffControls } from "./hand-off";
import type { Outgoing } from "./wire";

const WORK: Account = { id: "default", label: "Default", email: "dev@northwind.example", organization: "Northwind Studio", isOrganization: true,
  isDefault: true };
const PERSONAL: Account = { id: "personal", label: "Personal", email: "me@example.com", isOrganization: false, isDefault: false };

function controls() {
  const sent: Outgoing[] = [];
  const restarted: [string, string][] = [];
  const hand = handOffControls(async message => { sent.push(message); }, (sessionId, from) => restarted.push([sessionId, from]));
  return { hand, sent, restarted };
}

afterEach(() => vi.useRealTimers());

describe("accounts", () => {
  it("start a new session on the computer's default account until another is picked, else on the first listed", () => {
    expect(startingAccount([PERSONAL, WORK])).toBe(WORK);
    expect(startingAccount([PERSONAL])).toBe(PERSONAL);
    expect(startingAccount([])).toBeUndefined();
  });

  it("read in Settings as their email and organization, or nothing when the computer recorded neither", () => {
    expect(accountLine(WORK)).toBe("dev@northwind.example · Northwind Studio");
    expect(accountLine(PERSONAL)).toBe("me@example.com");
    expect(accountLine({ ...PERSONAL, email: undefined })).toBeUndefined();
  });

  it("start a new session on the account the computer's dashboard set for new sessions", () => {
    expect(startingAccount([WORK, { ...PERSONAL, isPreferred: true }])).toEqual({ ...PERSONAL, isPreferred: true });
    const listed = accountsFrom({ v: 1, type: "accounts.list", accounts: [
      { accountId: "default", label: "Default", isDefault: true }, { accountId: "personal", label: "Personal", isPreferred: true },
    ] });
    expect(startingAccount(listed)?.id).toBe("personal");
  });

  it("come from the computer's list, the default one named in the phone's language", () => {
    const accounts = accountsFrom({ v: 1, type: "accounts.list", accounts: [
      { accountId: "default", label: "Default", email: "dev@northwind.example", organization: "Northwind Studio", isOrganization: true, isDefault: true },
      { accountId: "personal", label: "Personal" },
    ] });
    expect(accounts).toEqual([WORK, { id: "personal", label: "Personal", isOrganization: false, isDefault: false }]);
    expect([accountLabel(WORK), accountLabel(PERSONAL), accountLabel(undefined, "side")]).toEqual(["Default", "Personal", "side"]);
  });

  it("warn by the organization's name when a conversation leaves one, and not for a personal account", () => {
    expect(leavingOrganization(WORK)).toBe("Northwind Studio");
    expect(leavingOrganization({ ...WORK, organization: undefined })).toBe("dev@northwind.example");
    expect(leavingOrganization(PERSONAL)).toBeUndefined();
  });

  it("offer Move only once the session ended, and say why the computer refused one still running", () => {
    const session = (state: Session["state"]): Session => ({ id: "s1", title: "Cart", folder: "~/code/shop", surface: "cli",
      accountId: "default", state, activity: "", updatedAt: 0 });
    expect((["working", "waiting", "idle", "ended"] as const).map(state => canMove(session(state)))).toEqual([false, false, false, true]);
    expect(canMove(undefined)).toBe(false);
    expect(handOffFailure("running", "Personal", "DEV-LAPTOP")).toBe("Still running on DEV-LAPTOP. End it there to move it, or copy it instead.");
  });

  it("say it is running there, or there to resume, and that the asked restart did not open", () => {
    expect(handOffDone(true, true, "Personal", "DEV-LAPTOP")).toBe("Running on Personal");
    expect(handOffDone(false, false, "Personal", "DEV-LAPTOP")).toBe("Now on Personal. Resume it on DEV-LAPTOP whenever you like.");
    expect(handOffDone(false, true, "Personal", "DEV-LAPTOP"))
      .toBe("Now on Personal, but DEV-LAPTOP couldn't open it. Resume it there whenever you like.");
  });
});

describe("handOffControls", () => {
  it("asks the computer once, then marks the resumed session and settles on its new id", () => {
    const { hand, sent, restarted } = controls();
    const progress = hand.handOff("s1", "personal", "move", true, true);
    expect(progress()).toEqual({ step: "copying" });
    const ask = sent[0] as Extract<Outgoing, { type: "session.handoff" }>;
    expect(ask).toEqual({ type: "session.handoff", requestId: ask.requestId, sessionId: "s1", accountId: "personal", mode: "move", restart: true,
      confirmed: true });
    // Another phone's answer, or the new-session ask's refusal, is not this one's.
    expect(hand.receive({ v: 1, type: "session.refused", requestId: "other", reason: "exists" })).toBe(false);
    expect(hand.receive({ v: 1, type: "session.continued", requestId: ask.requestId, sessionId: "s2", accountId: "personal", isRestarted: true }))
      .toBe(true);
    expect(restarted).toEqual([["s2", "s1"]]);
    expect(progress()).toEqual({ step: "done", newSessionId: "s2", isRestarted: true });
    expect(sent.length).toBe(1);
  });

  it("says why when the computer refuses, and gives up on a computer that never answers", () => {
    vi.useFakeTimers();
    const { hand, sent } = controls();
    const refused = hand.handOff("s1", "personal", "copy", false);
    const { requestId } = sent[0] as Extract<Outgoing, { type: "session.handoff" }>;
    expect("confirmed" in sent[0]!).toBe(false);
    hand.receive({ v: 1, type: "session.refused", requestId, reason: "exists" });
    expect(refused()).toEqual({ step: "failed", reason: "exists" });
    expect(handOffFailure("exists", "Personal", "DEV-LAPTOP")).toBe("Personal already has this conversation.");
    const silent = hand.handOff("s1", "personal", "copy", false);
    vi.advanceTimersByTime(60_000);
    expect(silent()).toEqual({ step: "failed", reason: "no-answer" });
    expect(handOffFailure("no-answer", "Personal", "DEV-LAPTOP")).toBe("DEV-LAPTOP didn't answer. Its Afar may need an update.");
  });

  it("keeps the accounts the computer lists and asks for them again", () => {
    const { hand, sent } = controls();
    hand.receive({ v: 1, type: "accounts.list", accounts: [{ accountId: "personal", label: "Personal" }] });
    expect(hand.accounts().map(a => a.id)).toEqual(["personal"]);
    // An older computer starts new sessions under its own account alone.
    expect(hand.canStart()).toBe(false);
    hand.receive({ v: 1, type: "accounts.list", accounts: [{ accountId: "personal", label: "Personal" }], canStart: true });
    expect(hand.canStart()).toBe(true);
    hand.loadAccounts();
    expect(sent).toEqual([{ type: "accounts.get" }]);
  });

  it("keeps where the computer starts a new session, of the places it knows, and none from a computer that does not say", () => {
    const { hand } = controls();
    const accounts = [{ accountId: "personal", label: "Personal" }];
    hand.receive({ v: 1, type: "accounts.list", accounts, canStart: true, environments: [
      { id: "desktop", canStart: false, reason: "no-desktop" },
      { id: "terminal", canStart: true, isDefault: true },
      { id: "vscode", canStart: false, reason: "vscode" },
      { id: "cloud", canStart: true },
    ] });
    expect(hand.environments()).toEqual([
      { id: "desktop", canStart: false, reason: "no-desktop", isDefault: false },
      { id: "terminal", canStart: true, isDefault: true },
      { id: "vscode", canStart: false, reason: "vscode", isDefault: false },
    ]);
    hand.receive({ v: 1, type: "accounts.list", accounts, canStart: true });
    expect(hand.environments()).toEqual([]);
  });
});
