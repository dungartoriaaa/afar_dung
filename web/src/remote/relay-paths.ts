import type { PairedComputer } from "./device-store";
import { canReach } from "./relay-move";

// Several ways to one computer (docs/relay-paths.md). The computer can be
// reachable on more than one relay: the one this phone paired on, a team's
// relay, the relay on the computer itself. It registers the phone on each and
// sends each address with the phone's token there in an end-to-end encrypted
// `relay.path`. The phone keeps them in order and talks on one at a time;
// when that relay stops answering for SWITCH_AFTER_MS it switches to the next
// that answers, and the computer, which reads every path, hears it there.
// The phone reads standby mailboxes on connection, once a minute while visible,
// and when a slow round trip calls for fresh timings.

export type RelayPath = { relay: string; deviceToken: string };
/** What the settings screen says of a path: the one in use while live, one that answered last, one that did not. */
export type PathState = "inUse" | "standby" | "down";
export type PathView = { relay: string; state: PathState };

/** Every path in order: the relay this phone paired on first, then each the computer added. */
export function pathsOf(paired: PairedComputer): RelayPath[] {
  const listed = paired.paths ?? [];
  return listed.some(path => path.relay === paired.relay) ? listed : [{ relay: paired.relay, deviceToken: paired.deviceToken }, ...listed];
}

/** The pairing with `path` kept, in place when the computer registered this phone there again, else last. */
export function withPath(paired: PairedComputer, path: RelayPath): PairedComputer {
  const all = pathsOf(paired);
  const at = all.findIndex(p => p.relay === path.relay);
  const paths = at < 0 ? [...all, path] : all.map((p, i) => (i === at ? path : p));
  return { ...paired, paths, ...(path.relay === paired.relay && { deviceToken: path.deviceToken }) };
}

/** The pairing without `relay`; on it now, on the first path left. The last path is never dropped. */
export function withoutPath(paired: PairedComputer, relay: string): PairedComputer | undefined {
  const paths = pathsOf(paired).filter(path => path.relay !== relay);
  const first = paths[0];
  if (!first) return undefined;
  return { ...paired, paths, ...(paired.relay === relay && { relay: first.relay, deviceToken: first.deviceToken }) };
}

/** The pairing on `path`: the same keys, room and paths. */
export const onPath = (paired: PairedComputer, path: RelayPath): PairedComputer =>
  ({ ...paired, paths: pathsOf(paired), relay: path.relay, deviceToken: path.deviceToken });

/** The paths after the one in use, in order and round again, that this page can reach (relay-move.ts, canReach). */
export function nextPaths(paired: PairedComputer, origin?: string): RelayPath[] {
  const all = pathsOf(paired);
  const at = Math.max(0, all.findIndex(path => path.relay === paired.relay));
  return [...all.slice(at + 1), ...all.slice(0, at)].filter(path => canReach(path.relay, origin));
}

/**
 * How long the relay in use may be down before the phone switches: long
 * enough that a socket redialled at once stays, short enough that the next
 * path carries the link within about 5 s.
 */
export const SWITCH_AFTER_MS = 2_000;
/** After no path answered, how long before trying them again. */
export const SWITCH_AGAIN_MS = 5_000;

type Timers = { set(run: () => void, ms: number): unknown; clear(timer: unknown): void };
const timers: Timers = { set: (run, ms) => setTimeout(run, ms), clear: timer => clearTimeout(timer as ReturnType<typeof setTimeout>) };

/** Calls `switchNow` once the link stayed down for SWITCH_AFTER_MS; a link back up cancels it. */
export class PathSwitch {
  private timer: unknown;

  constructor(private readonly switchNow: () => void, private readonly clock: Timers = timers) {}

  /** The link is down: the switch comes after `ms` unless it is up again by then. */
  down(ms = SWITCH_AFTER_MS): void {
    if (this.timer !== undefined) return;
    this.timer = this.clock.set(() => {
      this.timer = undefined;
      this.switchNow();
    }, ms);
  }

  up(): void {
    if (this.timer !== undefined) this.clock.clear(this.timer);
    this.timer = undefined;
  }
}

/**
 * What waits for this phone on a path it is not on: what the computer sent
 * there while the relay in use refused it, or what a relay kept through its
 * restart. One read, no wait; undefined when it did not answer. The caller
 * acknowledges the batch after its state is durable. `timed` hears how
 * long the read took.
 */
export async function sweep<T extends { rseq: number }>(paired: PairedComputer, path: RelayPath, signal?: AbortSignal,
  timed?: (ms: number) => void): Promise<T[] | undefined> {
  const headers = { "x-afar-id": paired.deviceId, authorization: `Bearer ${path.deviceToken}` };
  try {
    const sentAt = performance.now();
    const response = await fetch(`${path.relay}/v1/rooms/${paired.room}/poll?after=0&wait=0`, { headers, ...(signal && { signal }) });
    if (!response.ok) return undefined;
    const { messages } = (await response.json()) as { messages?: T[] };
    // Headers can arrive while the body stalls. Rank the path only after its mailbox read completes.
    timed?.(performance.now() - sentAt);
    return Array.isArray(messages) ? messages : [];
  } catch {
    return undefined;
  }
}

/** A failed acknowledgement leaves the batch at the relay for the next sweep. */
export async function acknowledgeSweep(paired: PairedComputer, path: RelayPath, through: number, signal: AbortSignal): Promise<void> {
  await fetch(`${path.relay}/v1/rooms/${paired.room}/send`, {
    method: "POST", headers: { "x-afar-id": paired.deviceId, authorization: `Bearer ${path.deviceToken}`, "content-type": "application/json" },
    body: JSON.stringify({ t: "ack", rseq: through }), signal,
  }).catch(() => undefined);
}
