import { describe, expect, it } from "vitest";

import type { ChangeReason } from "../../model/session-actions";
import { isBusy, notDoneText, refusalText } from "./change-text";

const REASONS: ChangeReason[] = ["running", "bad-request", "missing", "unsafe", "no-desktop", "no-answer", "desktop-refused", "failed", "timeout",
  "end-first"];

describe("a change's words", () => {
  it("say every reason plainly, naming the computer where it matters", () => {
    for (const reason of REASONS) expect(refusalText(reason, "studio-mac")).not.toMatch(/^actions\./);
    expect(refusalText("running", "studio-mac")).toBe("Stop the session first; it is still running.");
    expect(refusalText("timeout", "studio-mac")).toContain("studio-mac");
    // An open session Afar cannot end: where to end it, and how.
    expect(refusalText("end-first", "studio-mac")).toContain("studio-mac");
    expect(refusalText("end-first", "studio-mac")).toContain("/exit");
    expect(notDoneText("delete")).toBe("Not deleted");
  });

  it("hold Delete back only while a turn runs or waits on the person: an idle session, open or not, is deleted", () => {
    expect(isBusy("working")).toBe(true);
    expect(isBusy("waiting")).toBe(true);
    // Claude Desktop keeps an idle session's process open for good: idle is its stopped state.
    expect(isBusy("idle")).toBe(false);
    expect(isBusy("active")).toBe(false);
    expect(isBusy("closed")).toBe(false);
  });
});
