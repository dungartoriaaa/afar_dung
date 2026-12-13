import { keepKey, restoreKey, type derivePairing, type generateKeyPair } from "@afar/protocol";

import { COMPUTERS, run, write } from "./db";

// The paired computer as this phone remembers it, in IndexedDB so the private
// key and pair key stay non-extractable (structured clone keeps CryptoKeys).
// A page on plain http has no WebCrypto: its keys are kept as the portable
// code's bytes (keepKey), the most such a page can do.
// Key types follow the protocol's own handles rather than naming CryptoKey.
type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
type PairKey = Awaited<ReturnType<typeof derivePairing>>["key"];

export type PairedComputer = {
  room: string;
  relay: string;
  computer: string;
  machinePublicKey: string;
  deviceId: string;
  deviceToken: string;
  privateKey: PrivateKey;
  pairKey: PairKey;
  pairedAt: number;
  /** Every relay the computer is reachable on, in order, with this phone's token on each (relay-paths.ts); absent with one. */
  paths?: { relay: string; deviceToken: string }[];
};

async function kept(computer: PairedComputer) {
  return { ...computer, privateKey: await keepKey(computer.privateKey), pairKey: await keepKey(computer.pairKey) };
}

async function restored(record: PairedComputer): Promise<PairedComputer> {
  return { ...record, privateKey: await restoreKey<PrivateKey>(record.privateKey), pairKey: await restoreKey<PairKey>(record.pairKey) };
}

export const deviceStore = {
  save: async (computer: PairedComputer, signal?: AbortSignal) => {
    const record = await kept(computer);
    await write(COMPUTERS, store => {
      signal?.throwIfAborted();
      store.put(record);
    });
  },
  list: async () => Promise.all((await run<PairedComputer[]>(COMPUTERS, "readonly", store => store.getAll())).map(restored)),
  remove: (room: string) => write(COMPUTERS, store => { store.delete(room); }),
};
