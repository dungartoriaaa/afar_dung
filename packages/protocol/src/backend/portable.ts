import { gcm } from '@noble/ciphers/aes.js';
import { equalBytes } from '@noble/ciphers/utils.js';
import { p256 } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { b64urlDecode, b64urlEncode } from '../encoding.js';
import { requireValid } from '../errors.js';
import type { Bytes, CryptoBackend, PairKey, PrivateKeyRef, PublicKeyRef } from './types.js';

// Keep bytes off the object, including symbol properties and structured clones.
function keyStore<Ref extends object, Value>() {
  const values = new WeakMap<Ref, Value>();
  return {
    wrap(value: Value): Ref {
      const ref = Object.freeze({ toJSON() { throw new TypeError('Cannot serialize a key'); } }) as unknown as Ref;
      values.set(ref, value);
      return ref;
    },
    read(ref: Ref): Value {
      const value = values.get(ref);
      requireValid(value !== undefined);
      return value;
    },
    has(ref: unknown): ref is Ref {
      return typeof ref === 'object' && ref !== null && values.has(ref as Ref);
    },
  };
}

/** What `keep` gives IndexedDB: the bytes, since a page without WebCrypto (plain http) has no CryptoKey to keep. */
type Kept = { portable: 'private'; bytes: Bytes; extractable: boolean } | { portable: 'pair'; bytes: Bytes };

const privateKeys = keyStore<PrivateKeyRef, { bytes: Bytes; extractable: boolean }>();
const publicKeys = keyStore<PublicKeyRef, Bytes>();
const aesKeys = keyStore<PairKey, Bytes>();

export const portable: CryptoBackend = {
  generateKeyPair(extractable) {
    const bytes = p256.utils.randomSecretKey();
    return {
      privateKey: privateKeys.wrap({ bytes, extractable }),
      publicKey: publicKeys.wrap(p256.getPublicKey(bytes, false)),
    };
  },
  importPublic(bytes) {
    requireValid(p256.utils.isValidPublicKey(bytes, false));
    return publicKeys.wrap(bytes);
  },
  exportPublic(key) {
    return publicKeys.read(key);
  },
  importPrivate(jwk, extractable) {
    const bytes = b64urlDecode(jwk.d!);
    const publicPoint = p256.getPublicKey(bytes, false);
    requireValid(equalBytes(publicPoint.subarray(1, 33), b64urlDecode(jwk.x!)) &&
      equalBytes(publicPoint.subarray(33), b64urlDecode(jwk.y!)));
    return privateKeys.wrap({ bytes, extractable });
  },
  exportPrivate(key) {
    const { bytes, extractable } = privateKeys.read(key);
    requireValid(extractable);
    const point = p256.getPublicKey(bytes, false);
    return {
      kty: 'EC', crv: 'P-256', d: b64urlEncode(bytes),
      x: b64urlEncode(point.subarray(1, 33)), y: b64urlEncode(point.subarray(33)),
      ext: true, key_ops: ['deriveBits'],
    };
  },
  digest: sha256,
  sharedSecret(own, peer) {
    // SEC1 compressed form is the parity prefix followed by the 32-byte ECDH x coordinate.
    const point = p256.getSharedSecret(privateKeys.read(own).bytes, publicKeys.read(peer), true);
    const secret = point.slice(1);
    point.fill(0);
    return secret;
  },
  deriveAes(secret, salt, info) {
    return aesKeys.wrap(hkdf(sha256, secret, salt, info, 32));
  },
  deriveCode(secret, salt, info) {
    return hkdf(sha256, secret, salt, info, 4);
  },
  encrypt(key, iv, aad, plaintext) {
    return gcm(aesKeys.read(key), iv, aad).encrypt(plaintext);
  },
  decrypt(key, iv, aad, ciphertext) {
    return gcm(aesKeys.read(key), iv, aad).decrypt(ciphertext);
  },
  keep(key) {
    if (privateKeys.has(key)) return { portable: 'private', ...privateKeys.read(key) } satisfies Kept;
    requireValid(aesKeys.has(key));
    return { portable: 'pair', bytes: aesKeys.read(key as PairKey) } satisfies Kept;
  },
  restore(kept) {
    const k = kept as Partial<Kept> | null;
    requireValid(k?.bytes instanceof Uint8Array && k.bytes.length === 32);
    if (k.portable === 'pair') return aesKeys.wrap(k.bytes);
    requireValid(k.portable === 'private' && p256.utils.isValidSecretKey(k.bytes));
    return privateKeys.wrap({ bytes: k.bytes, extractable: (k as { extractable?: unknown }).extractable === true });
  },
  // The async form yields to the page every few milliseconds, so a PIN check never freezes it.
  pbkdf2(password, salt, iterations) {
    return pbkdf2Async(sha256, password, salt, { c: iterations, dkLen: 32 }) as Promise<Bytes>;
  },
};
