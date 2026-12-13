import { describe, expect, it } from "vitest";

import { sinceTime } from ".";

describe("sinceTime", () => {
  const now = new Date(2027, 0, 10, 12, 0).getTime();

  it("is the clock time today, with the day in front otherwise", () => {
    expect(sinceTime(new Date(2027, 0, 10, 9, 5).getTime(), now)).toBe("09:05 AM");
    expect(sinceTime(new Date(2027, 0, 9, 18, 52).getTime(), now)).toBe("Yesterday 06:52 PM");
    expect(sinceTime(new Date(2027, 0, 7, 8, 0).getTime(), now)).toBe("Thu, Jan 7 08:00 AM");
  });
});
