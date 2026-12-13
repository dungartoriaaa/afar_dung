import { describe, expect, it } from "vitest";

import { allSessions, computerKey, sessionCounts } from "./computers";
import type { Decision, Session } from "./types";

const session = (id: string, state: Session["state"], updatedAt: number): Session =>
  ({ id, title: id, folder: "~/project", surface: "cli", accountId: "", state, activity: "", updatedAt }) as Session;
const decision = (sessionId: string): Decision =>
  ({ kind: "tool", id: "d-" + sessionId, sessionId, tool: "Bash", summary: "", choices: [] });

describe("what the switcher says of a computer", () => {
  it("counts the sessions working and, once each, those waiting on the person", () => {
    const sessions = [session("a", "working", 1), session("b", "waiting", 2), session("c", "idle", 3), session("d", "working", 4)];
    expect(sessionCounts(sessions, [decision("b"), decision("c")])).toEqual({ running: 2, needs: 2 });
  });

  it("is nothing for a computer with no session", () => {
    expect(sessionCounts([], [])).toEqual({ running: 0, needs: 0 });
  });
});

describe("every computer's sessions in one list", () => {
  it("searches session titles and folders on every computer and returns no rows for a miss", () => {
    const computers = [
      { room: "a", name: "Laptop", sessions: [session("Review orders", "idle", 1)], waiting: [] },
      { room: "b", name: "Server", sessions: [{ ...session("Deploy", "working", 2), folder: "~/orders" }], waiting: [] },
    ];
    expect(allSessions(computers, "  ORDERS ").map(item => item.room)).toEqual(["b", "a"]);
    expect(allSessions(computers, "deploy").map(item => item.room)).toEqual(["b"]);
    expect(allSessions(computers, "absent")).toEqual([]);
  });

  it("tags each with its computer, needs you first, then working, then the newest, without ended ones", () => {
    const list = allSessions([
      { room: "pc", name: "PC", sessions: [session("p1", "idle", 50), session("p2", "working", 10), session("p3", "ended", 99)], waiting: [] },
      { room: "srv", name: "Server", sessions: [session("s1", "idle", 70), session("s2", "idle", 5)], waiting: [decision("s2")] },
    ]);
    expect(list.map(t => [t.computer, t.session.id, t.needsYou])).toEqual([
      ["Server", "s2", true], ["PC", "p2", false], ["Server", "s1", false], ["PC", "p1", false],
    ]);
  });
});

describe("the switcher's keys", () => {
  const key = (code: string, mods: Partial<KeyboardEvent> = {}) =>
    computerKey({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code, ...mods });

  it("take Alt+Shift and a digit: 1 the first computer, 0 all of them", () => {
    expect(key("Digit1")).toBe(0);
    expect(key("Digit9")).toBe(8);
    expect(key("Digit0")).toBe("all");
  });

  it("leave every other chord alone", () => {
    expect(key("KeyA")).toBeUndefined();
    expect(key("Digit1", { shiftKey: false })).toBeUndefined();
    expect(key("Digit1", { ctrlKey: true })).toBeUndefined();
    expect(key("Digit1", { metaKey: true })).toBeUndefined();
  });
});
