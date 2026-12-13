import { backend } from './backend/index.js';
import type { KeyPair, PrivateKeyJwk, PrivateKeyRef, PublicKeyRef } from './backend/types.js';
import { b64urlDecode, b64urlEncode } from './encoding.js';
import { AfarError, requireValid } from './errors.js';

export async function generateKeyPair(opts?: { extractable?: boolean }): Promise<KeyPair> {
  return (await backend()).generateKeyPair(opts?.extractable ?? false);
}

export async function exportPublicKey(key: PublicKeyRef): Promise<string> {
  return b64urlEncode(await (await backend()).exportPublic(key));
}

export async function importPublicKey(b64url: string): Promise<PublicKeyRef> {
  const bytes = b64urlDecode(b64url);
  requireValid(bytes.length === 65 && bytes[0] === 4);
  try {
    return await (await backend()).importPublic(bytes);
  } catch {
    throw new AfarError('malformed');
  }
}

export async function exportPrivateKeyJwk(key: PrivateKeyRef): Promise<PrivateKeyJwk> {
  return (await backend()).exportPrivate(key);
}

export async function importPrivateKeyJwk(jwk: PrivateKeyJwk, extractable = false): Promise<PrivateKeyRef> {
  requireValid(jwk?.kty === 'EC' && jwk.crv === 'P-256' && typeof jwk.d === 'string' &&
    typeof jwk.x === 'string' && typeof jwk.y === 'string');
  requireValid(jwk.ext === undefined || (typeof jwk.ext === 'boolean' && (!extractable || jwk.ext)));
  requireValid(jwk.use === undefined || jwk.use === 'enc');
  requireValid(jwk.key_ops === undefined || (Array.isArray(jwk.key_ops) && jwk.key_ops.includes('deriveBits') &&
    jwk.key_ops.every(op => typeof op === 'string') && new Set(jwk.key_ops).size === jwk.key_ops.length));
  try {
    return await (await backend()).importPrivate(jwk, extractable);
  } catch {
    throw new AfarError('malformed');
  }
}

export async function fingerprint(publicKeyB64url: string): Promise<string> {
  await importPublicKey(publicKeyB64url);
  const digest = await (await backend()).digest(b64urlDecode(publicKeyB64url));
  const groups = new DataView(digest.buffer, digest.byteOffset);
  return [0, 2, 4].map(i => groups.getUint16(i).toString(16).padStart(4, '0')).join(' ').toUpperCase();
}
