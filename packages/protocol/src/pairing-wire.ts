import type { PairKey } from './backend/types.js';
import { concat, decryptJson, encryptJson, randomBytes, utf8 } from './crypto.js';
import { b64urlDecode, b64urlEncode } from './encoding.js';
import { requireValid } from './errors.js';

export interface Hello {
  v: 1;
  kind: 'hello';
  devicePublicKey: string;
  label: string;
}

export interface Welcome {
  v: 1;
  kind: 'welcome';
  deviceId: string;
  deviceToken: string;
  computer: string;
  /** The session the QR was shown in, which the phone opens once paired; absent from older computers. */
  session?: string;
}

export function parseHello(value: unknown): Hello | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { v, kind, devicePublicKey, label } = value as Record<string, unknown>;
  if (v !== 1 || kind !== 'hello' || typeof devicePublicKey !== 'string' || !devicePublicKey ||
    typeof label !== 'string') return undefined;
  const clean = label.replace(/\p{Cc}/gu, '').trim();
  return { v, kind, devicePublicKey, label: Array.from(clean).slice(0, 40).join('').trimEnd() || 'Phone' };
}

export function parseWelcome(value: unknown): Welcome | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { v, kind, deviceId, deviceToken, computer, session } = value as Record<string, unknown>;
  if (v !== 1 || kind !== 'welcome' || typeof deviceId !== 'string' || !deviceId ||
    typeof deviceToken !== 'string' || !deviceToken || typeof computer !== 'string') return undefined;
  // A session id goes into the phone's address, so only an id's own characters pass.
  const isSession = typeof session === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(session);
  return { v, kind, deviceId, deviceToken, computer, ...(isSession && { session }) };
}

/**
 * The welcome carries the new phone's relay token, so it is sealed with the
 * pair key, never the ticket key: anyone who saw the QR holds the ticket key,
 * but only the phone that said hello can derive the pair key. The ticket id is
 * bound in, so a welcome opens only for the pairing it was made for.
 */
function welcomeData(ticketId: string) {
  requireValid(typeof ticketId === 'string' && ticketId.length > 0);
  return utf8.encode('afar/v1/welcome:' + ticketId);
}

export async function sealWelcome(key: PairKey, ticketId: string, welcome: Welcome): Promise<string> {
  const iv = randomBytes(12);
  const ct = await encryptJson(key, iv, welcomeData(ticketId), welcome);
  return b64urlEncode(concat(iv, ct));
}

/** The welcome, or undefined when it is not one; throws when it was not sealed for this pairing. */
export async function openWelcome(key: PairKey, ticketId: string, sealed: string): Promise<Welcome | undefined> {
  const packed = b64urlDecode(sealed);
  requireValid(packed.length >= 12);
  return parseWelcome(await decryptJson(key, packed.subarray(0, 12), welcomeData(ticketId), packed.subarray(12)));
}
