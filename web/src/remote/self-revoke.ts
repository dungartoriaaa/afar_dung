import { seal, SequenceSource, type Envelope } from "@afar/protocol";
import { createSignal } from "solid-js";
import type { PairedComputer } from "./device-store";
import { leaseBlock } from "./link-state";
import { nextPaths, type RelayPath } from "./relay-paths";

type Removal = { room: string; deviceId: string; body: string; seq: number; paths: RelayPath[] };
type Notice = "settings.removalQueued" | "settings.removalOffline" | "settings.removalFailed";
const [notice, setNotice] = createSignal<Notice>();
export { notice as removalNotice };

// Retry only the already encrypted request while this page is open. No pair key, private key or
// relay credential is written to retry storage. A new pairing has a different device id.
const pending = new Set<Removal>();
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retrying = false;

async function deliver(removal: Removal): Promise<boolean> {
  try {
    await Promise.any(removal.paths.map(async path => {
      const response = await fetch(`${path.relay}/v1/rooms/${removal.room}/send`, {
        method: "POST", redirect: "error", credentials: "omit", signal: AbortSignal.timeout(3000),
        headers: { "Content-Type": "application/json", "x-afar-id": removal.deviceId, authorization: `Bearer ${path.deviceToken}` },
        body: removal.body,
      });
      const receipt = response.ok && await response.json();
      if (receipt.t !== "stored" || receipt.from !== removal.deviceId || receipt.seq !== removal.seq) throw Error("Removal not stored");
    }));
    return true;
  } catch { return false; }
}

function scheduleRetry() {
  if (retryTimer !== undefined) clearTimeout(retryTimer);
  removeEventListener("online", retry);
  if (!pending.size) return;
  addEventListener("online", retry);
  retryTimer = setTimeout(retry, 15_000);
}

async function retry() {
  if (retrying) return;
  retrying = true;
  try {
    await Promise.all([...pending].map(async entry => {
      if (await deliver(entry)) pending.delete(entry);
    }));
    setNotice(pending.size ? "settings.removalOffline" : "settings.removalQueued");
  } finally {
    retrying = false;
    scheduleRetry();
  }
}

/** The computer performs its normal Revoke, including deleting the relay member *after* it reads the request. */
export async function revokeSelf(paired: PairedComputer, direct?: (envelope: Envelope) => Promise<boolean>): Promise<void> {
  try {
    const { room, deviceId } = paired;
    const seq = await new SequenceSource(() => leaseBlock(room)).next();
    const envelope = await seal({ key: paired.pairKey, room, from: deviceId, to: "computer", seq,
      payload: { v: 1, type: "device.revoke", deviceId } });
    const entry = { room, deviceId, seq, body: JSON.stringify(envelope),
      paths: [{ relay: paired.relay, deviceToken: paired.deviceToken }, ...nextPaths(paired)] };
    // A working peer link can still reach the computer during a relay outage.
    if (direct && await direct(envelope).catch(() => false)) {
      if (!pending.size) setNotice(undefined);
      return;
    }
    if (!await deliver(entry)) {
      pending.add(entry);
      scheduleRetry();
    }
    setNotice(pending.size ? "settings.removalOffline" : "settings.removalQueued");
  } catch {
    setNotice("settings.removalFailed");
  }
}
