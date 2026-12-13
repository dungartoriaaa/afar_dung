# Afar documentation

<sub>**English** · [Tiếng Việt](vi/README.md) · [简体中文](zh-CN/README.md) · [日本語](ja/README.md) · [한국어](ko/README.md) · [Español](es/README.md) · [Português (Brasil)](pt-BR/README.md) · [Deutsch](de/README.md) · [Français](fr/README.md)</sub>

Start with [Getting started](getting-started.md). Everything else is here when you need it.

## Guides

| Guide | Read it when you want to |
| --- | --- |
| [Getting started](getting-started.md) | Install Afar, pair your first phone or browser, uninstall |
| [The phone app](phone-app.md) | Learn every screen: sessions, approvals, prompts and files, new sessions, the desktop layout |
| [Relays](relays.md) | Choose how your phone reaches your computer, switch relays, understand the limits |
| [Relay on this computer (Tailscale Funnel)](no-server.md) | Run the recommended relay with no server |
| [Self-hosted relay](self-hosted-relay.md) | Run `afar-core relay serve` on your own Linux server, step by step |
| [Your own relay on Cloudflare or Docker](deploy.md#your-own-relay) | Deploy a relay to your Cloudflare account or run the Docker image |
| [Inside a company network](private-network.md) | Use a relay on a private address over plain http |
| [The direct link](direct-link.md) | Know when the phone skips the relay, and turn it off |
| [Chrome](chrome.md) | Let Claude work in your own Chrome profiles |
| [Accounts](accounts.md) | Use several Claude Code accounts and hand a session to another one |
| [Servers over SSH](server.md) | Run Claude Code on a headless Linux server and use it from a phone or browser |
| [Set up with an AI agent](agents.md) | Let Claude, Codex or another agent install and set up Afar |
| [Updating](updating.md) | Get new versions and know what is kept |
| [Questions](faq.md) | Find the answer to a common question: approvals and notifications on the phone, sessions that keep running, Chrome profiles, several accounts |
| [Troubleshooting](troubleshooting.md) | Fix the common problems |
| [Privacy and security](privacy-security.md) | Know what is encrypted, what the relay sees, and what a paired phone can do |

Policies: [SECURITY.md](../SECURITY.md) (reporting a vulnerability), [PRIVACY.md](../PRIVACY.md) (privacy policy).

## For developers

| Page | Contents |
| --- | --- |
| [Developer overview](dev/README.md) | How the repository fits together and where to start |
| [Architecture](dev/architecture.md) | The mod, the helper, the relay, the phone app, streaming, threat model |
| [Protocol](dev/architecture.md#protocol) | Rooms, mailboxes, the envelope and message types; code in [`packages/protocol`](../packages/protocol/README.md) |
| [Relay paths](dev/relay-paths.md) | One computer reached through several relays |
| [Chrome link](dev/chrome-link.md) | The wire contract between the helper and the browser extension |
| [Environments and accounts](dev/environments.md) | Several Claude Code environments and accounts on one computer |
| [Testing](dev/testing.md) | Every test suite and how to run it |
| [Releasing](dev/releasing.md) | Versions, the helper release, the extension and deployment |
| [Deploying the shared relay and app](deploy.md#the-shared-relay-and-the-phone-app-maintainer) | Maintainer steps for the hosted relay and phone app |
