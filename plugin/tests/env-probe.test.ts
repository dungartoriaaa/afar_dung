import { describe, expect, test } from 'claude-code/testing'

// Spike S12a (2026-12-07, Claude Code 2.1.332): the hooks environment's
// crypto.subtle has digest and nothing else, so the mod cannot run ECDH,
// HKDF or AES-GCM through WebCrypto. Task T06 adds a pure-JS backend to
// packages/protocol. If this test starts failing, the engine gained more of
// WebCrypto and the backend choice can be revisited.
describe('hooks environment', () => {
  test('crypto.subtle offers digest only', () => {
    const subtle = crypto.subtle as unknown as Record<string, unknown>
    const names = ['digest', 'importKey', 'generateKey', 'deriveBits', 'encrypt', 'decrypt', 'exportKey']
    expect(names.filter(name => typeof subtle[name] === 'function')).toEqual(['digest'])
  })

  test('random bytes are available', () => {
    expect(crypto.getRandomValues(new Uint8Array(16)).length).toBe(16)
  })
})
