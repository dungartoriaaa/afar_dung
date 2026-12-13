import { describe, expect, it } from "vitest";

import { canContinueHere, isInHomeFolder, resumeOutcome, threadState } from "./resume";

describe("resumeOutcome", () => {
  it("asks the trust question, then whether to go on with one that may still run, each once", () => {
    expect(resumeOutcome({ sessionId: "s" }, {})).toBe("opened");
    expect(resumeOutcome({ reason: "not-trusted" }, {})).toBe("ask-trust");
    expect(resumeOutcome({ reason: "not-trusted" }, { trust: true })).toBe("refused");
    expect(resumeOutcome({ reason: "running" }, { trust: true })).toBe("ask-running");
    expect(resumeOutcome({ reason: "running" }, { anyway: true })).toBe("refused");
    // A refusal that came late keeps its reason.
    expect(resumeOutcome({ reason: "missing" }, {})).toBe("refused");
  });
});

describe("isInHomeFolder", () => {
  it("knows the home folder by its short form or the path the computer names for it", () => {
    expect(isInHomeFolder({ folder: "~" })).toBe(true);
    expect(isInHomeFolder({ folder: "C:\Users\me", path: "C:\Users\me" }, { path: "C:\Users\me" })).toBe(true);
    expect(isInHomeFolder({ folder: "~/code/shop", path: "/home/me/code/shop" }, { path: "/home/me" })).toBe(false);
    expect(isInHomeFolder({ folder: "~/code/shop" })).toBe(false);
  });
});

describe("canContinueHere", () => {
  it("continues anywhere from the phone, and in the home folder only where the computer opens it with no window", () => {
    const home = { path: "/home/me" };
    expect(canContinueHere({ folder: "~/code/shop", path: "/home/me/code/shop" }, home)).toBe(true);
    expect(canContinueHere({ folder: "~", path: "/home/me" }, home)).toBe(false);
    expect(canContinueHere({ folder: "~" })).toBe(false);
    expect(canContinueHere({ folder: "~", path: "/home/me" }, { ...home, canOpen: true })).toBe(true);
  });
});

describe("threadState", () => {
  it("shows the live state, nothing while starting, open for one not listed yet, else active or closed", () => {
    const at = (more: Partial<Parameters<typeof threadState>[0]>) => threadState({ isStarting: false, isClosed: true, isActive: false, ...more });
    expect(at({ live: "working", isActive: true })).toBe("working");
    expect(at({ live: "ended" })).toBe("ended");
    expect(at({ isStarting: true, isActive: true })).toBeUndefined();
    expect(at({ isClosed: false })).toBe("idle");
    expect(at({ isActive: true })).toBe("active");
    expect(at({})).toBe("ended");
  });
});
