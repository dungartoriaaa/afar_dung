import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import vector from '../vectors/v1.json' with { type: 'json' };
import {
  AfarError, b64urlDecode, b64urlEncode, createTicket, derivePairing, exportPrivateKeyJwk,
  exportPublicKey, fingerprint, generateKeyPair, importPrivateKeyJwk, importPublicKey,
  keepKey, open, openWelcome, openWithTicket, restoreKey, seal, sealWelcome, sealWithTicket, ticketFromUrl, ticketToUrl,
} from '../src/index.js';
import type { Envelope, Ticket } from '../src/index.js';
import { backend } from '../src/backend/index.js';
import { portable } from '../src/backend/portable.js';
import { webcrypto } from '../src/backend/webcrypto.js';

declare module 'vitest' {
  interface ProvidedContext { portableRun: boolean }
}

const envelope: Envelope = { ...vector.envelope, v: 1 };
const recipient = { expectedFrom: envelope.from, self: envelope.to };
const ticket: Ticket = { ...vector.ticket, v: 1 };
const url = ticketToUrl('https://app.example', ticket);
const now = ticket.expiresAt - 1;
const failure = (code: AfarError['code']) => expect.objectContaining({ name: 'AfarError', code });

async function pair(role: 'computer' | 'device', credentials = ticket) {
  return derivePairing({
    role, ownPrivateKey: await importPrivateKeyJwk(vector[role].privateJwk),
    ownPublicKey: vector[role].publicKey, peerPublicKey: vector[role === 'computer' ? 'device' : 'computer'].publicKey,
    ticketSecret: credentials.secret, ticketId: credentials.ticketId,
  });
}

function flip(text: string): string {
  const bytes = b64urlDecode(text);
  bytes[0] ^= 1;
  return b64urlEncode(bytes);
}

afterEach(() => vi.restoreAllMocks());

describe('encoding and keys', () => {
  it('selects the expected backend once for this runtime', async () => {
    const isPortable = inject('portableRun');
    if (isPortable) expect(Object.keys(crypto.subtle)).toEqual(['digest']);
    expect(await backend()).toBe(isPortable ? portable : webcrypto);
    vi.spyOn(globalThis, 'crypto', 'get').mockImplementation(() => { throw new Error('second probe'); });
    expect(await backend()).toBe(isPortable ? portable : webcrypto);
  });
  it.each([['', ''], ['f', 'Zg'], ['fo', 'Zm8'], ['foo', 'Zm9v']])('base64url %j', (plain, encoded) => {
    const bytes = new TextEncoder().encode(plain);
    expect(b64urlEncode(bytes)).toBe(encoded);
    expect(b64urlDecode(encoded)).toEqual(bytes);
  });
  it.each(['Zh', 'Zm9', 'Zg=', '+w', '/w', 'A', 'Z g'])('rejects noncanonical %j', value => {
    expect(() => b64urlDecode(value)).toThrow(failure('malformed'));
  });
  it('matches the public point and fingerprint in the independent vector', async () => {
    expect(await fingerprint(vector.computer.publicKey)).toBe(ticket.fp);
    expect(await exportPublicKey(await importPublicKey(vector.computer.publicKey))).toBe(vector.computer.publicKey);
    await expect(importPublicKey(b64urlEncode(new Uint8Array(65).fill(4)))).rejects.toThrow(failure('malformed'));
  });
  it('exports machine keys on opt-in and keeps device keys non-extractable', async () => {
    const machine = await generateKeyPair({ extractable: true });
    const jwk = await exportPrivateKeyJwk(machine.privateKey);
    expect(await exportPrivateKeyJwk(await importPrivateKeyJwk(jwk, true))).toEqual(jwk);
    await expect(exportPrivateKeyJwk(await importPrivateKeyJwk(jwk))).rejects.toThrow(failure('malformed'));
    const device = await generateKeyPair();
    await expect(exportPrivateKeyJwk(device.privateKey)).rejects.toThrow(failure('malformed'));
    expect(b64urlDecode(await exportPublicKey(device.publicKey))).toHaveLength(65);
    await expect(importPrivateKeyJwk({ kty: 'oct' })).rejects.toThrow(failure('malformed'));
  });
  it('rejects inconsistent coordinates and restricted private JWKs', async () => {
    const jwk = vector.computer.privateJwk;
    for (const bad of [{ ...jwk, x: vector.device.privateJwk.x }, { ...jwk, d: '' },
      { ...jwk, key_ops: ['sign'] }, { ...jwk, use: 'sig' }, { ...jwk, ext: false }]) {
      await expect(importPrivateKeyJwk(bad, true)).rejects.toThrow(failure('malformed'));
    }
  });
  it('protects private and pair keys across serialization', async () => {
    const privateKey = await importPrivateKeyJwk(vector.device.privateJwk);
    const { key } = await pair('device');
    if (inject('portableRun')) {
      for (const ref of [privateKey, key]) {
        expect(Object.isFrozen(ref)).toBe(true);
        expect(() => JSON.stringify({ ref })).toThrow();
      }
    } else {
      const native = (privateKey as unknown as { native: CryptoKey }).native;
      expect(native.extractable).toBe(false);
      await expect(crypto.subtle.exportKey('jwk', native)).rejects.toThrow();
      const aes = (key as unknown as { native: CryptoKey }).native;
      expect(aes.algorithm).toEqual({ name: 'AES-GCM', length: 256 });
      await expect(crypto.subtle.exportKey('raw', aes)).rejects.toThrow();
      const saved = structuredClone({ privateKey, key });
      await expect(exportPrivateKeyJwk(saved.privateKey)).rejects.toThrow(failure('malformed'));
      expect(await open({ ...recipient, key: saved.key, envelope })).toEqual(vector.payload);
      // Existing IndexedDB records contain the native key without a wrapper.
      expect(await open({ ...recipient, key: aes as unknown as typeof key, envelope })).toEqual(vector.payload);
    }
  });
  it('reopens a paired phone from its saved keys without making its private key exportable', async () => {
    const privateKey = await importPrivateKeyJwk(vector.device.privateJwk);
    const { key } = await pair('device');
    const saved = structuredClone({ privateKey: await keepKey(privateKey), key: await keepKey(key) });
    const restoredPrivateKey = await restoreKey<typeof privateKey>(saved.privateKey);
    const restoredKey = await restoreKey<typeof key>(saved.key);
    await expect(exportPrivateKeyJwk(restoredPrivateKey)).rejects.toThrow(failure('malformed'));
    expect(await open({ ...recipient, key: restoredKey, envelope })).toEqual(vector.payload);
    const paired = await derivePairing({
      role: 'device', ownPrivateKey: restoredPrivateKey, ownPublicKey: vector.device.publicKey,
      peerPublicKey: vector.computer.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret,
    });
    expect(paired.confirmCode).toBe(vector.confirmCode);
    expect(await open({ ...recipient, key: paired.key, envelope })).toEqual(vector.payload);
  });
});

