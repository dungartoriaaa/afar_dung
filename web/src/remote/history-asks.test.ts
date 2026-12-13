import { describe, expect, it } from "vitest";

import { HistoryAsks, RESYNC_AFTER_MS } from "./history-asks";

/** `starting` holds the sessions still starting, which cannot be asked for yet. */
function asks() {
  const clock = { now: 1_000_000 };
  const asked: string[] = [];
  const starting = new Set<string>();
  const history = new HistoryAsks(sessionId => asked.push(sessionId), sessionId => !starting.has(sessionId), () => clock.now);
  return { clock, asked, starting, history };
}

describe("history asks", () => {
  it("asks once per run for a thread opened, whatever its session is doing", () => {
    const { asked, history } = asks();
    history.open("a")();
    history.open("a")();
    history.open("b");
    expect(asked).toEqual(["a", "b"]);
  });

  it("asks again for a thread read before its session ran, once that session is no longer starting", () => {
    const { asked, starting, history } = asks();
    history.open("closed");
    starting.add("closed");
    history.reopen("closed");
    expect(asked).toEqual(["closed"]);
    starting.delete("closed");
    history.recheck();
    expect(asked).toEqual(["closed", "closed"]);
    // One not on screen is asked when it next opens.
    history.reopen("gone");
    history.open("gone");
    expect(asked).toEqual(["closed", "closed", "gone"]);
  });

  it("counts a run with no ping yet, or a ping on a live link 45 s ago, as away", () => {
    const { clock, history } = asks();
    expect(history.isAway()).toBe(true);
    history.pinged(true);
    clock.now += RESYNC_AFTER_MS - 1;
    expect(history.isAway()).toBe(false);
    // Pings queued while the link was down never reached the computer.
    history.pinged(false);
    clock.now += 1;
    expect(history.isAway()).toBe(true);
  });

  it("asks again after time away for the threads on screen, and for the rest when they open, mid-turn too", () => {
    const { clock, asked, history } = asks();
    history.open("shown");
    const closeOther = history.open("other");
    history.started("shown");
    history.started("other");
    closeOther();
    clock.now += 10 * 60_000;
    history.resync();
    expect(asked).toEqual(["shown", "other", "shown"]);
    // The phone was locked on the home list: tapping the session hours into a long job reads it again.
    history.open("other");
    expect(asked).toEqual(["shown", "other", "shown", "other"]);
    history.open("other");
    expect(asked).toEqual(["shown", "other", "shown", "other"]);
  });

  it("does not fetch a page twice while one asked lately is on its way", () => {
    const { clock, asked, history } = asks();
    history.open("fresh");
    history.resync();
    expect(asked).toEqual(["fresh"]);
    // A page that never came is asked for again.
    clock.now += RESYNC_AFTER_MS;
    history.resync();
    expect(asked).toEqual(["fresh", "fresh"]);
  });

  it("holds back a thread on screen whose session is still starting, and asks once when it is listed", () => {
    const { clock, asked, starting, history } = asks();
    starting.add("new");
    history.open("new");
    history.recheck();
    expect(asked).toEqual([]);
    // Back after time away, the backlog lists it: asked then, once.
    clock.now += 10 * 60_000;
    history.resync();
    expect(asked).toEqual([]);
    starting.delete("new");
    history.recheck();
    history.recheck();
    expect(asked).toEqual(["new"]);
    // One no longer on screen waits for its next open.
    starting.add("later");
    history.open("later")();
    starting.delete("later");
    history.recheck();
    expect(asked).toEqual(["new"]);
    history.open("later");
    expect(asked).toEqual(["new", "later"]);
  });

  it("asks anew for a thread whose session was hidden", () => {
    const { asked, history } = asks();
    history.open("a")();
    history.forget("a");
    history.open("a");
    expect(asked).toEqual(["a", "a"]);
  });
});

describe("a thread out of step", () => {
  it("is read again at once on screen, as a resync, but not while its page is on the way", () => {
    const clock = { now: 1_000_000 };
    const asked: string[] = [];
    const history = new HistoryAsks((id, reason) => asked.push(id + (reason ? ":" + reason : "")), () => true, () => clock.now);
    history.open("a");
    history.stale("a");
    history.started("a");
    history.stale("a");
    expect(asked).toEqual(["a", "a:resync"]);
  });

  it("off screen, is read again the next time it opens", () => {
    const clock = { now: 1_000_000 };
    const asked: string[] = [];
    const history = new HistoryAsks(id => asked.push(id), () => true, () => clock.now);
    history.open("a")();
    history.started("a");
    history.stale("a");
    expect(asked).toEqual(["a"]);
    history.open("a");
    expect(asked).toEqual(["a", "a"]);
  });
});
