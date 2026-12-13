# Relays

<sub>**English** · [Tiếng Việt](vi/relays.md) · [简体中文](zh-CN/relays.md) · [日本語](ja/relays.md) · [한국어](ko/relays.md) · [Español](es/relays.md) · [Português (Brasil)](pt-BR/relays.md) · [Deutsch](de/relays.md) · [Français](fr/relays.md)</sub>

Your phone and your computer never connect to each other through an open port. Both connect out to a **relay**, a small server that passes encrypted messages between them and keeps a short encrypted mailbox for a phone that is offline. The relay cannot read what it carries: prompts, output, file names and session titles are encrypted end to end ([privacy and security](privacy-security.md)).

## Which relay to use

| Relay | Best for | Cost | Guide |
| --- | --- | --- | --- |
| **On this computer with Tailscale Funnel** (recommended) | One person, daily use, no server | Free Tailscale account | [no-server.md](no-server.md) |
| **Your own Cloudflare relay** | No server, nothing running at home | Cloudflare free plan | [deploy.md](deploy.md#your-own-cloudflare-account-set-up-by-afar) |
| **Your own server** (`afar-core relay serve --team`), private or public | A team, an office, an always-on machine | Your server | [self-hosted-relay.md](self-hosted-relay.md) |
| **Docker** on a computer or server | You already run services in Docker | Your machine | [deploy.md](deploy.md#your-own-server-or-always-on-computer) |
| **Afar's shared relay** (experimental) | A quick try | Free, shared | Nothing to set up |

**Our recommendation:** run the relay on your own computer with Tailscale Funnel. It is free, nothing is shared with other people, and it starts by itself at each login. No server at home? Let Afar set one up on your free Cloudflare account. For a team, run one relay on a server everyone can reach.

**Yours alone.** Nobody else can use a relay of your own. The relay on this computer makes rooms only for programs on this computer that hold its local secret. The Cloudflare relay Afar sets up gets an access key of its own, kept on your computer. A server relay run with `--team` needs one too ([access key](deploy.md#keep-a-team-relay-to-yourselves-the-access-key)). Phones never need the key: it only lets a computer make its room.

## The shared relay

Afar's shared relay is an experimental quick try: pairing takes a minute and there is nothing to set up. It runs on a free plan shared by everyone, so it may be slow, fill up or stop for a while, and each computer has a share of each day. Past that share, live text on open phones pauses while session states, decisions and your messages still go through. For daily use, move to a relay of your own: your phones follow with no new scan.

## Choose or change the relay

- The first `/afar` asks before it makes the first QR code.
- Later, type `/afar relay` (or press the Relay row in the `/afar` pane) and pick another way. Afar asks before it changes anything.
- To use a relay you already run: `/afar relay use <url>`. Afar checks that an Afar relay answers at that address, then asks for its access key if it needs one. The key is kept on this computer and sent only to that relay.
- `/afar relay reset` goes back to the default.

Phones you already paired follow the computer to the new relay by themselves, with no new scan.

## Several relays at once

A computer can be reachable through more than one relay, for example an office relay inside the network and Tailscale Funnel from outside. `/afar relay add` adds a path and `/afar relay remove` drops one. When the path in use stops answering, the phone moves to the next one that answers.

The phone also keeps to the quickest path. It times the answers it already gets on each path and moves when another path takes at most half the time and at least 300 ms less, judged on at least two recent answers; it goes back to an earlier path once that one answers within 100 ms of the path in use. A path left for being slow is not tried again for 10 minutes, then longer each time, so the phone never switches back and forth. A move keeps what is on screen, queued or waiting for an answer. While the direct link carries the traffic, the phone does not move for speed. Details for developers: [relay paths](dev/relay-paths.md).

## When the computer is busy

A computer short of CPU or memory, or a Claude Code session busy for a minute or more, should not cost the phone its link:

- Afar's helper answers the relay's pings itself and keeps the connection open while Claude Code stalls. What the phone sends waits until Claude Code runs again, and nothing is lost or sent twice (checked end to end with 30 and 60 second stalls).
- When the relay owes the phone an answer and stays silent, the phone keeps that connection open while it dials a second one, and uses whichever answers first. The status reads as down only when the second cannot reach the relay either.
- The relay on this computer runs above normal priority on Windows and as a standard (not background) service on macOS, so ordinary work on the computer does not starve it. A relay set up before this change gets it with `/afar relay update`, typed once at the computer ([updating](updating.md)).

## Your relay also serves the app

A relay of your own also serves the phone app, so the pairing QR opens Afar on your own address (your `*.ts.net` name, your Cloudflare address or your domain) and nothing depends on Afar's hosted app. Phones paired before keep working.

## The direct link

When the network allows, the phone and the computer also open a direct WebRTC link, still end-to-end encrypted, and use it instead of the relay. They fall back to the relay by themselves when it drops. The home screen shows **Direct** while it is in use. See [The direct link](direct-link.md) to turn it off.

## http or https

Use https for daily use: notifications, Add to Home Screen, scanning inside the app and the Face ID or fingerprint app lock need it. Plain http works on a private network for a pilot, without those features ([inside a company network](private-network.md)).
