import { describe, expect, it } from "vitest";

import { openRows } from "./open-rows";

describe("openRows", () => {
  it("keeps what the person opened by row id, until they close it", () => {
    const rows = openRows();
    rows.set("step-1", true);
    expect([rows.isOpen("step-1"), rows.isOpen("step-2")]).toEqual([true, false]);
    rows.set("step-1", false);
    expect(rows.isOpen("step-1")).toBe(false);
  });
});
