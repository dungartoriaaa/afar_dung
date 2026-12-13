import { describe, expect, it } from "vitest";

import { phonesControls } from "./phones";
import type { Outgoing } from "./wire";

const list = { v: 1 as const, type: "devices.list" as const, devices: [
  { deviceId: "old", label: "Pixel · Chrome", addedAt: 1 },
  { deviceId: "mine", label: "iPhone · Safari", addedAt: 2, lastSeen: 9 },
  { deviceId: "new", label: "iPad · Safari", addedAt: 3 },
] };

describe("phonesControls", () => {
  it("shows no list until the computer answers, then this phone first and the newest after", () => {
    const sent: Outgoing[] = [];
    const c = phonesControls(async m => sent.push(m), "mine");
    c.load();
    expect([sent, c.phones()]).toEqual([[{ type: "devices.get" }], undefined]);
    expect(c.receive(list)).toBe(true);
    expect(c.phones()!.map(p => [p.deviceId, p.isThis])).toEqual([["mine", true], ["new", false], ["old", false]]);
    expect(c.phones()![0]!.lastSeen).toBe(9);
  });

  it("asks the computer to remove a phone, which leaves the list at once", async () => {
    const sent: Outgoing[] = [];
    const c = phonesControls(async m => sent.push(m), "mine");
    c.receive(list);
    await c.remove("old");
    expect(sent).toEqual([{ type: "device.revoke", deviceId: "old" }]);
    expect(c.phones()!.map(p => p.deviceId)).toEqual(["mine", "new"]);
    expect(c.receive({ v: 1, type: "ping" })).toBe(false);
  });
});

describe("a browser paired by link", () => {
  it("keeps the computer's mark, so Settings says it was paired by link as /afar does", () => {
    const c = phonesControls(async () => {}, "mine");
    c.receive({ ...list, devices: [...list.devices, { deviceId: "linked", label: "QA laptop", addedAt: 4, byLink: true as const }] });
    expect(c.phones()!.map(p => [p.deviceId, p.byLink ?? false])).toEqual([["mine", false], ["linked", true], ["new", false], ["old", false]]);
  });
});
