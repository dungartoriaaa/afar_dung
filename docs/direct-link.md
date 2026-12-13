# The direct link

<sub>**English** · [Tiếng Việt](vi/direct-link.md) · [简体中文](zh-CN/direct-link.md) · [日本語](ja/direct-link.md) · [한국어](ko/direct-link.md) · [Español](es/direct-link.md) · [Português (Brasil)](pt-BR/direct-link.md) · [Deutsch](de/direct-link.md) · [Français](fr/direct-link.md)</sub>

When the network allows, the phone and the computer talk over a WebRTC data channel between them instead of through the relay. It is on by default, costs nothing, needs no account, no server and no open port, and falls back to the relay by itself. This page is for people using Afar and for agents working on it.

## What it is

- **Same messages, shorter path.** The channel carries the same end-to-end encrypted envelopes the relay would carry. The relay only introduces the two ends and keeps the mailbox for a closed phone.
- **No new server.** The phone offers a connection inside the encrypted pairing channel (new message types `rtc.offer`, `rtc.answer`, `rtc.ice`, `rtc.bye`), so the relay is unchanged and every relay works: the shared one, a person's own and the relay on this computer (`afar-core relay serve`). Each end finds its own addresses: its local ones (host candidates), and its public one from a free public STUN server, `stun.cloudflare.com:3478` with Google's `stun.l.google.com:19302` as the backup.
- **Both ends reach out.** Neither side opens a port or needs a VPN. ICE has each end send checks to the other, which opens a path through most home and office routers.
- **On the computer**, the session that holds the relay lease starts `afar-core direct`, a mode of the same helper binary, when the first offer arrives. The mod has no sockets of its own, so it hands offers to the helper and reads the phone's envelopes from its output. The helper stops by itself at once when the session reading its output has ended (its stdout closes), and when no session has spoken to it for two minutes, so a session whose engine is busy for a minute keeps its links.

## Switching and fallback

Everything starts on the relay. The link is used as soon as it opens and dropped the moment it stops working. Nothing is lost or repeated across a switch:

- Messages carry the writer's sequence numbers and the receiver keeps one high-water mark per block. A message that arrives after a later one is dropped, so order across the two paths matters.
- **Moving to the link.** While a link is being set up or is open, a writer keeps what it sent by the relay until the receiver acknowledges it over the link. When the link opens, it writes that unconfirmed tail on the link first, in order, then everything new. The relay's copies arrive later and are dropped as repeats. The tail holds at most 512 messages and 256 KiB; past that, the oldest wait for the acknowledgement, or 60 seconds, instead. With direct off, or no link coming, nothing is kept.
- **Falling back.** A writer also keeps what it sent on the link until acknowledged. If the link closes, goes quiet for 8 seconds, takes messages and acknowledges none for 10 seconds, or a write fails, exactly that goes again by the relay, first and in order. A link that failed is never taken again; a new one has a new id.
- **No writer waits for its next message.** While a link holds messages the receiver has not confirmed, the computer's writer looks again every 2 seconds, so a link that closes or stalls hands them to the relay at once. Before it judges a link stuck, it reads the phone's latest acknowledgements from the helper, so a session that pauses between messages keeps its link. On the phone, a relay connection that comes back leaves to the link what the link carries unconfirmed.
- **Network changes** (Wi-Fi to cellular, a new address) start an ICE restart on the same link, so the channel survives when a new path exists. Both ends count the restart as hearing from the other. The helper reports a link quiet after 4 seconds without the phone, which brings back the fast poll so the phone's new offer arrives in time, and closes it after 15 seconds; the phone gives up after 8. **A hidden page** (lock screen, app switch, iOS background) closes the link with a goodbye at once, and push notifications take over as before. A page the system ended with no time for a goodbye leaves one to the next: the phone keeps the id of the link it last offered, and says goodbye for it through the relay as it opens, so the computer does not answer into a link nobody hears. Shown again, the phone dials again, as soon as its relay connection is up when it heard the computer in the last 15 minutes, without waiting for the answer to its ping.
- **Setup.** The phone's offer goes at its first candidate the helper can reach (a STUN or TURN one: its host candidates are mDNS names the helper skips), at most 1.5 seconds after the dial, and the rest follow as `rtc.ice`. Candidates gathered for an ICE restart go in the restart's own offer, never ahead of it. The helper answers once its IPv4 STUN answer is in (or every family answered, or 1.2 seconds passed): an IPv6 answer alone does not end that wait, so a computer on both families still offers its public IPv4 address.
- **Retries** after a failed attempt wait 10 seconds, then 1, 5 and 30 minutes. A computer that says it cannot (direct off there, or no helper) is asked again after 10 minutes; one whose helper waits to be accepted there (AFAR_CORE_BIN names a program nobody said yes to in `/afar`) after a minute, so the link opens about a minute after Use it. The phone only dials a computer it heard from in the last minute.
- **The mailbox stays on the relay.** Messages for a closed phone, decisions waiting for a week and every offer and answer still go through the relay. Permission decisions always go by the relay, even with a link open, so they stay in the mailbox and in order with the session updates around them.
- **The computer polls the relay less.** While every open phone has a link that is not quiet, the mod keeps its quiet pace (every 15 seconds while a session is working) instead of polling every 3 seconds, and goes back to the fast pace as soon as a link goes quiet or closes. When a link opens, it reads the relay at once. With the helper's socket to the relay (the usual case), or a relay on this computer, the computer does not poll at all: a phone's offer arrives the moment it is sent.
- **Large messages** are cut into 16 KiB pieces (envelope text in parts of 15,000 characters, at most 64 parts) and joined in order at the other end. That size passes every browser's channel.

