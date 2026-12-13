import { describe, expect, it } from "vitest";

import { closeNotices, noticeTag, settledDecisionTags } from "./settled-notices";

describe("settled decision notifications", () => {
  it("are those of listed sessions that neither wait nor hold a decision here", () => {
    const sessions = [
      { id: "answered", state: "working" },
      { id: "asking", state: "waiting" },
      { id: "held", state: "working" },
      { id: "idle", state: "idle" },
    ];
    // A decision that came before its session's state did still counts as waiting.
    expect([...settledDecisionTags(sessions, [{ sessionId: "held" }])]).toEqual(["answered:decision", "idle:decision"]);
    expect(noticeTag("answered", "decision")).toBe("answered:decision");
  });

  it("close, and only they: another kind, another computer's session and one still waiting stay", async () => {
    const closed: string[] = [];
    const shown = ["answered:decision", "answered:done", "elsewhere:decision", "asking:decision"]
      .map(tag => ({ tag, close: () => closed.push(tag) }));
    await closeNotices({ getNotifications: async () => shown }, new Set(["answered:decision", "idle:decision"]));
    expect(closed).toEqual(["answered:decision"]);
    // A browser that cannot list its notifications, or no service worker, changes nothing.
    await closeNotices({}, new Set(["answered:decision"]));
    await closeNotices(undefined, new Set(["answered:decision"]));
    expect(closed).toEqual(["answered:decision"]);
  });
});
