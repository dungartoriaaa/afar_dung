// Which paired computer the phone shows. A browser keeps one push subscription,
// made with one computer's key, so the phone follows one computer at a time:
// the one picked last on the home screen, or one paired after that pick.

type Paired = { room: string; pairedAt: number };

/** The person's last pick of a computer, and when it counts from. */
export type ComputerPick = { room: string; at: number };

const KEY = "afar.computer";

/** The computer to show: the last pick, unless a computer was paired after it. With no pick, the newest pairing. */
export function activeComputer<T extends Paired>(computers: readonly T[], pick: ComputerPick | undefined): T | undefined {
  const since = (c: T) => (c.room === pick?.room ? Math.max(c.pairedAt, pick.at) : c.pairedAt);
  return computers.reduce<T | undefined>((best, c) => (best && since(best) >= since(c) ? best : c), undefined);
}

/** The pick, kept on this phone across launches. */
export class PickedComputer {
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem">) {}

  read(): ComputerPick | undefined {
    try {
      const saved = JSON.parse(this.storage.getItem(KEY) ?? "null") as Partial<ComputerPick> | null;
      return typeof saved?.room === "string" && typeof saved.at === "number" ? { room: saved.room, at: saved.at } : undefined;
    } catch {
      return undefined;
    }
  }

  /** A pick counts as later than every pairing so far, even on a clock set back. */
  choose(room: string, computers: readonly Paired[], now: number): void {
    const at = Math.max(now, ...computers.map(c => c.pairedAt + 1));
    this.storage.setItem(KEY, JSON.stringify({ room, at }));
  }
}
