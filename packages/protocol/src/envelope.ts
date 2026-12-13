import type { PairKey } from './backend/types.js';
import { decryptJson, encryptJson, randomBytes, utf8 } from './crypto.js';
import { b64urlDecode, b64urlEncode } from './encoding.js';
import { AfarError, requireValid } from './errors.js';

export interface Envelope {
  v: 1;
  room: string;
  from: string;
  to: string;
  seq: number;
  iv: string;
  ct: string;
}

type Routing = Omit<Envelope, 'iv' | 'ct'>;

function header({ v, room, from, to, seq }: Routing): Routing {
  if (v !== 1) throw new AfarError('version');
  for (const id of [room, from, to]) requireValid(typeof id === 'string' && id.length > 0);
  requireValid(Number.isSafeInteger(seq) && seq >= 0);
  return { v, room, from, to, seq };
}

export async function seal(input: {
  key: PairKey; room: string; from: string; to: string; seq: number; payload: unknown;
}): Promise<Envelope> {
  const { key, room, from, to, seq, payload } = input;
  const routing = header({ v: 1, room, from, to, seq });
  const iv = randomBytes(12);
  const ct = await encryptJson(key, iv, utf8.encode(JSON.stringify(routing)), payload);
  return { ...routing, iv: b64urlEncode(iv), ct: b64urlEncode(ct) };
}

export async function open(input: {
  key: PairKey; envelope: Envelope; expectedFrom: string; self: string; lastSeq?: number;
}): Promise<unknown> {
  const { key, envelope, expectedFrom, self, lastSeq } = input;
  requireValid(envelope && typeof envelope === 'object');
  const routing = header(envelope);
  if (routing.from !== expectedFrom || routing.to !== self) throw new AfarError('auth-failed');
  requireValid(lastSeq === undefined || (Number.isSafeInteger(lastSeq) && lastSeq >= -1));
  const payload = await decryptJson(key, b64urlDecode(envelope.iv),
    utf8.encode(JSON.stringify(routing)), b64urlDecode(envelope.ct));
  if (lastSeq !== undefined && routing.seq <= lastSeq) throw new AfarError('replayed');
  return payload;
}
