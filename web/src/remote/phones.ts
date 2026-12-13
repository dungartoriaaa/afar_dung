import { createSignal, type Accessor } from "solid-js";
import type { Message } from "@afar/protocol";

import type { PairedPhone } from "../model/types";
import type { Outgoing } from "./wire";

// The phones paired with the computer, for Settings: asked for when it opens,
// and one removed from here, which the computer does as its own Revoke. A
// computer whose Afar is older never answers, so no list shows.

/** The computer's list as Settings shows it, this phone marked and first. */
export function phonesFrom(m: Extract<Message, { type: "devices.list" }>, thisDevice: string): PairedPhone[] {
  return m.devices
    .map(d => ({ deviceId: d.deviceId, label: d.label, addedAt: d.addedAt, ...(d.lastSeen !== undefined && { lastSeen: d.lastSeen }),
      ...(d.byLink && { byLink: true as const }), isThis: d.deviceId === thisDevice }))
    .sort((a, b) => Number(b.isThis) - Number(a.isThis) || b.addedAt - a.addedAt);
}

export function phonesControls(send: (message: Outgoing) => Promise<unknown>, thisDevice: string) {
  const [phones, setPhones] = createSignal<PairedPhone[]>();

  /** Gone from the list at once; the computer's answer then shows the list as it is. */
  async function remove(deviceId: string): Promise<void> {
    setPhones(list => list?.filter(p => p.deviceId !== deviceId));
    await send({ type: "device.revoke", deviceId });
  }

  /** Takes the computer's list; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type !== "devices.list") return false;
    setPhones(phonesFrom(message, thisDevice));
    return true;
  }

  return { phones: phones as Accessor<PairedPhone[] | undefined>, load: () => void send({ type: "devices.get" }), remove, receive };
}
