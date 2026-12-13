import { describe, expect, it } from "vitest";

import { GONE_AFTER_MS, threadFate, type ThreadFacts } from "./thread-fate";

const unknown: ThreadFacts = { isListed: false, isOpening: false, hasRows: false, isRead: false, isListing: false, liveFor: 0 };

describe("a thread's session, known to the computer or gone", () => {
  it("is known once listed, starting from this device, or showing rows", () => {
    expect(threadFate({ ...unknown, isListed: true })).toBe("known");
    expect(threadFate({ ...unknown, isOpening: true, liveFor: GONE_AFTER_MS * 3 })).toBe("known");
    expect(threadFate({ ...unknown, hasRows: true, isRead: true })).toBe("known");
  });

  it("is gone when the computer read its transcripts and has nothing under the id", () => {
    expect(threadFate({ ...unknown, isRead: true })).toBe("gone");
  });

  it("is gone after the link stays live a while with nothing heard of it", () => {
    expect(threadFate({ ...unknown, liveFor: GONE_AFTER_MS - 1 })).toBe("wait");
    expect(threadFate({ ...unknown, liveFor: GONE_AFTER_MS })).toBe("gone");
  });

  it("never counts offline time or a conversation list still on its way against it", () => {
    expect(threadFate({ ...unknown, liveFor: undefined, isRead: true })).toBe("wait");
    expect(threadFate({ ...unknown, isListing: true, liveFor: GONE_AFTER_MS * 2 })).toBe("wait");
  });
});
