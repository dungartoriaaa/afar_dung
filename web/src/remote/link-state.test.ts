import { beforeEach, describe, expect, it } from "vitest";
import { LinkState } from "./link-state";

describe("the saved mailbox position", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the durable replay guard when a reload finds the pairing already on another relay", () => {
    const primary = new LinkState("room", "phone", "https://primary.example");
    primary.cursor = 40;
    primary.guard.accept(4);
    primary.save();
    expect(new LinkState("room", "phone", "https://primary.example").cursor).toBe(40);
    const standby = new LinkState("room", "phone", "https://standby.example");
    expect(standby.cursor).toBe(0);
    expect(standby.guard.accept(4)).toBe(false);
  });

  it("reads a legacy mailbox from zero when its saved cursor has no relay", () => {
    localStorage.setItem("afar:link:room:phone", JSON.stringify({ cursor: 40 }));
    expect(new LinkState("room", "phone", "https://standby.example").cursor).toBe(0);
  });
});
