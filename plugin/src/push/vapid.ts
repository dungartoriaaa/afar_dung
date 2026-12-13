import type { EngineInterface } from 'claude-code'
import { b64urlDecode, b64urlEncode, p256 } from '../vendor/deps.js'
import { versionedStore } from '../compat/store'

const utf8 = new TextEncoder()
const header = b64urlEncode(utf8.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
type SigningKey = { kty: 'EC'; crv: 'P-256'; x: string; y: string; d: string }
type Vapid = { privateKey: SigningKey; publicKey: string }

export async function vapidKey($: EngineInterface): Promise<Vapid> {
  for (;;) {
    const held = await versionedStore($).get('push.vapid', { isVersioned: true })
    if (held.value !== undefined) return held.value as Vapid
    const secret = p256.utils.randomSecretKey()
    const point = p256.getPublicKey(secret, false)
    const privateKey: SigningKey = { kty: 'EC', crv: 'P-256', x: b64urlEncode(point.subarray(1, 33)),
      y: b64urlEncode(point.subarray(33)), d: b64urlEncode(secret) }
    const candidate = { privateKey, publicKey: b64urlEncode(point) }
    if ((await versionedStore($).set('push.vapid', candidate, { ifVersion: held.version })).isSet) return candidate
  }
}

export function authorization(key: Vapid, endpoint: string) {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: 'https://github.com/nk-batman21/afar' }
  const input = header + '.' + b64urlEncode(utf8.encode(JSON.stringify(claims)))
  const signature = p256.sign(utf8.encode(input), b64urlDecode(key.privateKey.d))
  return 'vapid t=' + input + '.' + b64urlEncode(signature) + ', k=' + key.publicKey
}