The rule lives in one place, `DirectPath` in `packages/protocol/src/direct.ts`, and both writers use it: the phone's link (`web/src/remote/direct.ts`) and each session's outbox on the computer (`plugin/src/bridge/outbox.ts`).

## Privacy

- **The relay sees only encrypted signalling.** Offers, answers and candidates are sealed with the pair key like every other message, so the relay sees only their size and timing. It cannot tell them from other messages.
- **No one in the middle.** The DTLS fingerprint that secures the channel travels only inside the authenticated end-to-end channel, so the relay cannot put itself between the two ends.
- **Encrypted twice.** The data channel is DTLS-encrypted, and every envelope inside it is still sealed with the pair key, exactly as on the relay.
- **What changes.** The phone and the computer learn each other's IP addresses, local and public, from the candidates; before, only the relay saw them. The STUN server sees each end's public address when it asks for it, and nothing else. With TURN on, the TURN server carries the encrypted traffic.
- Turning direct off on either end stops all of this.

## Windows firewall

The first time a phone dials, the helper opens one UDP port on the computer's network address. Windows may then show "Windows Defender Firewall has blocked some features of this app" for `afar-core`, with **Allow** and **Cancel**. Either answer works:

- **Allow**: the phone's first packets get in directly.
- **Cancel** (or closing the window): Windows keeps unsolicited inbound traffic blocked, but the helper's own outbound checks open the way back for the phone's answers, so the link still forms on most networks. Where it cannot, the relay carries everything as before.

Windows remembers the answer for that file, so the window does not come back. Afar never asks for administrator rights and never adds firewall rules itself. A Mac with the application firewall turned on may ask the same question; the same answers apply (not verified on a Mac).

## Turning it off

- **On the phone**: Settings, Connection, **Direct connection**. Off, the phone closes its link and never dials.
- **On the computer**: `/afar direct off`. Phones are told no (they ask again after 10 minutes), the helper stops within a few seconds and its links close with a goodbye, so phones fall back at once. `/afar direct on` turns it back on.

## Seeing which path is in use

- **On the phone**, the connection line reads "Live · Direct" or "Live · Via relay", in every language. While the computer's helper waits to be accepted it adds that the direct link waits for it, and where: Use it in `/afar` on the computer.
- **On the computer**, `/afar status` has a Direct line: "Direct: on. iPhone direct, Pixel via relay now.", that it is off, or that it is not possible here and why (for example, no helper on this computer yet), so everything goes through the relay.

