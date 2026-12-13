import { createSignal } from "solid-js";
import type { Message } from "@afar/protocol";

// Devices paired by link with this phone's computer after this phone was
// (docs/server.md). A link needs no code typed on the computer, so whatever
// made one, a person or a process on a server told to, could add a device
// unseen: every phone already paired says so on its home screen until the
// person closes the line. By room, so a reload keeps it.

type Listed = Extract<Message, { type: "devices.list" }>["devices"][number];
export type LinkPaired = { deviceId: string; label: string };
/** `shown`: the devices already closed here. `pending`: the ones to announce, from the latest list. */
type Seen = { shown: string[]; pending: LinkPaired[] };

const seenKey = (room: string) => `afar:link-paired:${room}`;
const [changes, changed] = createSignal(0);

function read(room: string): Seen {
  try {
    const seen = JSON.parse(localStorage.getItem(seenKey(room)) ?? "null") as Partial<Seen> | null;
    return { shown: Array.isArray(seen?.shown) ? seen.shown : [], pending: Array.isArray(seen?.pending) ? seen.pending : [] };
  } catch {
    return { shown: [], pending: [] };
  }
}

function write(room: string, seen: Seen): void {
  localStorage.setItem(seenKey(room), JSON.stringify(seen));
  changed(n => n + 1);
}

/**
 * Takes the computer's list of its devices. The ones paired by link after this
 * phone, and not closed here yet, are announced; the list replaces what was,
 * so a device removed since stops showing. "After" goes by this phone's own
 * entry in the list, on the computer's clock like the others, so a phone whose
 * clock is off still hears of a device paired a minute later; its own pairing
 * time is the fallback.
 */
export function noteLinkPaired(room: string, devices: readonly Listed[], thisDevice: string, pairedAt: number): void {
  const since = devices.find(d => d.deviceId === thisDevice)?.addedAt ?? pairedAt;
  const { shown } = read(room);
  const pending = devices
    .filter(d => d.byLink && d.deviceId !== thisDevice && d.addedAt > since && !shown.includes(d.deviceId))
    .map(d => ({ deviceId: d.deviceId, label: d.label }));
  // A closed device that is no longer listed cannot come back: a new pairing has a new id.
  write(room, { shown: shown.filter(id => devices.some(d => d.deviceId === id)), pending });
}

/** The devices to announce for this room. Reactive: it follows noteLinkPaired and closeLinkPaired. */
export function linkPaired(room: string): LinkPaired[] {
  changes();
  return read(room).pending;
}

/** The person closed the line: these devices are not announced here again. */
export function closeLinkPaired(room: string): void {
  const { shown, pending } = read(room);
  write(room, { shown: [...shown, ...pending.map(d => d.deviceId)], pending: [] });
}

export function forgetLinkPaired(room: string): void {
  localStorage.removeItem(seenKey(room));
  changed(n => n + 1);
}
