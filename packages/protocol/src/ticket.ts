import { backend } from './backend/index.js';
import { concat, decryptJson, encryptJson, randomBytes, utf8 } from './crypto.js';
import { b64urlDecode, b64urlEncode } from './encoding.js';
import { AfarError, requireValid } from './errors.js';
import { fingerprint } from './keys.js';
import { isAllowedOrigin } from './private-http.js';

export interface Ticket {
  v: 1;
  relay: string;
  room: string;
  ticketId: string;
  secret: string;
  fp: string;
  expiresAt: number;
}

type Credentials = Pick<Ticket, 'secret' | 'ticketId'>;

function webUrl(text: string): URL {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new AfarError('malformed');
  }
  // Read as written: a URL parser turns odd IPv4 spellings into other addresses (private-http.ts).
  requireValid(url.protocol === 'https:' || (url.protocol === 'http:' && isAllowedOrigin(text)));
  requireValid(!url.username && !url.password && !url.search);
  return url;
}

function ticketBytes({ ticketId, secret }: Credentials) {
  const id = b64urlDecode(ticketId);
  const keyBytes = b64urlDecode(secret);
  requireValid(id.length === 16 && keyBytes.length === 32);
  return { id, keyBytes };
}

function validateTicket(t: Ticket): void {
  requireValid(t.v === 1 && !webUrl(t.relay).hash);
  requireValid(typeof t.room === 'string' && t.room.length > 0);
  requireValid(typeof t.fp === 'string' && /^[0-9A-F]{4}( [0-9A-F]{4}){2}$/.test(t.fp));
  requireValid(Number.isSafeInteger(t.expiresAt) && t.expiresAt >= 0);
  ticketBytes(t);
}

export async function createTicket(input: {
  relay: string; room: string; machinePublicKey: string; ttlMs?: number;
}): Promise<Ticket> {
  const ttl = input.ttlMs ?? 180_000;
  requireValid(Number.isSafeInteger(ttl) && ttl > 0);
  const t: Ticket = {
    v: 1, relay: input.relay, room: input.room,
    ticketId: b64urlEncode(randomBytes(16)), secret: b64urlEncode(randomBytes(32)),
    fp: await fingerprint(input.machinePublicKey), expiresAt: Date.now() + ttl,
  };
  validateTicket(t);
  return t;
}

export function ticketToUrl(appOrigin: string, t: Ticket): string {
  const url = webUrl(appOrigin);
  requireValid(!url.hash);
  validateTicket(t);
  url.hash = new URLSearchParams({
    v: '1', relay: t.relay, room: t.room, ticketId: t.ticketId,
    secret: t.secret, fp: t.fp, expiresAt: String(t.expiresAt),
  }).toString();
  return url.href;
}

export function ticketFromUrl(url: string, now = Date.now()): Ticket {
  const fragment = webUrl(url).hash.slice(1);
  // URLSearchParams silently repairs invalid escapes and UTF-8.
  try {
    decodeURIComponent(fragment);
  } catch {
    throw new AfarError('malformed');
  }
  const params = new URLSearchParams(fragment);
  function field(name: keyof Ticket): string {
    const values = params.getAll(name);
    requireValid(values.length === 1 && values[0].length > 0);
    return values[0];
  }
  const expiresAt = field('expiresAt');
  requireValid(field('v') === '1' && /^(0|[1-9][0-9]*)$/.test(expiresAt));
  const t: Ticket = {
    v: 1, relay: field('relay'), room: field('room'), ticketId: field('ticketId'),
    secret: field('secret'), fp: field('fp'), expiresAt: Number(expiresAt),
  };
  validateTicket(t);
  requireValid(Number.isFinite(now));
  if (t.expiresAt <= now) throw new AfarError('expired');
  return t;
}

async function ticketKey(t: Credentials) {
  const { id, keyBytes } = ticketBytes(t);
  return (await backend()).deriveAes(keyBytes, id, utf8.encode('afar/v1/ticket'));
}

export async function sealWithTicket(t: Credentials, payload: unknown): Promise<string> {
  const key = await ticketKey(t);
  const iv = randomBytes(12);
  const ct = await encryptJson(key, iv, new Uint8Array(), payload);
  return b64urlEncode(concat(iv, ct));
}

export async function openWithTicket(t: Credentials, sealed: string): Promise<unknown> {
  const packed = b64urlDecode(sealed);
  requireValid(packed.length >= 12);
  return decryptJson(await ticketKey(t), packed.subarray(0, 12), new Uint8Array(), packed.subarray(12));
}
