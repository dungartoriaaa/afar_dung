import { threadCache } from "./cache";
import { deviceStore, type PairedComputer } from "./device-store";
import { lastLink } from "./direct-prefs";
import { forgetLinkPaired } from "./link-paired";
import { LinkState } from "./link-state";
import { Outbox } from "./outbox";
import { forgetRelayNotice } from "./relay-notice";
import { dropMove } from "./relay-move";
import { revokeSelf } from "./self-revoke";
import { keepPins } from "../model/pins";
import { keepRemoved } from "../model/removed";
import { keepProjectFilter } from "../model/project-filter";
import { forgetStartSettings } from "../model/start-settings";

// Everything this phone keeps for one paired computer, by room: the pairing
// (keys included), its link state, the messages waiting to go, the push key,
// the project filter, the pins, the sessions removed there and the thread cache.

export const vapidKeyName = (room: string) => `afar:vapid:${room}`;

/** A device unpairing itself asks the computer before it erases its keys. */
export async function forgetComputer(paired: PairedComputer, tellComputer: boolean): Promise<void> {
  if (tellComputer) await revokeSelf(paired);
  try {
    forgetLink(paired.room);
    localStorage.removeItem(vapidKeyName(paired.room));
    forgetStartSettings(paired.room);
    keepProjectFilter(paired.room, []);
    keepPins(paired.room, []);
    keepRemoved(paired.room, []);
  } finally {
    await Promise.all([deviceStore.remove(paired.room), threadCache.remove(paired.room)]);
  }
}

/** The link state and waiting messages of a room, which a new pairing of it must not inherit. */
export function forgetLink(room: string): void {
  LinkState.forget(room);
  Outbox.forget(room);
  forgetRelayNotice(room);
  forgetLinkPaired(room);
  dropMove(room);
  lastLink(room).keep(null);
}

/** Unpairs this phone from every computer it knows; true once none is left. */
export async function forgetAllComputers(): Promise<boolean> {
  for (const paired of await deviceStore.list().catch(() => [])) await forgetComputer(paired, true).catch(() => {});
  const left = await deviceStore.list().catch(() => undefined);
  return left !== undefined && left.length === 0;
}