## TURN (opt-in)

TURN relays the channel's encrypted packets through a server for networks where no direct path exists. It is off by default and adds no server of Afar's: with **Use a TURN server** on (Settings, Connection, under Direct connection), the phone asks the relay for short-lived TURN credentials, minted with the relay's own Cloudflare TURN key, when the relay has one configured. It waits at most 5 seconds for them and dials once. The relay hands out credentials only while the computer is connected to it by WebSocket (otherwise it answers `computer-offline`). The helper holds that WebSocket whenever it runs ([architecture.md](dev/architecture.md#connection-modes)), so a phone gets credentials then; a computer that only polls (no helper) gets none, and the phone goes on without TURN. The relay on this computer has no TURN service at all (it answers `turn-unavailable`), with the same result. Nothing breaks: the relay carries the traffic as before.

## Measured

Live test on one Windows computer: headless Chromium running the real phone code (`web/src/remote/direct.ts`) against a release build of `afar-core direct`. Every socket was on 127.0.0.1, signalling went through an in-process stand-in for the relay, and nothing was deployed. Each message was checked to arrive exactly once and in order, both ways.

| | Steady (a message every 200 ms each way, 30 s) | Stress (a message about every 30 ms each way, 11 messages of 150 KB each way, the link closed and the helper killed mid-stream) |
| --- | --- | --- |
| Messages each way | 154, all exactly once in order | 1,649, all exactly once in order |
| Sent direct | 147 of 154 (the 7 before the link opened) | 580 and 579, every message sent while the link was up |
| Link open after start | 1.9 s | 2.0 s |
| Round trip on the link (loopback) | median 2.0 ms, 95th percentile 3.6 ms | median 1.6 ms, 95th percentile 2.4 ms |
| Messages through the relay | 18 instead of 370 (95% fewer) | 2,478 instead of 3,800 (35% fewer; the link was down for about 32 of the 50 seconds on purpose) |
| Computer closes the link | | fallback in 31 ms, direct again after 10.7 s (the first retry wait) |
| Helper killed | | fallback after 10.1 s (the phone noticed; its ICE restart first gets a whole 8 seconds), direct again after 21 s |

Bursty, the review's probe (only the computer writes, one message every 12 seconds for 50 seconds, every second one with a permission decision): all 5 messages arrived exactly once in order, 4 on the link, and both decisions by the relay. The link stayed open through every pause and was never reported quiet. With Chromium's mDNS names on (both offered candidates were `.local`), the steady run gave the same results, the link open after 1.9 s.

What it means for the relay's free day: the relay no longer stores a message sent live to an open phone, so an hour watched live costs about 7,000 to 10,000 units, nearly all of them requests: the computer's send each second while a session streams, and its check every 3 seconds while a phone is open. With the link up, a linked phone's messages go from the mod to the helper on this computer instead of the relay, and the check slows to every 15 seconds (1,200 to 240 requests an hour, 2,400 to 480 units). What remains is that polling, an offer and an answer each time a link opens, and whatever goes by the relay while no link exists: roughly 500 units for a watched hour. That is an estimate from the code and the measured share above, not a measurement on a real relay.

## For agents and developers

**Code**

