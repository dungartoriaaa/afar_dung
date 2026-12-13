import { beforeEach, describe, expect, it } from "vitest";

import { keepRoute, lastRoute, restoredRoute } from "./last-route";

describe("the route kept per computer", () => {
  beforeEach(() => localStorage.clear());

  it("reopens the last thread at the root, on the computer it was open on only", () => {
    keepRoute(localStorage, "room-a", { name: "thread", sessionId: "s1" });
    keepRoute(localStorage, "room-b", { name: "thread", sessionId: "s9" });
    expect(restoredRoute(localStorage, "room-a", { name: "home" })).toEqual({ name: "thread", sessionId: "s1" });
    expect(restoredRoute(localStorage, "room-b", { name: "home" })).toEqual({ name: "thread", sessionId: "s9" });
    expect(restoredRoute(localStorage, "room-c", { name: "home" })).toBeUndefined();
  });

  it("leaves a deep link, Settings and a new session's page as they are", () => {
    keepRoute(localStorage, "room-a", { name: "thread", sessionId: "s1" });
    expect(restoredRoute(localStorage, "room-a", { name: "thread", sessionId: "s2" })).toBeUndefined();
    expect(restoredRoute(localStorage, "room-a", { name: "settings" })).toBeUndefined();
    keepRoute(localStorage, "room-a", { name: "settings" });
    keepRoute(localStorage, "room-a", { name: "new" });
    expect(lastRoute(localStorage, "room-a")).toEqual({ name: "thread", sessionId: "s1" });
  });

  it("forgets the thread once the home screen shows, so a reload of the root shows home again", () => {
    keepRoute(localStorage, "room-a", { name: "thread", sessionId: "s1" });
    keepRoute(localStorage, "room-a", { name: "home" });
    expect(restoredRoute(localStorage, "room-a", { name: "home" })).toBeUndefined();
  });

  it("keeps nothing without a computer, and survives a broken or refused storage", () => {
    keepRoute(localStorage, undefined, { name: "thread", sessionId: "s1" });
    expect(lastRoute(localStorage, undefined)).toBeUndefined();
    localStorage.setItem("afar.lastRoute", "{not json");
    expect(lastRoute(localStorage, "room-a")).toBeUndefined();
    const refusing = { ...localStorage, getItem: () => null, setItem: () => { throw new Error("quota"); } } as unknown as Storage;
    expect(() => keepRoute(refusing, "room-a", { name: "thread", sessionId: "s1" })).not.toThrow();
  });
});
