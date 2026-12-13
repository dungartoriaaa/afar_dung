import { describe, expect, it } from "vitest";

import { resetDay } from ".";

describe("resetDay", () => {
  // A Friday.
  const now = new Date(2027, 0, 8, 9, 0).getTime();

  it("says today with the time, the weekday within the week ahead, else the date", () => {
    expect(resetDay(new Date(2027, 0, 8, 14, 30).getTime(), now)).toBe("today 02:30 PM");
    expect(resetDay(new Date(2027, 0, 9, 1, 0).getTime(), now)).toBe("Saturday 01:00 AM");
    expect(resetDay(new Date(2027, 0, 13, 12, 0).getTime(), now)).toBe("Wednesday 12:00 PM");
    expect(resetDay(new Date(2027, 0, 15, 12, 0).getTime(), now)).toBe("Jan 15 12:00 PM");
  });
});
