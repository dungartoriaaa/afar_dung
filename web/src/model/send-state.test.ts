import { describe, expect, it } from "vitest";

import { newestOwn, sendState } from "./send-state";
import type { ThreadItem } from "./types";

const own = (id: string, more: object = {}): ThreadItem => ({ kind: "user", id, text: id, at: 1, from: "phone", ...more });

describe("a message bubble's state", () => {
  it("is sending on its way, delivered on the newest one the computer has, and failed when refused", () => {
    const items: ThreadItem[] = [own("t1"), own("starting:s"), own("p:x"), own("p:y", { isRefused: true }),
      { kind: "user", id: "t2", text: "typed there", at: 1, from: "computer" }];
    const newest = newestOwn(items);
    expect(newest).toBe("starting:s");
    expect(items.map(item => sendState(item, newest))).toEqual([undefined, "delivered", "sending", "failed", undefined]);
  });

  it("says nothing of rows that are not the phone's messages", () => {
    expect(sendState({ kind: "claude", id: "c", markdown: "hi", at: 1 } as ThreadItem, "c")).toBeUndefined();
    expect(newestOwn([])).toBeUndefined();
  });
});
