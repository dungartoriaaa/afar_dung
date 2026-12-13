import { beforeEach, describe, expect, it } from "vitest";

import { forgetRelayNotice, noteRelayLoad, noteRelayRestart, relayNotice, relayRestarting, RESTART_SHOW_MS } from "./relay-notice";

const DAY = 86_400_000;

describe("the relay banner's notice", () => {
  beforeEach(() => localStorage.clear());

  it("shows a busy or full day for its room, goes when the day is fine, and is over at 00:00 UTC", () => {
    const now = 20 * DAY + 3_600_000;
    noteRelayLoad("room", "busy", true, now);
    expect(relayNotice("room", now)).toEqual({ level: "busy", shared: true, day: 20 });
    expect(relayNotice("other", now)).toBeUndefined();
    noteRelayLoad("room", "full", false, now);
    expect(relayNotice("room", now)).toMatchObject({ level: "full", shared: false });
    expect(relayNotice("room", 21 * DAY)).toBeUndefined();
    noteRelayLoad("room", "ok", true, now);
    expect(relayNotice("room", now)).toBeUndefined();
    noteRelayLoad("room", "busy", true, now);
    forgetRelayNotice("room");
    expect(relayNotice("room", now)).toBeUndefined();
  });

  it("says the computer's relay restarts for its room, for a while after the computer said so", () => {
    const now = 20 * DAY;
    expect(relayRestarting("room", now)).toBe(false);
    noteRelayRestart("room", now);
    expect(relayRestarting("room", now + 5_000)).toBe(true);
    expect(relayRestarting("other", now + 5_000)).toBe(false);
    expect(relayRestarting("room", now + RESTART_SHOW_MS)).toBe(false);
  });
});
