import { afterEach, describe, expect, it, vi } from "vitest";

import { DEMO_CONFIRM_MS, DEMO_DESKTOP_SESSION, demoArchived, demoSessionActions } from "./demo-session-actions";

function demo(running: string[] = [], desktopArchives = false) {
  const renamed: [string, string][] = [];
  const deleted: string[] = [];
  const actions = demoSessionActions({
    desktopArchives,
    isRunning: id => running.includes(id),
    renamed: (id, title) => renamed.push([id, title]),
    deleted: id => deleted.push(id),
    isDesktop: id => id === DEMO_DESKTOP_SESSION,
    describe: id => ({ title: `Title of ${id}`, path: "/home/dev/code/site" }),
  }, 100, DEMO_CONFIRM_MS);
  return { actions, renamed, deleted };
}

afterEach(() => vi.useRealTimers());

describe("the demo computer", () => {
  it("takes the actions from the start", () => {
    expect(demo().actions.canChange()).toBe(true);
  });

  it("pins on the demo device alone, sending nothing", () => {
    const { actions } = demo();
    actions.setPinned("c-cache", true);
    expect(actions.pins()).toEqual(["c-cache"]);
    actions.setPinned("c-cache", false);
    expect(actions.pins()).toEqual([]);
  });

  it("renames, and tells every list", () => {
    vi.useFakeTimers();
    const { actions, renamed } = demo();
    const progress = actions.change("c-cache", "rename", "Cache the images");
    vi.advanceTimersByTime(100);
    expect(progress()).toEqual({ step: "done" });
    expect(renamed).toEqual([["c-cache", "Cache the images"]]);
  });

  it("deletes a closed conversation and refuses a running one", () => {
    vi.useFakeTimers();
    const { actions, deleted } = demo(["s-landing"]);
    const closed = actions.change("c-cache", "delete");
    const running = actions.change("s-landing", "delete");
    vi.advanceTimersByTime(100);
    expect(closed()).toEqual({ step: "done" });
    expect(running()).toEqual({ step: "refused", reason: "running" });
    expect(deleted).toEqual(["c-cache"]);
  });

  it("waits for the person at the computer before deleting its Claude Desktop conversation", () => {
    vi.useFakeTimers();
    const { actions, deleted } = demo();
    const progress = actions.change(DEMO_DESKTOP_SESSION, "delete");
    vi.advanceTimersByTime(100);
    expect(progress()).toEqual({ step: "waiting" });
    vi.advanceTimersByTime(DEMO_CONFIRM_MS);
    expect(progress()).toEqual({ step: "done" });
    expect(deleted).toEqual([DEMO_DESKTOP_SESSION]);
  });

  it.each(["archive", "delete"] as const)("lists and restores a Desktop conversation archived after confirming %s", action => {
    vi.useFakeTimers();
    const { actions, deleted } = demo([], true);
    expect(actions.canArchive()).toBe(true);
    expect(actions.change("c-cache", "archive")).toBeDefined();
    vi.advanceTimersByTime(100);
    actions.loadArchived();
    vi.advanceTimersByTime(100);
    const progress = actions.change(DEMO_DESKTOP_SESSION, action);
    vi.advanceTimersByTime(100);
    expect(progress()).toEqual({ step: "waiting" });
    vi.advanceTimersByTime(DEMO_CONFIRM_MS);
    expect(progress()).toEqual({ step: "done", ...(action === "delete" && { isArchived: true }) });
    expect(deleted).toEqual([]);
    vi.advanceTimersByTime(100);
    const listed = actions.archived();
    expect(listed.status).toBe("ready");
    expect(listed.sessions.map(a => a.title)).toEqual([`Title of ${DEMO_DESKTOP_SESSION}`, ...demoArchived(0).map(a => a.title)]);
    const restored = actions.change(listed.sessions[0]!.id, "unarchive");
    vi.advanceTimersByTime(100);
    expect(restored()).toEqual({ step: "done" });
    expect(actions.archived().sessions).toHaveLength(demoArchived(0).length);
  });
});
