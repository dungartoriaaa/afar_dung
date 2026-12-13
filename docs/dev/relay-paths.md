# Relay paths: one computer, several ways in

What relay paths provide:

1. One computer reachable through several relays at once: the shared relay, a company relay at `host:port`, the relay on the computer itself published by Tailscale Funnel (one or several `*.ts.net` names). Each path works on its own, and a phone keeps working when one path fails.
2. Many computers on the same path, for example one company relay.

Before this, a computer had one relay in use plus per-phone routes that only carried phones through a move ([architecture.md, Routes](architecture.md#self-hosting)). Paths keep that machinery and add standing relays the phones know of and switch between.

## The picture

One computer, three paths, four phones:

```
                       +-------------------------------+
                       |  computer (Claude Code + mod) |
                       |  hub reads every relay below  |
                       +---+-----------+-----------+---+
                           |           |           |
             relay in use  |   path    |    path   |  (loopback for its own relay)
                           v           v           v
        +------------------+  +----------------+  +-------------------------+
        | A shared relay   |  | B company      |  | C relay on the computer |
        | https://...      |  | host:port      |  | https://pc.<tailnet>.   |
        +---+---------+----+  +---+------+-----+  |   ts.net (and more      |
            |         |  .........:      |        |   ts.net names, aliases)|
            |         |  : standby       |        +-----------+-------------+
          phone 1   phone 4 ----> switches to B when A       |
          (A only)  (A, B)        stops answering          phone 3 (C)
                                        |
                                      phone 2 (B)
```

Many computers on one path: each computer has its own room on the relay, its own tokens and its own phones. The relay sees only room ids and ciphertext.

```
   computer 1 ----\                       /---- phone of computer 1
   computer 2 -----+--> B company relay --+---- phone of computer 2
   computer 3 ----/    (one room each)    \---- phone paired with 2 and 3
```

## Model

A **path** is an address of a relay this computer is reachable on. The relay in use (`relayUrl`, where pairing happens) is the first path; the others are kept in order in `$.store` under `relay.paths`:

```ts
type PathEntry = { url: string; same?: string }
```

- `url`: what phones dial, https, or plain http on a private network ([private-network.md](../private-network.md)).
- `same`: another path's `url` (or the relay in use) that reaches the **same relay**, so the same rooms and the same mailbox. A second `*.ts.net` name of the relay on this computer is the usual case. A path with `same` is an **alias**; one without is a **relay** of its own. When `same` is not given, a path whose wire address (`wireBase` in `bridge/http.ts`, the loopback port for the relay on this computer) matches an existing path's is taken as its alias.

Per relay (never per alias), the computer keeps:

| Store key | What |
| --- | --- |
| `relay.room.<relay>` | The room there, under the same id on every relay, with this computer's token |
| `relay.key.<relay>` | That relay's access key, sent to that relay only, only when a room is made there ([deploy.md](../deploy.md#keep-a-team-relay-to-yourselves-the-access-key)) |
| `relay.phones` | Each phone's route: the relay it was last heard on |
| `relay.phones.told` | The relays each phone was told of, by a move or a path: the only ones its route may move to |
| `relay.inbox.<relay>/<room>` | The hub's read position there |

The phone keeps `paths: { relay, deviceToken }[]` in its pairing (`web/src/remote/device-store.ts`), in the order it learned them: the relay it paired on first. Aliases carry the same token, since they reach the same device entry on the same relay.

## Messages (end-to-end encrypted, computer to phone only)

| Message | Fields | Phone does |
| --- | --- | --- |
| `relay.path` | `relay`, `deviceToken` | Keeps a new path, with its token there. Nothing switches. |
| `relay.path` | `relay`, `sameAs` | Keeps an alias of the path `sameAs`, with that path's token. Ignored when it does not know `sameAs`. |
| `relay.path.drop` | `relay` | Forgets the path; on it now, it switches to the first path left. The last path is never dropped. |

They are marked `k: "d"`, like `relay.move`, so a closed phone finds them for a week. No phone message adds, changes or drops a path, and `/afar relay ...` is a plugin command the phone's allowlist never runs ([architecture.md](architecture.md#threat-model)).

## Computer API (`plugin/src/own-relay/paths.ts`)

```ts
relayPaths($): Promise<PathEntry[]>
addPath($, identity, primary, url, { same? }): Promise<{ told; left } | { problem }>
removePath($, identity, primary, url): Promise<string>
offerPaths($, identity, primary, deviceIds): Promise<void>   // at each pairing
pathsFor($, primary): Promise<(deviceId) => string[]>         // write failover order, relays only
pathRelays(entries, primary): string[]                         // what the hub reads, relays only
pathsView($, relayUrl, phones) / pathsText(views)              // /afar status
```

- `addPath` for a relay: makes the room there under the same id (`roomThere`, with that relay's key), registers every paired phone with a new token, lists the path before telling anyone (so a phone that switches at once is heard), then tells each phone over its route. For an alias: no room, no registration, phones get `sameAs`.
- `offerPaths`: a phone paired later is registered on every relay path and told every path, its aliases included, over the relay it paired on.
- `removePath`: stops listening there and tells the phones. Rooms and tokens stay, as after a move; a revoke still deletes the phone on every relay with a room (`relay.room.*`). A path other paths name as `same` is removed after them.
- Commands, typed on the computer only: `/afar relay add <url> [--key]` (`--key`: the relay asks for an access key; the dialog takes it, so it never sits in the transcript), `/afar relay remove <url>`. `/afar status` lists each path, its health (`connected` on the helper's socket, `answers`, `not answering`) and the phones using it now.

For several Tailscale accounts: the relay on this computer makes rooms only through its loopback port with its local secret, so its room is made first (`roomHere` in `own-relay/home.ts`, under the room id of the relay in use) and saved as `relay.room.<first ts.net url>`; `addPath(..., <first ts.net url>)` then finds it and registers and tells the phones. Each further identity's `https://<name>.ts.net` is `addPath(..., url, { same: <first ts.net url> })`: all of them lead to one local relay, one room and one mailbox. A ts.net name equal to `relay.here`'s address is read on the loopback port for free.

Server mode: on a server the person types `/afar relay add <url>` in the tmux session (`afar-server.sh`). The headless host has no prompt; a server script that adds a path would ask the host the way `afar-server pair-link` asks it for a link (`serveLinks`), which is not built yet.

## How traffic flows

- **Writes.** Each envelope goes to exactly one relay, its phone's route (aliases resolve to their relay), so nothing is delivered twice. When that relay refuses or does not answer, the same sealed envelopes go to the phone's next path that is up, in order (`divert` in `bridge/outbox.ts`): the room id is the same everywhere. A phone that knows no path keeps the rule from before: what its relay missed is offered again (decisions) or read again by the phone (rows). A relay that failed is passed over for `DOWN_MS` (15 s), so its phones' mail does not wait on it each time. With every relay up, a send reads nothing more than before.
- **Reads.** The hub reads the relay in use and every relay a route points to, as before, plus every path relay while a phone is paired (`readOthers` in `mirror/transport.ts`). Aliases are read once, through their relay. A standby relay costs one hibernated helper socket (its heartbeat every 30 s of silence), or without the helper a poll a minute; the relay on this computer is read on its loopback port for free.
- **Exactly once.** The replay guard is per phone across every relay, as for routes; the phone's guard drops repeats too.
- **Route.** A phone heard on a path relay it was told of moves its route there (`heardOn` in `own-relay/move.ts`), off the relay in use too. Old mail a relay releases late can move a route only to a relay the phone was told of; the phone's ping every 30 s on its relay moves it back within that time.

## The phone (`web/src/remote/relay-paths.ts`)

- Talks on one path at a time. When its socket stays down for `SWITCH_AFTER_MS` (2 s) it tries the paths after the one in use, in order and round again, skipping any this page cannot reach (plain http from another origin); the first that answers `/v1/info` and takes its token carries the link. It announces itself there with a ping, so the computer routes to it, and reads the threads on screen again.
- Each time the link comes up, and every minute while open, it reads once (`wait=0`) what waits on each other relay path and acknowledges it: what the computer diverted there, or what a relay kept through a restart. Aliases of the path in use (same token) are skipped.
- A path back after a failure is taken back only as below, once it answers as quick as the one in use.
- Settings, under the computer: each path's host and port, In use, Standby or Not answering.

### Quickest path (`web/src/remote/quick-path.ts`)

A path can answer and still be slow: a laptop on a company VPN behind Tailscale Funnel while the phone is on 5G is the usual case. The phone keeps the link on the quickest path that answers, timing only what it sends anyway:

- **Times.** On the path in use, the relay's receipt for the timed ping every 30 s (the link's share of the round trip, `round-trip.ts`). On each other relay path, the minute's `wait=0` read above (`sweep`). A path's time is the median of its last 3 answers within 5 minutes, and counts only with 2 of them. A path that does not answer, or the link in use going down, has its times wiped and is passed over until it answers again.
- **Moving.** Every 2 minutes at most (`SETTLE_MS` after any landing), the phone moves to another path that takes at most half the time and at least 300 ms less (`RATIO`, `MARGIN_MS`), the quickest of them; or back to a path earlier in its order that answers within 100 ms of the one in use (`EVEN_MS`), so the first path is used again once it recovers. A later path never wins on a tie. The move is the failover's own (`switchTo`, `onRelay`): what is on screen, queued and asked stays, the outbox's sealed envelopes go along, the computer hears the phone there and routes to it.
- **No flapping.** A path left for being slow is paused for 10 minutes, doubled each time it is left again, up to an hour (`PAUSE_MS`, `PAUSE_MAX_MS`).
- **The slow hint.** When the round trip shows slow (two slow in a row, `round-trip.ts`), the phone compares the whole trip, not only the receipt, with each other path's time, past the settle pause: a path clearly quicker means the slow part is the path, so the phone moves and the hint does not blame the computer. With none timed yet it reads the other paths at once, at most every 20 s, instead of at the next minute.
- **Direct link first.** While the direct link carries the traffic, nothing moves for speed: pings go on it and have no relay receipt to time.

The receipt times the phone's side only (phone to relay and back); the relay's side to the computer is part of the whole trip, measured only on the path in use. A path quick from the phone but slow to the computer is found once the phone is on it, and its pause keeps the phone from going round. `quick-path-relays.test.ts` runs the reads against two relays on 127.0.0.1, one 800 ms slower: the phone moves after two reads and goes back once the first is quick and its pause is over.

## Cost

No extra round trip on the hot path: with every relay up a write is one request or socket message to its phone's route, as before. Standby paths carry no live rows and no sync: one hibernated socket each on the computer, and on an open phone one poll a minute per other relay path.

## Proof

`plugin/scripts/multi-path.mjs <afar-core> [seconds]`: a TS relay (the Worker under Wrangler on 127.0.0.1, its rooms on disk) as the shared relay A, and `afar-core relay serve` twice as the company relay B and the computer's Tailscale relay C, with the mod's real writer, transport, outbox, permission path and helper sockets on two computers (fake engine, `plugin/scripts/fake-engine.ts`):

- computer 1, relay in use A: phone 1 paired on A; phone 4 paired on A, then B added with the mod's `addPath`, which registered it there and told it over A; phone 3 on C;
- computer 2, relay in use B: phone 2. B holds both computers' rooms.

Each computer streams text and tool rows and asks a decision every 3 s; every phone answers. A is stopped at 40% of the run and started again on its port at 65%. Without `--team`, `afar-core` makes rooms for local programs only, so computer 1's room on B is made with B's local secret first and `addPath` finds it.

Measured (Windows, debug `afar-core`, 30 s run):

| | Result |
| --- | --- |
| Phone 4 | On B 2,037 ms after A stopped (its socket closed after 26 ms, then `SWITCH_AFTER_MS`); first message on B 6 ms later. Every row and tool step once, in order; 9 of 9 decisions seen and cleared; route now B |
| Phones 2 and 3 | Every row once, in order; 9 of 9 decisions each; nothing slowed while A was down |
| Phone 1 (A only) | Lost the rows sent while A was down, as a phone with one path does (the app reads the thread again when back); reconnected when A came back and got 16 messages there, including a decision it answered |
| Decisions | Taken once on each computer (computer 1: 4 by phone 3, 3 by phone 4, 2 by phone 1), none left to the computer's own prompt |

Earlier runs measured 2.0 to 3.1 s from A stopping to phone 4 on B. Rows computer 1 sent phone 4 between A stopping and the switch were diverted to B and waited there, so phone 4 read them first on connecting.
