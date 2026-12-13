import { gcm, hkdf256, p256 } from '../src/vendor/deps.js'

// Receiver-side implementation: parse the on-wire header and derive from the
// subscription private key. No access to the sender's ephemeral private key.
export function decryptRecord(body: Uint8Array, secret: Uint8Array, auth: Uint8Array) {
  const header = new DataView(body.buffer, body.byteOffset, body.byteLength)
  if (header.getUint32(16) !== 4096 || header.getUint8(20) !== 65) throw Error('Wrong record header')
  const utf8 = new TextEncoder()
  const sender = body.slice(21, 86), salt = body.slice(0, 16)
  const shared = p256.getSharedSecret(secret, sender, false).slice(1, 33)
  const context = Uint8Array.from([...utf8.encode('WebPush: info\0'), ...p256.getPublicKey(secret, false), ...sender])
  const ikm = hkdf256(shared, auth, context, 32)
  const key = hkdf256(ikm, salt, utf8.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = hkdf256(ikm, salt, utf8.encode('Content-Encoding: nonce\0'), 12)
  const clear = gcm(key, nonce).decrypt(body.slice(86))
  if (clear.at(-1) !== 2) throw Error('Wrong record delimiter')
  return clear.slice(0, -1)
}
