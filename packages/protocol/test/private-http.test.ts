import { describe, expect, inject, it } from 'vitest';
import {
  AfarError, b64urlEncode, derivePairing, exportPublicKey, generateKeyPair, hostOf, isAllowedOrigin, isPrivateHost, isPrivateHttp, isRelayAddress,
  keepKey, open, pbkdf2Sha256, restoreKey, seal, ticketFromUrl, ticketToUrl,
} from '../src/index.js';
import type { Ticket } from '../src/index.js';
import vector from '../vectors/v1.json' with { type: 'json' };

// The same list and spelling as scripts/afar-server.sh (relay_address), read as written.
describe('plain http on a private network (docs/private-network.md)', () => {
  it.each([
    'http://localhost:8787', 'http://127.0.0.1', 'http://127.0.0.2', 'http://[::1]:8080',
    'http://10.0.0.5:8080', 'http://10.255.255.255', 'http://172.16.0.1', 'http://172.31.255.255', 'http://192.168.1.20:8080',
    'http://100.64.0.1', 'http://100.127.255.254', 'http://169.254.10.10',
    'http://[fd12:3456::1]:8080', 'http://[fc00::1]', 'http://[FD00::5]', 'http://[fe80::1]', 'http://[febf::1]',
    'http://relay', 'http://afar-relay:8080', 'http://RELAY.local', 'http://relay.lan', 'http://relay.internal',
    'http://relay.intranet', 'http://relay.corp', 'http://relay.home.arpa', 'http://relay.localhost', 'http://0xrelay',
  ])('allows %s', address => {
    expect(isPrivateHost(hostOf(address)!)).toBe(true);
    expect(isAllowedOrigin(address)).toBe(true);
    expect(isRelayAddress(address)).toBe(true);
  });

  it.each([
    'http://8.8.8.8', 'http://9.255.255.255', 'http://11.0.0.1', 'http://172.15.0.1', 'http://172.32.0.1',
    'http://192.167.1.1', 'http://100.63.0.1', 'http://100.128.0.1', 'http://169.253.0.1', 'http://0.0.0.0',
    // Spellings a URL parser reads as other addresses, refused as scripts/afar-server.sh refuses them.
    'http://0x0a.1', 'http://010.0.0.1', 'http://10.1', 'http://192.168.1', 'http://0x0a000001', 'http://167772161', 'http://10.0.0.256',
    // IPv6 only with the first group in full, hex and colons only.
    'http://[2001:db8::1]', 'http://[fec0::1]', 'http://[fc0::1]', 'http://[fe8::1]', 'http://[::ffff:10.0.0.1]', 'http://[::]',
    'http://[fd00::1.2.3.4]', 'http://[0:0:0:0:0:0:0:1]',
    'http://relay.example.com', 'http://relay.corp.test', 'http://corp.example', 'http://evil.com.corp.example',
    'http://relay.corp.', 'http://-relay.corp', 'http://relay-', 'http://.local', 'http://a..corp', 'http://relay_1',
    'http://relay:', 'http://relay:80x', 'HTTP://10.0.0.5', 'ftp://10.0.0.5', '10.0.0.5',
  ])('keeps %s https only', address => {
    expect(isAllowedOrigin(address)).toBe(false);
    expect(isRelayAddress(address)).toBe(false);
  });

  it('takes https anywhere, and a relay on plain http with no query, fragment or user', () => {
    expect(isAllowedOrigin('https://relay.example.com/x')).toBe(true);
    expect(isRelayAddress('https://relay.example.com')).toBe(true);
    expect(isAllowedOrigin('http://10.0.0.5:8080/#ticketId=x')).toBe(true);
    for (const odd of ['http://10.0.0.5/?a', 'http://10.0.0.5/#a', 'http://user@10.0.0.5', 'http://10.0.0.5/a@b']) {
      expect(isRelayAddress(odd)).toBe(false);
    }
  });

  it('names plain http away from this computer apart from loopback', () => {
    expect(isPrivateHttp('http://10.0.0.5:8080')).toBe(true);
    expect(isPrivateHttp('http://relay.corp/#x')).toBe(true);
    for (const local of ['http://127.0.0.1:8787', 'http://127.0.0.2', 'http://localhost', 'http://app.localhost', 'http://[::1]']) {
      expect(isPrivateHttp(local)).toBe(false);
    }
    expect(isPrivateHttp('https://10.0.0.5')).toBe(false);
    expect(isPrivateHttp('http://relay.example.com')).toBe(false);
  });

  it('reads the host as written, without its port', () => {
    expect(hostOf('http://10.0.0.5:8080/x')).toBe('10.0.0.5');
    expect(hostOf('http://[fd00::1]:8080')).toBe('[fd00::1]');
    expect(hostOf('http://Relay.corp#x')).toBe('relay.corp');
    expect(hostOf('http://relay.corp:8a')).toBeUndefined();
    expect(hostOf('relay.corp')).toBeUndefined();
  });

  it('pairs from an app and to a relay on a private network, never on a public http host or an odd spelling', () => {
    const ticket: Ticket = { ...vector.ticket, v: 1, relay: 'http://10.0.0.5:8080' };
    const link = ticketToUrl('http://10.0.0.5:8080', ticket);
    expect(ticketFromUrl(link, ticket.expiresAt - 1)).toEqual(ticket);
    expect(() => ticketToUrl('http://app.example.com', ticket)).toThrow(AfarError);
    expect(() => ticketToUrl('http://010.0.0.5:8080', ticket)).toThrow(AfarError);
    expect(() => ticketFromUrl(link.replace('http://10.0.0.5:8080', 'http://0x0a000005:8080'), ticket.expiresAt - 1)).toThrow(AfarError);
    expect(() => ticketToUrl('https://app.example', { ...ticket, relay: 'http://relay.example.com' })).toThrow(AfarError);
  });
});

