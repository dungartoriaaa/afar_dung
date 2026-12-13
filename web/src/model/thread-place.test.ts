import { describe, expect, it } from "vitest";

import { newMessages } from "./thread-place";
import type { ThreadItem } from "./types";

const user = (id: string): ThreadItem => ({ kind: "user", id, text: id, at: 1, from: "phone" });
const said = (id: string): ThreadItem => ({ kind: "claude", id, markdown: id, at: 1 });
const step = (id: string): ThreadItem => ({ kind: "step", id, tool: "Read", title: id, status: "done", at: 1 });

describe("newMessages", () => {
  const items = [user("u1"), said("c1"), step("s1"), said("c2"), user("u2")];
  it("counts the messages after the row last seen, not steps", () => {
    expect(newMessages(items, "c1")).toBe(2);
    expect(newMessages(items, "u2")).toBe(0);
  });
  it("counts none when the row last seen is unknown or gone", () => {
    expect(newMessages(items, undefined)).toBe(0);
    expect(newMessages(items, "gone")).toBe(0);
  });
});
