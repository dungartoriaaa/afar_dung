# @afar/protocol

Version 1 messages and cryptography for the Afar computer and paired device. The first crypto operation selects WebCrypto when `subtle.deriveBits`, `subtle.encrypt` and `subtle.importKey` are available. The mod uses the portable noble implementation with `crypto.getRandomValues` for randomness. Both produce identical wire bytes.

Run `pnpm install` at the workspace root. In this package, `pnpm test` runs the suite with full WebCrypto and again with a digest-only SubtleCrypto. The portable run also reports median seal-plus-open latency for a 1 KiB JSON plaintext. `pnpm typecheck` checks source and tests. `pnpm build` emits ESM and TypeScript declarations in `dist/`.

## API

| Export | Contract |
| --- | --- |
| `b64urlEncode(bytes)` | Encodes bytes with the URL-safe alphabet and no padding. |
| `b64urlDecode(text)` | Decodes bytes. Rejects whitespace, padding, invalid characters and nonzero unused bits. |
| `KeyPair`, `PublicKeyRef`, `PrivateKeyRef`, `PairKey` | A key pair contains opaque public and private P-256 handles. Pairing returns an opaque AES key. WebCrypto handles wrap native keys and support structured cloning for IndexedDB. Portable handles are frozen and throw on JSON serialization. |
| `PrivateKeyJwk` | The EC JWK fields used to persist an explicitly exportable computer key. |
| `generateKeyPair(opts?)` | Returns a `KeyPair`. The private key defaults to non-extractable. Use `{ extractable: true }` for the computer's stored key. |
| `exportPublicKey(key)` | Returns the uncompressed SEC1 public point as base64url. |
| `importPublicKey(b64url)` | Validates and imports an uncompressed P-256 public point. |
| `exportPrivateKeyJwk(key)` | Exports an extractable computer private key for local storage. |
| `importPrivateKeyJwk(jwk, extractable?)` | Restores a private ECDH P-256 key. Extractability defaults to false. |
| `fingerprint(publicKeyB64url)` | Returns the first six bytes of SHA-256 over the raw point as uppercase hex, e.g. `7F3A 91C2 0B4E`. |
| `createTicket({ relay, room, machinePublicKey, ttlMs? })` | Generates a random 16-byte ID and 32-byte secret, adds the computer fingerprint and sets the expiry in epoch milliseconds. Default lifetime is three minutes. |
| `ticketToUrl(appOrigin, ticket)` | Puts the ticket in URL-encoded fragment parameters. The app and relay support HTTPS or loopback HTTP, including base paths. Supply URLs without credentials, query or fragment. |
| `ticketFromUrl(url, now?)` | Reads the required fragment fields. Returns a validated ticket or throws `malformed` or `expired`. The ticket expires at the exact deadline. |
| `sealWithTicket({ secret, ticketId }, payload)` | Encrypts a JSON pairing message and returns a base64url string for the mailbox. |
| `openWithTicket({ secret, ticketId }, sealed)` | Authenticates and decodes the mailbox message. |
| `derivePairing({ ownPrivateKey, ownPublicKey, peerPublicKey, role, ticketId, ticketSecret })` | Both roles derive the same non-extractable AES-256-GCM key and six-character decimal confirmation code. Pass the public key matching the local private key and the peer's public key, both in base64url. |
| `seal({ key, room, from, to, seq, payload })` | Encrypts a JSON payload with a fresh IV and authenticates the visible routing fields. Use a nonnegative safe integer for the sequence. |
| `open({ key, envelope, expectedFrom, self, lastSeq? })` | Pass the trusted peer and local IDs. A sender or recipient mismatch raises `auth-failed`. Verifies the tag, rejects sequences at or below the supplied high-water mark, and returns decoded JSON. |
| `Hello`, `parseHello(value)` | Reads `{ v: 1, kind: 'hello', devicePublicKey, label }`, strips control characters, trims and limits the label to 40 Unicode code points, and uses `Phone` for an empty label. Returns `undefined` on invalid input. |
| `Welcome`, `parseWelcome(value)` | Reads `{ v: 1, kind: 'welcome', deviceId, deviceToken, computer }`. The ID and token must be nonempty strings. Returns `undefined` on invalid input. |
| `sealWelcome(pairKey, ticketId, welcome)`, `openWelcome(pairKey, ticketId, sealed)` | Seal and open the welcome with the pair key, bound to the ticket ID. The welcome carries the new phone's relay token, and anyone who saw the QR holds the ticket key, so it is never sealed with `sealWithTicket`. `openWelcome` throws `auth-failed` for another key or ticket and returns `undefined` for a payload that is not a welcome. |
| `parseMessage(value)` | Validates decrypted JSON. Returns `{ ok: true, message }` with recognized fields or `{ ok: false, error }`. |
| `SequenceSource(lease, now?)` | `next()` returns the writer's next sequence number inside its leased block. It calls `lease()` for a new block number at first use, after `LEASE_MS` (60 s) and when the block's `BLOCK_SIZE` (2^20) numbers run out. Concurrent callers share one lease. |
| `ReplayGuard(state?, window?)` | `accept(seq)` returns true once for each fresh number and false for a replay. It keeps a high-water mark for each of the newest `REPLAY_WINDOW` (256) blocks and refuses older blocks. `state()` returns JSON to persist. |

