import { backend } from './backend/index.js';
import type { PairKey, PrivateKeyRef } from './backend/types.js';
import { concat, utf8 } from './crypto.js';
import { b64urlDecode } from './encoding.js';
import { requireValid } from './errors.js';
import { importPublicKey } from './keys.js';

export async function derivePairing(input: {
  ownPrivateKey: PrivateKeyRef; peerPublicKey: string; ownPublicKey: string;
  role: 'computer' | 'device'; ticketId: string; ticketSecret: string;
}): Promise<{ key: PairKey; confirmCode: string }> {
  const { role, ownPrivateKey, peerPublicKey, ownPublicKey, ticketId, ticketSecret } = input;
  requireValid(role === 'computer' || role === 'device');
  const salt = b64urlDecode(ticketSecret);
  const id = b64urlDecode(ticketId);
  requireValid(salt.length === 32 && id.length === 16);
  const [peer] = await Promise.all([importPublicKey(peerPublicKey), importPublicKey(ownPublicKey)]);
  const own = b64urlDecode(ownPublicKey);
  const other = b64urlDecode(peerPublicKey);
  const transcript = role === 'computer' ? concat(own, other, id) : concat(other, own, id);

  const crypto = await backend();
  const secret = await crypto.sharedSecret(ownPrivateKey, peer);
  try {
    const key = await crypto.deriveAes(secret, salt, concat(utf8.encode('afar/v1/pair'), transcript));
    const code = await crypto.deriveCode(secret, salt, concat(utf8.encode('afar/v1/confirm'), transcript));
    const confirmCode = (new DataView(code.buffer, code.byteOffset).getUint32(0) % 1_000_000).toString().padStart(6, '0');
    return { key, confirmCode };
  } finally {
    secret.fill(0);
  }
}