describe('pairing tickets', () => {
  it('creates fresh credentials and a three-minute QR with every value in the fragment', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const input = { relay: ticket.relay, room: 'room + & # ☀', machinePublicKey: vector.computer.publicKey };
    const t = await createTicket(input);
    const next = await createTicket({ ...input, ttlMs: 5 });
    expect(t.expiresAt).toBe(181000);
    expect(next.expiresAt).toBe(1005);
    expect(next.ticketId).not.toBe(t.ticketId);
    expect(next.secret).not.toBe(t.secret);
    expect(b64urlDecode(t.secret)).toHaveLength(32);
    expect(b64urlDecode(t.ticketId)).toHaveLength(16);
    const link = ticketToUrl('https://app.example/pair', t);
    expect(link.split('#')[0]).toBe('https://app.example/pair');
    expect(ticketFromUrl(link)).toEqual(t);
  });
  it('enforces expiry at the exact boundary', () => {
    expect(ticketFromUrl(url, now)).toEqual(ticket);
    expect(() => ticketFromUrl(url, ticket.expiresAt)).toThrow(failure('expired'));
  });
  it.each(['?', '', 'javascript:alert(1)', 'https://app.example/?' + url.split('#')[1],
    url + '&secret=' + ticket.secret, url.replace('v=1', 'v=2'), url.replace('room=', 'omitted='),
    url.replace('room=', 'room=%zz'), url.replace(ticket.secret, 'abc'), url.replace('expiresAt=', 'expiresAt=-'),
  ])('rejects a malformed pairing URL', bad => {
    expect(() => ticketFromUrl(bad, now)).toThrow(failure('malformed'));
  });
  it('matches the ticket ciphertext vector and authenticates the ticket id and secret', async () => {
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockReturnValueOnce(b64urlDecode(vector.hello.iv));
    expect(await sealWithTicket(ticket, vector.hello.payload)).toBe(vector.hello.sealed);
    expect(await openWithTicket(ticket, vector.hello.sealed)).toEqual(vector.hello.payload);
    for (const field of ['ticketId', 'secret'] as const) {
      await expect(openWithTicket({ ...ticket, [field]: flip(ticket[field]) }, vector.hello.sealed))
        .rejects.toThrow(failure('auth-failed'));
    }
    await expect(openWithTicket(ticket, flip(vector.hello.sealed))).rejects.toThrow(failure('auth-failed'));
  });
  it('seals the welcome with the pair key, so the QR alone cannot open it', async () => {
    const welcome = { v: 1, kind: 'welcome', deviceId: 'device', deviceToken: 'token', computer: 'Desk' } as const;
    const sealed = await sealWelcome((await pair('computer')).key, ticket.ticketId, welcome);
    expect(await openWelcome((await pair('device')).key, ticket.ticketId, sealed)).toEqual(welcome);
    // The ticket key is what anyone who saw the QR holds.
    await expect(openWithTicket(ticket, sealed)).rejects.toThrow(failure('auth-failed'));
    await expect(openWelcome((await pair('device')).key, flip(ticket.ticketId), sealed)).rejects.toThrow(failure('auth-failed'));
    await expect(openWelcome((await pair('device')).key, ticket.ticketId, flip(sealed))).rejects.toThrow(failure('auth-failed'));
  });
});

