# Developer overview

Afar has four parts that talk through one encrypted protocol.

| Path | What it is |
| --- | --- |
| [`plugin/`](../../plugin/README.md) | The Claude Code mod. Its hooks module runs inside every session: the `/afar` pane, pairing, mirroring sessions, answering decisions |
| [`web/`](../../web/README.md) | The phone and browser app (SolidJS, installable web app), with a demo mode at `/?demo` |
| [`relay/`](../../relay/README.md) | The TypeScript relay for Cloudflare Workers and the Docker image |
| [`core/`](../../core/) | `afar-core`, the native helper in Rust: the relay you run yourself (`relay serve`), the Chrome native host, the local dashboard |
| [`packages/protocol/`](../../packages/protocol/README.md) | Message types and encryption shared by all of them (WebCrypto only) |
| [`extension/`](../../extension/README.md) | Afar Browser Link, the Chrome extension behind `/afar chrome` |
| [`net/`](../../net/) | The Tailscale side of the relay on your own computer |
| [`site/`](../../site/README.md) | The landing pages at nk-batman21.github.io/afar, built as static files |
| `scripts/` | Server setup (`afar-server.sh`) and the team relay installer (`afar-team-relay.sh`) |

## Read next

- [Architecture](architecture.md): the mod, connection modes, streaming, how many devices a relay carries, Chrome control, accounts, the threat model.
- [Protocol](architecture.md#protocol): rooms and mailboxes, the envelope, message types, crypto and pairing.
- [Relay paths](relay-paths.md): one computer reached through several relays.
- [Chrome link](chrome-link.md): the wire contract between the helper and the extension.
- [Environments and accounts](environments.md): terminals, Claude Desktop and several accounts on one computer.
- [The relay on this computer with Tailscale built in](no-server-embedded.md): design notes.
- [Testing](testing.md) and [end-to-end cases](e2e-cases.md).
- [Releasing](releasing.md).

## Rules every change keeps

[CONTRIBUTING.md](../../CONTRIBUTING.md) lists them: plaintext never reaches the relay, failures never approve, the phone never widens what Claude may do, no Claude credentials are touched, and Claude's output is untrusted on the phone.
