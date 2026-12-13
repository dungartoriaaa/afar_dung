import { webcrypto } from './webcrypto.js';
import type { CryptoBackend } from './types.js';

let selected: Promise<CryptoBackend> | undefined;

/**
 * WebCrypto where the runtime has it; the portable code otherwise. The
 * portable code loads only when needed, so a browser over HTTPS never
 * downloads it (a page on plain HTTP has no `crypto.subtle`).
 */
export function backend(): Promise<CryptoBackend> {
  if (!selected) {
    const subtle = globalThis.crypto?.subtle;
    selected = typeof subtle?.deriveBits === 'function' && typeof subtle.encrypt === 'function' &&
      typeof subtle.importKey === 'function'
      ? Promise.resolve(webcrypto)
      : import('./portable.js').then(m => m.portable);
  }
  return selected;
}
