import { describe, expect, it } from "vitest";

import { timeAgo } from ".";

describe("timeAgo", () => {
  const now = new Date(2027, 0, 10, 12, 0).getTime();
  const ago = (minutes: number) => timeAgo(now - minutes * 60_000, now);

  it("says minutes, then hours for two days, then days", () => {
    expect(ago(0)).toBe("just now");
    expect(ago(5)).toBe("5 min ago");
    expect(ago(3 * 60)).toBe("3 h ago");
    expect(ago(47 * 60)).toBe("47 h ago");
    expect(ago(255 * 60)).toBe("11 d ago");
  });
});
