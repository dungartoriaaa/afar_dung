import { beforeEach, describe, expect, it } from "vitest";

import { t } from "../i18n";
import { closeLinkPaired, forgetLinkPaired, linkPaired, noteLinkPaired } from "./link-paired";

const MINUTE = 60_000;
/** This phone, paired at minute 10 on the computer's clock. */
const self = { deviceId: "this-phone", label: "This phone", addedAt: 10 * MINUTE };
const device = (deviceId: string, addedAt: number, byLink = true) =>
  ({ deviceId, label: `${deviceId} label`, addedAt, ...(byLink && { byLink: true as const }) });

describe("the devices paired by link that this phone announces", () => {
  beforeEach(() => localStorage.clear());

  it("are the ones paired by link after this phone, never this phone itself", () => {
    noteLinkPaired("room", [
      { ...self, byLink: true },
      device("before", 5 * MINUTE),
      device("by-code", 20 * MINUTE, false),
      device("after", 20 * MINUTE),
    ], self.deviceId, 10 * MINUTE);
    expect(linkPaired("room")).toEqual([{ deviceId: "after", label: "after label" }]);
  });

  it("go by this phone's own entry on the computer's clock, so a phone clock running ahead still hears of one", () => {
    noteLinkPaired("room", [self, device("after", 12 * MINUTE)], self.deviceId, 30 * MINUTE);
    expect(linkPaired("room").map(d => d.deviceId)).toEqual(["after"]);
  });

  it("fall back to this phone's own pairing time when the list does not name it", () => {
    noteLinkPaired("room", [device("before", 5 * MINUTE), device("after", 20 * MINUTE)], self.deviceId, 10 * MINUTE);
    expect(linkPaired("room").map(d => d.deviceId)).toEqual(["after"]);
  });

  it("are not announced again once closed, while a later one still is", () => {
    const first = [self, device("first", 20 * MINUTE)];
    noteLinkPaired("room", first, self.deviceId, 0);
    closeLinkPaired("room");
    expect(linkPaired("room")).toEqual([]);
    noteLinkPaired("room", first, self.deviceId, 0);
    expect(linkPaired("room")).toEqual([]);
    noteLinkPaired("room", [...first, device("second", 30 * MINUTE)], self.deviceId, 0);
    expect(linkPaired("room").map(d => d.deviceId)).toEqual(["second"]);
  });

  it("stop showing when the device is removed", () => {
    noteLinkPaired("room", [self, device("after", 20 * MINUTE)], self.deviceId, 0);
    noteLinkPaired("room", [self], self.deviceId, 0);
    expect(linkPaired("room")).toEqual([]);
  });

  it("are kept by room: one computer's list and close leave another's alone", () => {
    noteLinkPaired("room-a", [self, device("on-a", 20 * MINUTE)], self.deviceId, 0);
    noteLinkPaired("room-b", [self, device("on-b", 20 * MINUTE)], self.deviceId, 0);
    closeLinkPaired("room-a");
    expect(linkPaired("room-a")).toEqual([]);
    expect(linkPaired("room-b").map(d => d.deviceId)).toEqual(["on-b"]);
    forgetLinkPaired("room-b");
    expect(linkPaired("room-b")).toEqual([]);
  });

  it("survive a reload, and a damaged record reads as nothing to announce", () => {
    noteLinkPaired("room", [self, device("after", 20 * MINUTE)], self.deviceId, 0);
    expect(JSON.parse(localStorage.getItem("afar:link-paired:room")!)).toMatchObject({ pending: [{ deviceId: "after" }] });
    localStorage.setItem("afar:link-paired:room", "{not json");
    expect(linkPaired("room")).toEqual([]);
  });

  it("read on the banner as a sentence with the device's name", () => {
    expect(t("home.linkPaired", { name: "Kiosk" })).toBe("A new device was paired by link: Kiosk");
    // The banner sets the name apart by splitting the sentence around it.
    expect(t("home.linkPaired").split("{name}")).toEqual(["A new device was paired by link: ", ""]);
  });
});
