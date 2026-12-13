import { describe, expect, it } from "vitest";

import { ASLEEP_MS, cameLive, reachState } from "./reach";

const NOW = 1_800_000_000_000;

describe("how far the computer is", () => {
  it("tells this phone offline from the relay down", () => {
    expect(reachState("offline", {}, NOW, false)).toBe("offline");
    expect(reachState("offline", {}, NOW, true)).toBe("unreachable");
    expect(reachState("reconnecting", {}, NOW, true)).toBe("reconnecting");
  });

  it("says a pairing the relay no longer knows is gone, whatever this phone's network", () => {
    expect(reachState("gone", { heardAt: NOW - 1_000 }, NOW, true)).toBe("gone");
    expect(reachState("gone", {}, NOW, false)).toBe("gone");
  });

  it("calls the computer asleep only when it has been silent past a ping's answer since the link came up", () => {
    expect(reachState("live", { liveSince: NOW - 10_000 }, NOW, true)).toBe("live");
    // A cached last word from yesterday does not count against a link that just came up.
    expect(reachState("live", { liveSince: NOW - 5_000, heardAt: NOW - 86_400_000 }, NOW, true)).toBe("live");
    expect(reachState("live", { liveSince: NOW - ASLEEP_MS - 1, heardAt: NOW - ASLEEP_MS - 1 }, NOW, true)).toBe("asleep");
    expect(reachState("live", { liveSince: NOW - 600_000, heardAt: NOW - 20_000 }, NOW, true)).toBe("live");
  });
});

describe("when the link comes live", () => {
  it("says so once per return to live, never for a reach read again as answers come", () => {
    const came = cameLive();
    // The first reach only sets where the link is: the screen asked as it opened.
    expect(came("live")).toBe(false);
    expect(Array.from({ length: 20 }, () => came("live")).some(Boolean)).toBe(false);
    expect(came("reconnecting")).toBe(false);
    expect(came("live")).toBe(true);
    expect(came("live")).toBe(false);
    expect(came("asleep")).toBe(false);
    expect(came("live")).toBe(true);
  });

  it("says so when a screen opened while the link was down comes live", () => {
    const came = cameLive();
    expect(came("offline")).toBe(false);
    expect(came("live")).toBe(true);
  });
});
