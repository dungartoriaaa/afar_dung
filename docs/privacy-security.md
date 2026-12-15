# Privacy and security

<sub>**English** · [Tiếng Việt](vi/privacy-security.md) · [简体中文](zh-CN/privacy-security.md) · [日本語](ja/privacy-security.md) · [한국어](ko/privacy-security.md) · [Español](es/privacy-security.md) · [Português (Brasil)](pt-BR/privacy-security.md) · [Deutsch](de/privacy-security.md) · [Français](fr/privacy-security.md)</sub>

Afar is built so that the relay in the middle cannot read your sessions, the phone cannot do more than you could at the keyboard, and your Claude credentials never leave Claude Code.

## Encrypted end to end

Every message between the computer and a paired device is encrypted before it leaves one end and decrypted only at the other. Prompts, Claude's output, file names, session titles and images are never visible to the relay. With Afar's shared relay, the phone app is static files served on their own address, separate from the relay, so the relay cannot send code to your phone. A relay of your own also serves the app, from the Afar release you set it up with.

## What the relay sees

- IP addresses, timing and message sizes.
- Which device talks to which computer.
- Encrypted messages waiting for a device that is offline: kept until read, at most a day for most messages and a week for a waiting decision, capped in size per computer.

It never sees keys or plaintext. If you want the relay under your own control too, run your own ([relays](relays.md)).

## Pairing you confirm

Scanning the QR code starts a key exchange. The phone then shows a 6-digit code derived from that exchange, and you type it on the computer, so a device in the middle would show a different code. Three wrong codes, a second scan or 3 minutes end the attempt. A one-time pairing link from `/afar pair link` works once, for 10 minutes.

## What a paired device can do

- Everything you can do at the keyboard in that session, within its current permissions: read the conversation, send prompts and files, answer approvals and questions, change model and effort.
- Approvals: the same choices Claude Code's own prompt offers for that request. When Claude Code suggests a "don't ask again" row, the phone offers that row in the computer's words and applies exactly what it suggests; a row that writes a lasting rule into Claude Code's settings needs a short hold.
- Permission modes: the phone offers only what the computer would offer. In Claude Desktop, a switch to a mode that asks less waits for approval on the computer. In a terminal, the phone can turn on Plan mode only. For a new session, a mode the computer cannot start from the phone is shown greyed with its reason.
- Otherwise it cannot change Claude Code's settings, permission rules, plugins or MCP servers.

## Failures never approve

On an error, a timeout or a lost connection, Claude Code's own prompt stays on the computer. A failure can delay a decision, never approve one.

## Your Claude credentials

Afar never reads, sends or proxies your OAuth tokens or API keys, and never calls a model itself. A prompt from the phone runs in Claude Code exactly as if you typed it.

## Notifications

Notifications go from your computer to your browser's push service directly, not through the relay. The lock screen shows generic text unless you turn on details.

## A lost phone

Turn on the app lock: Afar then asks for Face ID, fingerprint or passcode after 5 minutes away. Remove the phone from the computer in the `/afar` pane at any time; a device unused for 30 days is removed on its own.

## What Afar downloads

Installing the plugin fetches this repository from GitHub, as with any Claude Code plugin, and nothing from anywhere else. The plugin's `hooks/register.js` is built from `plugin/src`, and CI fails when the two differ. After that, Afar fetches only these, each at a fixed version:

| What | When | How it is checked |
| --- | --- | --- |
| afar-core, the helper for Chrome and the relay on this computer | The first time Afar needs it | From release `core-v0.1.0` of this repository. The SHA-256 of every build is pinned in the plugin (`plugin/src/browser/core-release.ts`), checked before the file first runs and again each time it starts; a file that does not match never runs |
| afar-net, Afar's built-in Tailscale node | Only when you pick it for a relay with no server | The same release, with its own pinned SHA-256 |
| Wrangler 4.164.0 | Only when you deploy your own relay to Cloudflare | That exact version, through `npx --ignore-scripts`, so no package's install script runs |

Once a day, and when you open `/afar`, it also reads Afar's latest version number from this repository on GitHub, so that it can tell you about an update. The request carries nothing about you or your sessions.

Afar never installs Tailscale, Node or Claude Code itself. Where one is missing it shows the vendor's own install command, such as Tailscale's script on Linux, for you to run or skip.

## More

- [SECURITY.md](../SECURITY.md): what each part sees, in detail, and how to report a vulnerability privately.
- [PRIVACY.md](../PRIVACY.md): the privacy policy, including the Chrome extension and the helper.
- [Architecture: threat model](dev/architecture.md#threat-model).
