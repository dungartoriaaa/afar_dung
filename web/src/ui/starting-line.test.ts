import { describe, expect, it } from "vitest";

import { t } from "../i18n";
import { OPEN_WAIT_MS } from "../remote/new-session";
import { OPENING_LATE_MS, SLOW_START_MS, startingText } from "./starting-text";

describe("the start line", () => {
  it("names the computer, then says Claude Code is starting, then that the computer may be asking something", () => {
    expect(startingText(0, "Mac")).toBe(t("newThread.startingOn", { computer: "Mac" }));
    expect(startingText(SLOW_START_MS, "Mac")).toBe(t("newThread.claudeStarting"));
    expect(startingText(OPENING_LATE_MS, "Mac")).toBe(t("thread.openingLate"));
    expect(startingText(0)).toBe(t("thread.starting"));
  });

  it("says calmly that an idle computer has not picked up the ask yet", () => {
    expect(startingText(OPEN_WAIT_MS - 1, "Mac", "Mac")).toBe(t("newThread.claudeStarting"));
    expect(startingText(OPEN_WAIT_MS, "Mac", "Mac")).toBe(t("thread.waitingAnswer", { computer: "Mac" }));
  });

  it("says quietly that a session not running opens on the computer, and later that it has not yet", () => {
    expect(startingText(0, undefined, undefined, "Mac")).toBe(t("thread.waking", { computer: "Mac" }));
    expect(startingText(OPEN_WAIT_MS, undefined, undefined, "Mac")).toBe(t("thread.waking", { computer: "Mac" }));
    expect(startingText(OPENING_LATE_MS, undefined, undefined, "Mac")).toBe(t("thread.wakingLate", { computer: "Mac" }));
  });
});
