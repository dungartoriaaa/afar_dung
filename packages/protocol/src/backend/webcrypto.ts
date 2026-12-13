import { requireValid } from '../errors.js';
import type { Bytes, CryptoBackend, PairKey, PrivateKeyRef, PublicKeyRef } from './types.js';

const ecdh = { name: 'ECDH', namedCurve: 'P-256' };
const aes = { name: 'AES-GCM', length: 256 };
type Ref = PrivateKeyRef | PublicKeyRef | PairKey;

// The native key survives structured cloning into the phone's IndexedDB.
function wrap<T extends Ref>(native: CryptoKey): T {
  return Object.freeze({ native }) as unknown as T;
}

function unwrap(ref: Ref, type: KeyType): CryptoKey {
  // Older IndexedDB records hold the native key directly.
  const key = (ref as unknown as { native?: CryptoKey })?.native ?? ref as unknown as CryptoKey;
  requireValid(key?.type === type);
  if (type === 'secret') {
    requireValid(key.algorithm.name === aes.name && (key.algorithm as AesKeyAlgorithm).length === 256);
  } else {
    requireValid(key.algorithm.name === ecdh.name && (key.algorithm as EcKeyAlgorithm).namedCurve === 'P-256');
  }
  return key;
}

function material(secret: Bytes) {
  return crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey', 'deriveBits']);
}
function hkdf(salt: Bytes, info: Bytes) {
  return { name: 'HKDF', hash: 'SHA-256', salt, info };
}
function gcm(iv: Bytes, additionalData: Bytes) {
  return { name: 'AES-GCM', iv, additionalData, tagLength: 128 };
}

export const webcrypto: CryptoBackend = {
  async generateKeyPair(extractable) {
    const keys = await crypto.subtle.generateKey(ecdh, extractable, ['deriveBits']);
    return { privateKey: wrap<PrivateKeyRef>(keys.privateKey), publicKey: wrap<PublicKeyRef>(keys.publicKey) };
  },
  async importPublic(bytes) {
    return wrap<PublicKeyRef>(await crypto.subtle.importKey('raw', bytes, ecdh, true, []));
  },
  async exportPublic(key) {
    return new Uint8Array(await crypto.subtle.exportKey('raw', unwrap(key, 'public')));
  },
  async importPrivate(jwk, extractable) {
    return wrap<PrivateKeyRef>(await crypto.subtle.importKey('jwk', jwk, ecdh, extractable, ['deriveBits']));
  },
  exportPrivate(ref) {
    const key = unwrap(ref, 'private');
    requireValid(key.extractable);
    return crypto.subtle.exportKey('jwk', key);
  },
  async digest(bytes) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  },
  async sharedSecret(own, peer) {
    const raw = await crypto.subtle.deriveBits({ name: 'ECDH', public: unwrap(peer, 'public') }, unwrap(own, 'private'), 256);
    return new Uint8Array(raw);
  },
  async deriveAes(secret, salt, info) {
    const key = await crypto.subtle.deriveKey(hkdf(salt, info), await material(secret), aes, false, ['encrypt', 'decrypt']);
    return wrap<PairKey>(key);
  },
  async deriveCode(secret, salt, info) {
    return new Uint8Array(await crypto.subtle.deriveBits(hkdf(salt, info), await material(secret), 32));
  },
  async encrypt(key, iv, aad, plaintext) {
    return new Uint8Array(await crypto.subtle.encrypt(gcm(iv, aad), unwrap(key, 'secret'), plaintext));
  },
  async decrypt(key, iv, aad, ciphertext) {
    return new Uint8Array(await crypto.subtle.decrypt(gcm(iv, aad), unwrap(key, 'secret'), ciphertext));
  },
  // The native key in its wrapper clones into IndexedDB as it is, and stays non-extractable there.
  keep(key) {
    return key;
  },
  restore(kept) {
    return kept as PrivateKeyRef | PairKey;
  },
  async pbkdf2(password, salt, iterations) {
    const key = await crypto.subtle.importKey('raw', password, 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
  },
};
