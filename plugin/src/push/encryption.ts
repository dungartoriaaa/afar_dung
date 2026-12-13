import { gcm, hkdf256, p256 } from '../vendor/deps.js'

const utf8 = new TextEncoder()
const info = utf8.encode('WebPush: info\0')
const keyLabel = utf8.encode('Content-Encoding: aes128gcm\0')
const nonceLabel = utf8.encode('Content-Encoding: nonce\0')

// RFC 8291: 86 bytes of header plus the final delimiter and authentication tag.
export const OVERHEAD = 86 + 1 + 16

export function encodeRecord(plaintext: Uint8Array, receiver: Uint8Array, auth: Uint8Array,
  senderSecret: Uint8Array, salt: Uint8Array) {
  if (salt.length !== 16 || auth.length !== 16 || !p256.utils.isValidPublicKey(receiver, false) ||
      plaintext.length + 17 >= 4096) throw Error('Invalid Web Push record')
  const sender = p256.getPublicKey(senderSecret, false)
  const shared = p256.getSharedSecret(senderSecret, receiver, true).subarray(1)
  const context = new Uint8Array(info.length + 130)
  context.set(info)
  context.set(receiver, info.length)
  context.set(sender, info.length + 65)
  const ikm = hkdf256(shared, auth, context, 32)
  const key = hkdf256(ikm, salt, keyLabel, 16)
  const nonce = hkdf256(ikm, salt, nonceLabel, 12)
  const record = new Uint8Array(plaintext.length + 1)
  record.set(plaintext)
  record[plaintext.length] = 2
  const body = new Uint8Array(plaintext.length + OVERHEAD)
  body.set(salt)
  new DataView(body.buffer).setUint32(16, 4096)
  body[20] = sender.length
  body.set(sender, 21)
  body.set(gcm(key, nonce).encrypt(record), 86)
  return body
}

export function encryptPush(plaintext: Uint8Array, receiver: Uint8Array, auth: Uint8Array) {
  return encodeRecord(plaintext, receiver, auth, p256.utils.randomSecretKey(), crypto.getRandomValues(new Uint8Array(16)))
}
