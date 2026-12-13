// Compile the public package entry in a consumer with no DOM or Node types.
import { derivePairing, generateKeyPair, open } from '@afar/protocol';
import type { Envelope, PairKey, PrivateKeyRef } from '@afar/protocol';

export async function openFrame(envelope: Envelope, peer: string, self: string, key: PairKey) {
  return open({ key, envelope, expectedFrom: peer, self });
}

export async function importPairingInput(): Promise<PrivateKeyRef> {
  const { privateKey } = await generateKeyPair();
  const own: Parameters<typeof derivePairing>[0]['ownPrivateKey'] = privateKey;
  return own;
}
