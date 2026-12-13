// Everything the mod uses from npm and the workspace, bundled by
// scripts/build.mjs into deps.js: Claude Code loads plugin files only.
export {
  b64urlDecode,
  b64urlEncode,
  createTicket,
  derivePairing,
  DirectPath,
  exportPrivateKeyJwk,
  exportPublicKey,
  generateKeyPair,
  importPrivateKeyJwk,
  isPrivateHttp,
  isRelayAddress,
  open,
  openWelcome,
  openWithTicket,
  parseHello,
  parseMessage,
  recentMarks,
  ReplayGuard,
  seal,
  sealWelcome,
  sealWithTicket,
  SequenceSource,
  ticketToUrl,
  type Envelope,
  type Hello,
  type Marks,
  type Message,
  type PairKey,
  type PrivateKeyJwk,
  type PrivateKeyRef,
  type PublicKeyRef,
  type ReplayState,
  type Ticket,
  type Welcome,
} from '@afar/protocol'
export { encode, renderSVG, renderUnicodeCompact } from 'uqr'

// Use the same pinned noble installation as the portable protocol backend.
export { p256 } from '../../../packages/protocol/node_modules/@noble/curves/nist.js'
export { gcm } from '../../../packages/protocol/node_modules/@noble/ciphers/aes.js'
import { hkdf } from '../../../packages/protocol/node_modules/@noble/hashes/hkdf.js'
import { sha256 } from '../../../packages/protocol/node_modules/@noble/hashes/sha2.js'
export const hkdf256 = (secret: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number) =>
  hkdf(sha256, secret, salt, info, length)
