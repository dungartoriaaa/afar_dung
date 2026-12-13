// The sessions deleted on a computer, per computer, kept on this device: a list or a thread this device saved before
// the delete (its cache, the computer's last conversations page) must not bring one back, by name or in a search,
// after a reload. An archived one is not kept, as it can be restored. Ids only, newest first, forgotten with the
// pairing (remote/forget.ts).

/** The most ids kept for one computer. */
export const REMOVED_MOST = 500;

const storageKey = (room: string) => `afar:removed:${room}`;

/** The ids kept for the computer in `room`; none when none, or when what is kept is not a list. */
export function readRemoved(room: string | undefined, storage?: Pick<Storage, "getItem">): string[] {
  if (!room) return [];
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(storageKey(room)) ?? "[]") as unknown;
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(0, REMOVED_MOST);
  } catch {
    return [];
  }
}

/** Keeps the ids for the computer in `room`; an empty list keeps nothing. */
export function keepRemoved(room: string | undefined, ids: readonly string[], storage?: Pick<Storage, "setItem" | "removeItem">): void {
  if (!room) return;
  try {
    const store = storage ?? localStorage;
    if (ids.length === 0) store.removeItem(storageKey(room));
    else store.setItem(storageKey(room), JSON.stringify(ids.slice(0, REMOVED_MOST)));
  } catch {
    // A full or blocked storage: the list holds until the app closes.
  }
}
