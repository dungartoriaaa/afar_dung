import { describe, expect, it } from "vitest";

import { limitFigure, limitLabel, limitReset, stoppedLimitText } from "./plan-limit-text";

describe("plan meters", () => {
  const now = new Date(2027, 0, 8, 9, 0).getTime();

  it("names the reset day in a stopped thread before midnight and updates it on the day", () => {
    const resetsAt = new Date(2027, 0, 13, 12).getTime();
    expect(stoppedLimitText("seven_day", resetsAt, now)).toContain("Wednesday 12:00 PM");
    expect(stoppedLimitText("seven_day", new Date(2027, 0, 15, 12).getTime(), now)).toContain("Friday 12:00 PM");
    expect(stoppedLimitText("seven_day", resetsAt, new Date(2027, 0, 13, 9).getTime())).toContain("today 12:00 PM");
    expect(stoppedLimitText("seven_day", resetsAt, resetsAt)).not.toContain("12:00 PM");
  });

  it("name each window as Claude's usage page does, and an unknown one in plain words", () => {
    expect(limitLabel("five_hour")).toBe("5-hour");
    expect(limitLabel("seven_day")).toBe("This week");
    expect(limitLabel("spend_limit")).toBe("Spend limit");
    expect(limitLabel("seven_day_opus")).toBe("Seven day opus");
  });

  it("give the percent, or that a full window is reached, and the reset day", () => {
    const wednesday = new Date(2027, 0, 13, 12, 0).getTime();
    const week = { kind: "seven_day", percentUsed: 46, resetsAt: wednesday };
    expect([limitFigure(week), limitReset(week, now)]).toEqual(["46%", "Resets Wednesday 12:00 PM"]);
    const fiveHour = { kind: "five_hour", percentUsed: 100, resetsAt: new Date(2027, 0, 8, 11, 0).getTime() };
    expect([limitFigure(fiveHour), limitReset(fiveHour, now)]).toEqual(["Limit reached", "Resets today 11:00 AM"]);
    const spend = { kind: "spend_limit", percentUsed: 104 };
    expect([limitFigure(spend), limitReset(spend, now)]).toEqual(["Limit reached", ""]);
  });
});