`AfarError.code` distinguishes authentication failure (`auth-failed`), replay (`replayed`), expiry (`expired`), invalid input (`malformed`), unsupported version (`version`) and unrecognized message type (`unknown-type`).

The pairing caller checks the computer key against the QR fingerprint, displays the code on both devices, and waits for Allow before releasing a relay token. The computer and relay enforce expiry and single use. Recipients check the expected room and pass their local ID and trusted peer ID to `open`.

One pair key serves both directions. Several writers can share one sender ID (every Claude Code session on a computer sends as `computer`; a phone can have two tabs), so each writer leases a block of sequence numbers with `SequenceSource` and counts up inside it. The `lease` function must return a block number above every block used under that sender ID and pair key: a conditional counter in the computer's store, or a counter in the phone's storage behind a lock. Receivers call `open` without `lastSeq`, check the number with a `ReplayGuard` for that sender and pair key, and persist its state after handling and before acknowledging. A writer renews its lease every 60 s, so its block stays inside the receiver's window unless more than 256 leases happen within a minute. Re-key before reaching 2^32 AES-GCM encryptions under one key, counting all senders and both directions together, or earlier if the key reaches its age limit. Callers own the counters and key rotation.

## Wire format

Binary fields use canonical unpadded base64url. The derivations operate on decoded bytes. Labels and JSON use UTF-8. Plaintexts use compact `JSON.stringify(payload)`.

- The ticket key uses HKDF-SHA-256 with the secret as input, the ticket ID as salt and `afar/v1/ticket` as info. Derive 32 bytes for AES-GCM. The mailbox string encodes `IV || ciphertext || tag` with empty associated data.
- For the pair key and confirmation code, the HKDF input is the 32-byte P-256 ECDH result and the salt is the 32-byte ticket secret. The transcript concatenates the raw computer point (65 bytes), raw device point (65 bytes) and ticket ID (16 bytes), in that order.
- Pair-key info is `UTF8("afar/v1/pair") || transcript`. Confirmation info is `UTF8("afar/v1/confirm") || transcript`. Read the first four confirmation bytes as an unsigned big-endian integer, reduce modulo 1,000,000 and pad to six digits.
- AES-256-GCM uses a random 12-byte IV and a 16-byte tag. Envelope associated data is the UTF-8 encoding of `JSON.stringify({ v, room, from, to, seq })` in exactly that key order. The `ct` field encodes ciphertext followed by tag.

[v1.json](vectors/v1.json) contains public test-only private JWKs, ticket credentials, inputs, IVs and expected outputs for the handshake, mailbox and envelope. Tests substitute randomness only when checking fixed vectors.

## Messages

Every variant carries `v: 1` and its literal `type`. A question mark marks an optional field. IDs are nonempty strings. Counts, positions and timestamps are nonnegative safe integers.