describe('pairwise envelopes', () => {
  it.runIf(inject('portableRun'))('reports portable seal plus open latency for 1 KiB of JSON', async () => {
    const { key } = await pair('computer');
    const payload = 'a'.repeat(1022); // Two JSON quotes bring the plaintext to 1024 bytes.
    const samples: number[] = [];
    let opened: unknown;
    for (let seq = 0; seq < 250; seq++) {
      const start = performance.now();
      const frame = await seal({ key, room: envelope.room, from: envelope.from, to: envelope.to, seq, payload });
      opened = await open({ ...recipient, key, envelope: frame, lastSeq: seq - 1 });
      if (seq >= 50) samples.push(performance.now() - start);
    }
    expect(opened).toBe(payload);
    samples.sort((a, b) => a - b);
    console.info(`Portable seal + open, 1 KiB JSON, 200 samples: p50 ${samples[99].toFixed(3)} ms`);
  });
  it('both roles match the padded code and fixed ciphertext byte for byte', async () => {
    const computer = await pair('computer');
    const device = await pair('device');
    expect(computer.confirmCode).toBe(vector.confirmCode);
    expect(device.confirmCode).toBe(vector.confirmCode);
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockReturnValueOnce(b64urlDecode(envelope.iv));
    expect(await seal({ ...envelope, key: computer.key, payload: vector.payload })).toEqual(envelope);
    expect(await open({ ...recipient, key: device.key, envelope })).toEqual(vector.payload);
  });
  it('uses fresh IVs and handles JSON values in either direction', async () => {
    const { key } = await pair('device');
    const input = { ...envelope, from: envelope.to, to: envelope.from, seq: 0, key, payload: [false, null, '✓', 0] };
    const a = await seal(input);
    const b = await seal(input);
    expect(a.iv).not.toBe(b.iv);
    expect(b64urlDecode(a.iv)).toHaveLength(12);
    expect(await open({ expectedFrom: envelope.to, self: envelope.from, key: (await pair('computer')).key,
      envelope: a, lastSeq: -1 })).toEqual(input.payload);
  });
  it('rejects reflection and either incorrect endpoint on an authentic envelope', async () => {
    const { key } = await pair('computer');
    for (const endpoints of [{ expectedFrom: envelope.to, self: envelope.from },
      { ...recipient, expectedFrom: 'another sender' }, { ...recipient, self: 'another recipient' }]) {
      await expect(open({ ...endpoints, key, envelope })).rejects.toThrow(failure('auth-failed'));
    }
  });
  it.each(['room', 'from', 'to', 'seq', 'ct', 'iv'] as const)('authenticates %s', async field => {
    const { key } = await pair('device');
    const changed = field === 'seq' ? 1 : field === 'ct' || field === 'iv' ? flip(envelope[field]) : 'other';
    const tampered = { ...envelope, [field]: changed };
    await expect(open({ expectedFrom: tampered.from, self: tampered.to, key, envelope: tampered, lastSeq: 2 }))
      .rejects.toThrow(failure('auth-failed'));
  });
  it.each(['ticketId', 'secret'] as const)('a different %s derives a different key', async field => {
    const { key } = await pair('device', { ...ticket, [field]: flip(ticket[field]) });
    await expect(open({ ...recipient, key, envelope })).rejects.toThrow(failure('auth-failed'));
  });
  it('accepts a new sequence and rejects duplicates and older deliveries', async () => {
    const { key } = await pair('device');
    expect(await open({ ...recipient, key, envelope, lastSeq: 41 })).toEqual(vector.payload);
    for (const lastSeq of [42, 43]) {
      await expect(open({ ...recipient, key, envelope, lastSeq })).rejects.toThrow(failure('replayed'));
    }
    for (const seq of [1.5, -1, 2 ** 53]) {
      await expect(open({ ...recipient, key, envelope: { ...envelope, seq } })).rejects.toThrow(failure('malformed'));
    }
  });
});
