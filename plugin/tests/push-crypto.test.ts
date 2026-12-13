import { expect, test } from 'claude-code/testing'
import { encodeRecord, encryptPush } from '../src/push/encryption'
import { b64urlDecode, b64urlEncode, p256 } from '../src/vendor/deps.js'
import { decryptRecord } from './push-receiver'

test('RFC 8291 Appendix A produces every byte of the Section 5 example', () => {
  const decode = b64urlDecode
  const body = encodeRecord(
    decode('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'),
    decode('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'),
    decode('BTBZMqHH6r4Tts7J_aSIgg'), decode('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
    decode('DGv6ra1nlYgDCS1FRnbzlw'))
  expect(b64urlEncode(body)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

test('random sender keys and salts produce independently decryptable single records', () => {
  const secret = p256.utils.randomSecretKey(), auth = crypto.getRandomValues(new Uint8Array(16))
  const receiver = p256.getPublicKey(secret, false)
  const bytes = new TextEncoder().encode('Two encryption layers 🔐')
  const one = encryptPush(bytes, receiver, auth), two = encryptPush(bytes, receiver, auth)
  for (const body of [one, two]) {
    expect(b64urlEncode(decryptRecord(body, secret, auth))).toBe(b64urlEncode(bytes))
  }
  expect(b64urlEncode(one.slice(0, 16)) === b64urlEncode(two.slice(0, 16))).toBe(false)
  expect(b64urlEncode(one.slice(21, 86)) === b64urlEncode(two.slice(21, 86))).toBe(false)
})
