import { requireValid } from './errors.js';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function b64urlEncode(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const bits = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    text += alphabet[bits >>> 18] + alphabet[(bits >>> 12) & 63];
    if (i + 1 < bytes.length) text += alphabet[(bits >>> 6) & 63];
    if (i + 2 < bytes.length) text += alphabet[bits & 63];
  }
  return text;
}

export function b64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  requireValid(typeof text === 'string' && text.length % 4 !== 1);
  const bytes = new Uint8Array(Math.floor(text.length * 6 / 8));
  let buffer = 0;
  let bits = 0;
  let offset = 0;
  for (const char of text) {
    const digit = alphabet.indexOf(char);
    requireValid(digit >= 0);
    buffer = (buffer << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[offset++] = buffer >>> bits;
      buffer &= (1 << bits) - 1;
    }
  }
  requireValid(buffer === 0); // Unused trailing bits must be zero.
  return bytes;
}
