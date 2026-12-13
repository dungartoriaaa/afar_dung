// The sessions pinned on this device, per computer: personal, so kept here alone and never sent, as the project
// filter is (project-filter.ts), in this device's storage by the computer's room, and forgotten with the pairing
// (remote/forget.ts). Newest pin first.

/** The most pins kept for one computer: a list is for the few sessions the person comes back to. */
export const PINS_MOST = 200;

const storageKey = (room: string) => `afar:pins:${room}`;

/** The pins kept for the computer in `room` on this device; none when none, or when what is kept is not a list. */
export function readPins(room: string | undefined, storage?: Pick<Storage, "getItem">): string[] {
  if (!room) return [];
  try {
    // Read inside the try: a browser that blocks storage throws on the read itself.
    const saved = JSON.parse((storage ?? localStorage).getItem(storageKey(room)) ?? "[]") as unknown;
    if (!Array.isArray(saved)) return [];
    const pins: string[] = [];
    for (const id of saved) {
      if (typeof id === "string" && id.length > 0 && !pins.includes(id) && pins.length < PINS_MOST) pins.push(id);
    }
    return pins;
  } catch {
    return [];
  }
}

/** Keeps the pins for the computer in `room` on this device; none keeps nothing. */
export function keepPins(room: string | undefined, pins: readonly string[], storage?: Pick<Storage, "setItem" | "removeItem">): void {
  if (!room) return;
  try {
    const store = storage ?? localStorage;
    if (pins.length === 0) store.removeItem(storageKey(room));
    else store.setItem(storageKey(room), JSON.stringify(pins.slice(0, PINS_MOST)));
  } catch {
    // A full or blocked storage: the pins hold until the app closes.
  }
}