| Part | Where |
| --- | --- |
| Shared rule, frames, acknowledgements, constants | `packages/protocol/src/direct.ts`; the `rtc.*` readers in `packages/protocol/src/messages.ts` |
| Phone link and settings | `web/src/remote/direct.ts`, `web/src/remote/direct-prefs.ts`; wired in `web/src/remote/live.ts`; settings in `web/src/screens/Settings.tsx` |
| Helper | `core/src/direct/` (`mod.rs` sockets, STUN and output, `api.rs` loopback API, `peer.rs` one phone's link on str0m, `frames.rs`, `stun.rs`) |
| Mod | `plugin/src/bridge/direct.ts` (starting the helper, answering offers, its API), `plugin/src/bridge/outbox.ts` (each writer's path), `plugin/src/mirror/transport.ts` (signalling and frames), `plugin/src/route.ts` (`/afar status`, `/afar direct`) |

**Wire format.** Signalling messages are ordinary sealed messages: `rtc.offer {linkId, sdp}`, `rtc.answer {linkId, sdp}`, `rtc.ice {linkId, candidates}` (1 to 32 candidate lines), `rtc.bye {linkId?, reason, detail?}` with reason `off`, `unavailable`, `failed` or `closed`, and `detail: unaccepted` beside `unavailable` while the helper waits to be accepted (a phone that does not know it still waits 10 minutes). They use sequence blocks of their own and always go by the relay. The channel is labelled `afar`, ordered and reliable. Each channel message is one of:

- a sealed envelope's JSON;
- `{"t":"ack","marks":[[block,seq],...]}`, the receiver's newest 32 blocks;
- `{"t":"hb"}`, written at least every 2 seconds;
- `{"t":"bye"}`;
- a part `{"t":"p","id","i","n","d"}`.

**Helper.** `afar-core direct --room <id> --parent-pid <pid> [--bind <ip>]... [--stun none|host:port]`. It binds one UDP port on the address of the default route (IPv4 and IPv6), or only the `--bind` addresses. Its first line is `{"type":"ready","port","token","helperVersion","direct":1}`; after that it writes `{"type":"link","peer","linkId","state":"open"|"quiet"|"closed","reason"}` and `{"type":"frame","peer","envelope"}`, and an empty line every 5 seconds, which readers skip: when that write fails, the session reading it has ended and the helper ends at once. A link is quiet after 4 seconds without the phone (whose heartbeats come at most 3 seconds apart), open again when the phone is heard, and closed after 15 seconds. The loopback API (bearer token, 127.0.0.1 only):

- `POST /v1/rtc/offer`, `/v1/rtc/ice`, `/v1/rtc/close`. An offer it refuses leaves the open link alone. `ice` skips candidate lines it cannot use, such as a phone's `.local` names, and answers 400 only when none is usable;
- `POST /v1/rtc/send`, which answers the phone's latest marks, or 409 when that link is not open;
- `POST /v1/rtc/ack`;
- `GET /v1/rtc/peers`;
- `POST /v1/heartbeat` (every 5 seconds; two minutes without one ends the helper, and one that fails is not a reason to stop it) and `/v1/shutdown`.

**Why str0m.** The helper uses [str0m](https://github.com/algesten/str0m) 0.26 (sans-IO, data channels over SCTP, ICE with restarts), with each platform's own crypto on Windows (CNG) and macOS, and str0m's pure-Rust backend on Linux, whose musl builds cross-compile with cargo-zigbuild and so need no C toolchain. Its sans-IO design fits the helper's single-threaded runtime, keeps `#![forbid(unsafe_code)]` in our crate, and lets the link be tested in memory against a second str0m peer. webrtc-rs brings its own async stack and media machinery we would not use. str0m adds about 2.1 MB to the Windows helper (4.6 MB in all, with str0m and its SCTP and DTLS crates built for size). The pure-Rust crypto adds about 1.5 MB more: built that way on Windows the helper is 6.1 MB, so expect the Linux helper around the 6 MB budget (not measured on Linux).

**Tests**

- `cargo test -p afar-core`: frames, STUN, the link against an in-memory phone (open, heartbeats and silence, goodbye, timeout, ICE restart), and the process over loopback (`core/tests/direct.rs`).
- `packages/protocol/test/direct.test.ts`: frames and the switching rule.
- `web/src/remote/direct.test.ts`: the phone link with a fake RTCPeerConnection.
- `plugin/tests/direct-link.test.ts`: offers, the off switch, frames, the outbox's fallback, replay, recheck and pause, decisions by the relay, a link frame during a relay hand-over, and the quiet link.

The live test above ran outside the repository: a Node script started the helper with `--bind 127.0.0.1 --stun none`, bundled the phone code into a page served by request interception, and drove headless Chromium with `--allow-loopback-in-peer-connection`.
