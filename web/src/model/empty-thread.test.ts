import { describe, expect, it } from "vitest";

import { emptyThread } from "./empty-thread";

const opened = { hasRows: false, isOpening: false, isWaiting: true, openedEmpty: true };

describe("a thread with no rows on screen", () => {
  it("shows the transcript's shape while its first page is on the way, then says it is slow", () => {
    expect(emptyThread(opened)).toBe("loading");
    expect(emptyThread({ ...opened, isWaiting: false })).toBe("slow");
  });

  it("says it has no messages once a page came with nothing in it, at once or later", () => {
    expect(emptyThread({ ...opened, isRead: true })).toBe("empty");
    expect(emptyThread({ ...opened, isWaiting: false, isRead: true })).toBe("empty");
  });

  it("shows none of these while rows show or its session is being started", () => {
    expect(emptyThread({ ...opened, hasRows: true, isRead: true })).toBeUndefined();
    expect(emptyThread({ ...opened, isOpening: true, isRead: true })).toBeUndefined();
  });

  it("says nothing will come, with no shape or wait, once its computer no longer knows this device", () => {
    expect(emptyThread({ ...opened, isGone: true })).toBe("gone");
    expect(emptyThread({ ...opened, isWaiting: false, openedEmpty: false, isGone: true })).toBe("gone");
    // A page read before, or rows from the cache, still show as they are.
    expect(emptyThread({ ...opened, isRead: true, isGone: true })).toBe("empty");
    expect(emptyThread({ ...opened, hasRows: true, isGone: true })).toBeUndefined();
  });

  it("opened with rows and read again, waits blank for them a moment rather than say it is slow", () => {
    expect(emptyThread({ ...opened, isWaiting: false, openedEmpty: false })).toBeUndefined();
  });
});
