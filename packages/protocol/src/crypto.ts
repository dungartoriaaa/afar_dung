import { backend } from './backend/index.js';
import type { Bytes, PairKey, PrivateKeyRef } from './backend/types.js';
import { AfarError, requireValid } from './errors.js';

export const utf8: { encode(text: string): Bytes } = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export function concat(...parts: Bytes[]): Bytes {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function randomBytes(length: number): Bytes {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

/**
 * A private or pair key as the phone's IndexedDB keeps it: the native
 * non-extractable CryptoKey under WebCrypto; its bytes under the portable code,
 * which a page on plain http runs (it has no CryptoKey). `restoreKey` reads it back.
 */
export async function keepKey(key: PrivateKeyRef | PairKey): Promise<unknown> {
  return (await backend()).keep(key);
}

export async function restoreKey<K extends PrivateKeyRef | PairKey>(kept: unknown): Promise<K> {
  return (await backend()).restore(kept) as K;
}

/** PBKDF2-HMAC-SHA-256 to 32 bytes, by WebCrypto or, on a page without it (plain http), the portable code. */
export async function pbkdf2Sha256(password: Bytes, salt: Bytes, iterations: number): Promise<Bytes> {
  requireValid(Number.isSafeInteger(iterations) && iterations > 0);
  return (await backend()).pbkdf2(password, salt, iterations);
}

export async function encryptJson(key: PairKey, iv: Bytes, additionalData: Bytes, payload: unknown): Promise<Bytes> {
  let json;
  try {
    json = JSON.stringify(payload);
  } catch {
    throw new AfarError('malformed');
  }
  requireValid(typeof json === 'string');
  return (await backend()).encrypt(key, iv, additionalData, utf8.encode(json));
}

export async function decryptJson(key: PairKey, iv: Bytes, additionalData: Bytes, ciphertext: Bytes): Promise<unknown> {
  requireValid(iv.length === 12);
  let plaintext;
  try {
    plaintext = await (await backend()).decrypt(key, iv, additionalData, ciphertext);
  } catch (error) {
    if (error instanceof AfarError) throw error;
    throw new AfarError('auth-failed');
  }
  try {
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    throw new AfarError('malformed');
  }
}
