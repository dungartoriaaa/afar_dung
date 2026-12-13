import { describe, expect, it } from 'vitest';
import { parseHello, parseWelcome } from '../src/index.js';

const hello = { v: 1, kind: 'hello', devicePublicKey: 'public-point', label: 'Mobile' };
const welcome = { v: 1, kind: 'welcome', deviceId: 'device', deviceToken: 'token', computer: 'Desk' };

describe('pairing payloads', () => {
  it('returns only the fields carried by each message', () => {
    expect(parseHello({ ...hello, extra: 1 })).toEqual(hello);
    expect(parseWelcome({ ...welcome, extra: 1 })).toEqual(welcome);
  });
  it('carries the session the QR was shown in when it is an id, and drops anything else', () => {
    const session = '0f8c2d6e-1b2a-4c3d-9e8f-001122334455';
    expect(parseWelcome({ ...welcome, session })).toEqual({ ...welcome, session });
    for (const bad of ['../settings', 'a b', '', 'x'.repeat(65), 42, null]) {
      expect(parseWelcome({ ...welcome, session: bad })).toEqual(welcome);
    }
  });
  it('cleans control characters and limits labels to 40 Unicode characters', () => {
    expect(parseHello({ ...hello, label: ' \u0000M\nob\u0085ile\u007f ' })).toEqual(hello);
    expect(parseHello({ ...hello, label: '\r\t ' })?.label).toBe('Phone');
    expect(parseHello({ ...hello, label: '📱'.repeat(41) })?.label).toBe('📱'.repeat(40));
    expect(parseHello({ ...hello, label: 'a'.repeat(39) + ' b' })?.label).toBe('a'.repeat(39));
  });
  it.each([null, [], welcome, { ...hello, v: 2 }, { ...hello, label: 1 }, { ...hello, devicePublicKey: '' }])(
    'rejects invalid hello messages', value => expect(parseHello(value)).toBeUndefined());
  it.each([null, [], hello, { ...welcome, v: 2 }, { ...welcome, deviceId: '' },
    { ...welcome, deviceToken: '' }, { ...welcome, computer: null }])(
    'rejects invalid welcome messages', value => expect(parseWelcome(value)).toBeUndefined());
});
