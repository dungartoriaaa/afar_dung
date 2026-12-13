import { describe, expect, it } from "vitest";

import { lastThread, rememberThread, shortcutIn } from "./shortcuts";

describe("Home Screen shortcuts", () => {
  it("read the shortcut from the address and leave the rest of it as it was", () => {
    expect(shortcutIn("?shortcut=new")).toEqual({ shortcut: "new", rest: "" });
    expect(shortcutIn("?demo&shortcut=last")).toEqual({ shortcut: "last", rest: "?demo" });
    expect(shortcutIn("?shortcut=other&scene=home")).toEqual({ rest: "?scene=home" });
    expect(shortcutIn("?demo")).toEqual({ rest: "?demo" });
  });

  it("open the last thread only on the computer it was opened on", () => {
    rememberThread("room-a", "s1");
    expect(lastThread("room-a")).toBe("s1");
    expect(lastThread("room-b")).toBeUndefined();
    rememberThread(undefined, "s2");
    expect(lastThread(undefined)).toBe("s2");
  });
});