| Type | Fields besides version and type |
| --- | --- |
| `session.list` | `sessions`, an array of session summaries |
| `session.update` | `session`, one summary with `sessionId, title, status, folder?, surface?, lastReply?, changes?, limitStop?, chrome?` (the end of Claude's last answer; `files, added, removed` its last turn changed; `kind, resetsAt` of the full plan window its last turn stopped on; `profile, isConnected` of the Chrome profile its browser tools use and whether that profile's helper answers now) |
| `turn.start` | `sessionId, turnId, text, from` (`phone` or `computer`): the prompt that opened the turn |
| `turn.delta` | `sessionId, rowId, text, kind?` (`text` by default, or `thinking`) |
| `step.update` | `sessionId, stepId, status, text, tool?, detail?` (a short result line), `change?` (`file, added, removed` of a finished edit, for the turn's Changes card), `edits?` (on an Agent row: each edit its subagents made, `stepId, file, added, removed`; `step.get` with that `stepId` opens it) |
| `tasks.update` | `sessionId, tasks`, each with `taskId, text, status` |
| `media.chunk` | `sessionId, mediaId, index, total, data` (zero-based index and base64url bytes) |
| `decision.request` | `sessionId, decisionId, kind, text, choices, tool?, detail?, diff?, questions?`, each choice with its host-provided `choiceId, label, asksForText?, isLasting?` (`asksForText`: an optional sentence may go with it; `isLasting`: it writes a rule into Claude Code's settings that outlives the session); `text` is the command, file, summary or plan (markdown) and `detail` the folder or other context. `diff` (`file, added, removed, lines, isNew?, truncated?, unknownBefore?`, `unknownBefore` `too-large` or `unreadable` for a file written over one the computer could not compare, each line `kind` add, del, ctx or gap with `text, line?`) comes with an edit; `questions` (`header, question, multiSelect, options` with `label, description?`) with a question; `askedAt?` is when Claude asked, in epoch ms; `isComputerOnly?` marks a question the phone shows to be answered on the computer only, with no choices, whose phone answers the computer ignores |
| `decision.resolved` | `sessionId, decisionId, answeredBy` |
| `usage.update` | `sessionId, inputTokens, outputTokens, resetsAt?` |
| `prompt.send` | `sessionId, promptId, text, mediaIds?` |
| `prompt.queued` | `sessionId, promptId, position` (zero-based) |
| `prompt.failed` | `sessionId, promptId, reason` (`session-gone` when no running session has that id, `refused` when Claude Code did not take it) |
| `history.start` | `sessionId`: the rows that follow replace the thread (an answer to `history.get`) |
| `decision.answer` | `sessionId, decisionId, choiceIds, text?, answers?`. The host matches the answer to its pending decision and allowed choices. `answers` holds one `labels, text?` per question, in order. |
| `turn.stop` | `sessionId, turnId?`: `turnId` is the id of the newest `turn.start` row the phone showed; the computer then stops only the turn that row belongs to, so a stop arriving after that turn ended leaves the next one alone. Without it, whatever turn runs stops |
| `commands.get`, `config.get` | `sessionId` |
| `history.get` | `sessionId, afterRowId?` |
| `step.get` | `sessionId, stepId`: the phone opened a tool row |
| `step.detail` | `sessionId, stepId, text?, diff?, truncated?`: that row's output or edit, sent only when asked (answers `step.get`) |
| `command.run` | `sessionId, name, args?, promptId?`: with `promptId` the phone shows the command at once and a refusal comes back as `prompt.failed` |
| `config.set` | `sessionId, key, value` (string, finite number or boolean) |
| `commands.list` | `sessionId, commands`, each `name, description, source`: the slash commands this phone may run there (answers `commands.get`) |
| `config.state` | `sessionId, rows`, each `key, label, kind, value, options?`: the settings this phone may change there (answers `config.get` and follows each `config.set`); `usage?`: `contextTokens?, contextWindow?, contextPercent?` and `limits` (`kind, percentUsed, resetsAt?` in epoch ms), whole numbers |
| `device.revoked` | `deviceId` |
| `push.key` | `publicKey`: the computer's VAPID public key (uncompressed P-256 point, base64url) |
| `plan.usage` | `limits`, each `kind, percentUsed, resetsAt?` (epoch ms): the account's plan windows, sent with each answer to a ping |
| `relay.load` | `level` (`ok`, `busy` from 80%, `full`), `shared`: how full the relay's day is for this computer, sent when it changes and with each answer to a ping while not `ok`; `shared` marks Afar's shared relay, where the phone offers a relay of the person's own |
| `relay.move` | `relay` (https), `deviceToken`: the computer moved to another relay and registered this phone there under the same room and device id; the phone switches once that relay answers `/v1/info` and accepts the token. Sent over the old relay with `k: "d"`, so it waits a week |
| `relay.restart` | No additional fields: the computer is about to start the relay on it again with a newer program; the phone says it is back in a few seconds while it reconnects. Sent live to open phones only |
| `push.subscribe` | `endpoint` (https), `p256dh`, `auth` (base64url, from the browser's subscription), `kinds` (`decision`, `done`, `error`, `usage`) |
| `push.unsubscribe` | No additional fields |
| `push.note` | `sessionId, kind, title, text`: the plaintext of a Web Push payload, which travels as a sealed envelope and never through the relay |
| `ping` | No additional fields |