describe('pbkdf2Sha256', () => {
  // RFC 7914 section 11, the PBKDF2-HMAC-SHA-256 vector with one iteration, and a longer one checked against OpenSSL.
  it('matches the known vectors on this backend', async () => {
    const utf8 = (text: string) => new TextEncoder().encode(text);
    const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    const one = await pbkdf2Sha256(utf8('passwd'), utf8('salt'), 1);
    expect(hex(one)).toBe('55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc');
    const many = await pbkdf2Sha256(utf8('password'), utf8('salt'), 4096);
    expect(hex(many)).toBe('c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a');
    expect(b64urlEncode(many)).toHaveLength(43);
    await expect(pbkdf2Sha256(utf8('x'), utf8('salt'), 0)).rejects.toThrow(AfarError);
  });
});

describe('keepKey and restoreKey', () => {
  // The phone keeps its keys in IndexedDB, a structured clone: on plain http they are the portable code's.
  it('keeps a private key and a pair key through a structured clone, and they still work', async () => {
    const phone = await generateKeyPair();
    const computer = await generateKeyPair();
    const input = { ownPublicKey: await exportPublicKey(phone.publicKey), peerPublicKey: await exportPublicKey(computer.publicKey),
      ticketId: vector.ticket.ticketId, ticketSecret: vector.ticket.secret };
    const { key } = await derivePairing({ ...input, role: 'device', ownPrivateKey: phone.privateKey });
    const privateKey = await restoreKey(structuredClone(await keepKey(phone.privateKey)));
    const pairKey = await restoreKey(structuredClone(await keepKey(key)));
    const again = await derivePairing({ ...input, role: 'device', ownPrivateKey: privateKey as typeof phone.privateKey });
    const room = 'r', from = 'device', to = 'computer';
    const frame = await seal({ key: pairKey as typeof key, room, from, to, seq: 1, payload: { hi: 1 } });
    expect(await open({ key: again.key, envelope: frame, expectedFrom: from, self: to, lastSeq: 0 })).toEqual({ hi: 1 });
    // The portable code checks what it reads back; a CryptoKey is checked where it is used.
    if (inject('portableRun')) await expect(restoreKey({ portable: 'pair', bytes: new Uint8Array(3) })).rejects.toThrow();
  });
});
