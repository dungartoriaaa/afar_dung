export type Bytes = Uint8Array<ArrayBuffer>;

declare const keyKind: unique symbol;
type KeyRef<Kind extends string> = { readonly [keyKind]: Kind };
export type PrivateKeyRef = KeyRef<'private'>;
export type PublicKeyRef = KeyRef<'public'>;
export type PairKey = KeyRef<'pair'>;

export interface KeyPair {
  privateKey: PrivateKeyRef;
  publicKey: PublicKeyRef;
}

// The EC fields of a JSON Web Key, usable in runtimes without DOM declarations.
export interface PrivateKeyJwk {
  kty?: string;
  crv?: string;
  d?: string;
  x?: string;
  y?: string;
  ext?: boolean;
  key_ops?: string[];
  use?: string;
  alg?: string;
}

type Result<T> = T | Promise<T>;

export interface CryptoBackend {
  generateKeyPair(extractable: boolean): Result<KeyPair>;
  importPublic(bytes: Bytes): Result<PublicKeyRef>;
  exportPublic(key: PublicKeyRef): Result<Bytes>;
  importPrivate(jwk: PrivateKeyJwk, extractable: boolean): Result<PrivateKeyRef>;
  exportPrivate(key: PrivateKeyRef): Result<PrivateKeyJwk>;
  digest(bytes: Bytes): Result<Bytes>;
  sharedSecret(own: PrivateKeyRef, peer: PublicKeyRef): Result<Bytes>;
  deriveAes(secret: Bytes, salt: Bytes, info: Bytes): Result<PairKey>;
  deriveCode(secret: Bytes, salt: Bytes, info: Bytes): Result<Bytes>;
  encrypt(key: PairKey, iv: Bytes, aad: Bytes, plaintext: Bytes): Result<Bytes>;
  decrypt(key: PairKey, iv: Bytes, aad: Bytes, ciphertext: Bytes): Result<Bytes>;
  /** PBKDF2-HMAC-SHA-256, 32 bytes: the phone's app lock PIN. */
  pbkdf2(password: Bytes, salt: Bytes, iterations: number): Promise<Bytes>;
  /** A private or pair key as the phone's IndexedDB can keep it, and back. */
  keep(key: PrivateKeyRef | PairKey): unknown;
  restore(kept: unknown): PrivateKeyRef | PairKey;
}
