<div align="center">

<img src="design/brand/afar-app-icon.svg" width="84" alt="Afar icon">

# Afar

### Claude Code on your phone. Claude in your real Chrome.

Watch your sessions live, approve tool calls and send prompts from anywhere.<br>
Let Claude work in the Chrome profiles you are already signed in to.<br>
No new logins on your phone or in Chrome. End-to-end encrypted, free and open source.

[![License: MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#faq)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#get-started)
[![9 languages](https://img.shields.io/badge/app-9%20languages-0E7C6F)](docs/phone-app.md)

<sub>**English** · [Tiếng Việt](docs/readme/README.vi.md) · [简体中文](docs/readme/README.zh-CN.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Español](docs/readme/README.es.md) · [Português (Brasil)](docs/readme/README.pt-BR.md) · [Deutsch](docs/readme/README.de.md) · [Français](docs/readme/README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="docs/media/screens/hero.webp" type="image/webp">
  <img src="docs/media/screens/hero.png" width="100%" alt="Afar in a desktop browser and on a phone, both showing the same Claude Code session on DEV-LAPTOP: a checklist two of four done, an edited src/cart.ts, and the question Run this command? for npm run migrate:dev, with Yes, Yes and don't ask again, and No.">
</picture>

**[Get started](#get-started)** · [Remote control](#remote-control-from-your-phone) · [Chrome](#claude-in-your-real-chrome) · [Privacy](#privacy-and-security) · [Docs](docs/README.md) · [FAQ](#faq) · [Website](https://nk-batman21.github.io/afar/)

</div>

<br>

## Why Afar

- **Your sessions, not a new app.** Afar is a Claude Code plugin. It runs inside the sessions you already start in a terminal, in Claude Desktop or on a server over SSH.
- **No new logins, on the phone or in Chrome.** No Afar account and no login on the phone, and Claude Code keeps the sign-in it already has. In Chrome, Claude works in the profile you are already signed in to, so your sites need no new login, and the extension has no account of its own.
- **Paired with your computer.** Scan a QR code, type six digits on the computer, done. Only the phones and browsers you approve see that computer's sessions.
- **End-to-end encrypted.** Prompts, output, file names and titles are encrypted on your computer. The relay in the middle forwards ciphertext.
- **No open ports, no VPN.** The computer only connects out, so a laptop at home or a server behind NAT stays reachable.
- **Your browser, on your computer.** Claude works in your own Chrome profiles on that computer, in its own tab group, with no cloud bridge.

## Remote control from your phone

Start a long task at your desk, leave, and keep it moving from your phone. The phone shows what the terminal shows, live, and answers what Claude Code asks with the same choices.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="A short loop: Claude keeps working on the computer while the phone shows the same session streaming, then a command waits and is approved on the phone.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/media/screens/phone-home.webp" alt="Home on DEV-LAPTOP shows two sessions under Needs you and five under Recent. The site project is expanded, with a new-session field at the bottom."><br><b>Every session, live.</b> What needs you comes first, then recent sessions by project, on each paired computer.</td>
<td width="33%" valign="top"><img src="docs/media/screens/phone-thread.webp" alt="A session mid-turn: a plan, a code block, an edited file with +6 -4, a migration that ran, a checklist 2 of 4 done, and Claude's reply streaming in."><br><b>Watch it work.</b> Replies stream in as Claude writes them. Each step shows what it did; edits show their diff.</td>
<td width="33%" valign="top"><img src="docs/media/screens/phone-approve.webp" alt="A command asks to run npm run migrate:dev. Tap Yes to allow it once, hold the second choice to remember the rule for this project, or choose No."><br><b>Approve from anywhere.</b> The choices Claude Code's own prompt offers, in its words. Whoever answers first, phone or computer, decides.</td>
</tr>
<tr>
<td valign="top"><img src="docs/media/screens/phone-composer.webp" alt="The composer's plus menu: Add photo, Add file (saved in uploads/ in the project folder) and Slash commands."><br><b>Send more than text.</b> Photos and files up to 25 MB, saved in <code>uploads/</code> in the project. Type <code>/</code> for commands.</td>
<td valign="top"><img src="docs/media/screens/phone-model.webp" alt="The model menu: Default (recommended) Opus 5.5, Opus 5.5 checked, Fable 5.2, Sonnet 5.5, Haiku 5.5, and under More models, Opus 5.5 1M and Opus in plan mode."><br><b>The same controls.</b> Model, effort and permission mode, context use and each plan limit with its reset day.</td>
<td valign="top"><img src="docs/media/screens/phone-new-session.webp" alt="Where to start on DEV-LAPTOP: Choose a folder, New folder, and a list of projects with their paths."><br><b>Start new sessions.</b> Pick a project or folder and a mode, attach files to the first message. Sleeping Claude Desktop sessions wake when you type.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/screens/desktop-dark.webp">
  <img src="docs/media/screens/desktop-light.webp" width="100%" alt="Afar in a desktop browser: sessions grouped by project in a sidebar, the open session in the middle with a command waiting for approval, and an Environment panel on the right with context and limits, the checklist, changed files and session actions.">
</picture>

<p align="center"><sub>On a big screen Afar is a desktop app: sessions in a sidebar, the conversation in the middle, environment and files on the right.</sub></p>

### What you can do

| | |
| --- | --- |
| **Watch** | Live session list per computer, streaming replies, tool steps, diffs, checklists, background agents and commands, changed files. Older messages load as you scroll up. |
| **Decide** | Allow or deny with Claude Code's own choices, including its "don't ask again" row. Answer Claude's questions; approve a plan. A failure or timeout never approves anything. |
| **Prompt** | Messages, photos, files and slash commands. **Stop** ends the turn like Esc at the terminal. A message sent while Claude works is queued, as Claude Code queues one typed at the terminal. Have an answer read aloud in its own language. |
| **Start and manage** | New sessions in any project, in a terminal or Claude Desktop. Pin, rename, archive, restore and delete sessions. |
| **Stay in touch** | Push notifications when Claude needs you or finishes. App lock with Face ID, fingerprint or passcode. |

Every screen in detail: [The phone app](docs/phone-app.md).

### What stays on the computer

Afar uses only what Claude Code and Claude Desktop let a plugin do:

- **Mode of a running terminal session.** The phone can switch it only to Plan. A Claude Desktop session takes any mode Desktop offers (Claude Code 2.1.335 or newer), and Desktop asks on the computer before a mode that asks less.
- **Modes for a new session.** In a terminal, Auto and Bypass permissions are offered only after you accepted them once in Claude Code. Claude Desktop starts a session from the phone only up to the mode of the session Afar runs in, and never in Don't ask.
- **Settings, plugins, MCP servers and sign-in.** Commands that change them, and `/login`, run only on the computer. So do clearing the context and Ultraplan when approving a plan.
- **Commands that open a terminal panel**, such as `/usage`, `/cost` and `/stats`, are not offered; the phone has its own usage sheet, and `/plan` typed alone switches to Plan mode.
- **Taking back a queued message.** On Claude Code 2.1.335 or newer a message sent mid-turn goes into Claude Code at once, so Edit and Remove show only while the computer still holds it.
- **Archive in a terminal.** Archive is Claude Desktop's. A session that is working cannot be deleted from the phone: end it on the computer first.
- **Chrome's Careful mode** is turned on or off only on the computer.

## Claude in your real Chrome

Ask Claude to check a page, click through a flow or fill in a form, and it works in your own Chrome on that computer: the profile you pick, already signed in, in a tab group of its own. You see each step and screenshot in the session, at the computer or on your phone.

<picture>
  <source srcset="docs/media/chrome/at-work.webp" type="image/webp">
  <img src="docs/media/chrome/at-work.png" width="100%" alt="Chrome on the left with a blue tab group named Check pricing holding Claude's two tabs, the pricing page open and the Afar Browser Link popup showing Connected. On the right, the same Claude Code session in Afar lists each browser step: the profile it chose, the page it opened, the click on Yearly and two screenshots.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/media/screens/phone-chrome.webp" alt="A session on the phone: Claude chose the Chrome profile Work, opened example.com/pricing, took a screenshot, clicked Yearly and took another screenshot."></td>
<td width="33%" valign="top"><img src="docs/media/chrome/popup.png" alt="The Afar Browser Link popup: Connected, this tab is in Claude's tab group, Claude's tab groups listed by session, switches for Full DevTools access and Careful mode, and Stop Claude in this browser."></td>
<td width="33%" valign="top"><img src="docs/media/chrome/hand-over.png" alt="The popup on a tab you opened yourself: pick the session Fix checkout flow and click Let Claude use this tab."></td>
</tr>
<tr>
<td valign="top"><b>Every step in the session.</b> Which profile Claude picked, each page, click and form, and the screenshots.</td>
<td valign="top"><b>One popup for the browser.</b> Claude's tab group per session, Full DevTools access, Careful mode, and a button that stops Claude in this browser.</td>
<td valign="top"><b>Hand over a tab.</b> On a tab you already have open, pick the session and click once. The tab joins that session's group.</td>
</tr>
</table>

- **No new logins.** Your sites stay signed in as they are in that profile, and the extension has no account or sign-in of its own.
- **Claude picks the profile and tells you which.** Name one ("use my Work profile") and it becomes the default on that computer.
- **Your tabs stay yours.** Claude uses its own tab group and never moves your tabs. Type in a tab it is using and it waits until you hand it back.
- **You stay in control.** Claude is told to leave passwords, codes and card numbers to you. Careful mode, off by default, asks before a new site and before a click that sends, deletes or pays.
- **Local only.** The extension talks only to Afar on the same computer. No server, no cloud bridge.

Set-up and every rule: [Chrome](docs/chrome.md).

## Get started

### Install

You need Claude Code 2.1.287 or newer (`claude --version`); Claude Desktop already ships a newer one.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Open a new Claude Code session, or type `/reload-plugins` in one that is already open. You can also just ask Claude to "install the Afar plugin from nk-batman21/afar". Other agents and shells: [Set up with an AI agent](docs/agents.md), or point the agent at [llms.txt](llms.txt).

### Pair your phone

Type `/afar`. The first time, Afar asks how your phone should reach this computer: press **Enter** for the recommended choice ([which one?](#how-your-phone-reaches-your-computer)). Scan the QR code with your phone, then type the 6-digit code the phone shows on the computer.

On iPhone, add Afar to the Home Screen (Share, **Add to Home Screen**) and pair from there: notifications on iPhone work only in the Home Screen app. For a desktop browser, `/afar pair link` prints a one-time link instead.

### Connect Chrome

Optional. Ask Claude to "connect my Chrome". It sets up the helper and shows the folder to load in `chrome://extensions` once per profile ([steps](docs/chrome.md#set-it-up-once-per-chrome-profile)).

Something off? Type `/afar doctor`: it checks the install, the helper and the relay, and says what to fix. More in [Getting started](docs/getting-started.md).

## How your phone reaches your computer

The phone and the computer meet through a relay that only ever sees encrypted messages. When the network allows, they open a direct encrypted link and skip the relay ([direct link](docs/direct-link.md)).

| Relay | Best for | Setup |
| --- | --- | --- |
| **On this computer with Tailscale Funnel** (recommended) | Daily use, no server | `/afar relay`. One free Tailscale sign-in, Afar does the rest ([guide](docs/no-server.md)) |
| **Your own Cloudflare relay** | No server, free plan | `/afar relay`, pick Cloudflare, sign in once ([guide](docs/deploy.md#your-own-cloudflare-account-set-up-by-afar)) |
| **Your own server**, private or public | A team or an always-on machine | `afar-core relay serve --team` with an access key, plain http on a LAN or https behind Caddy ([step by step](docs/self-hosted-relay.md)) |
| **Afar's shared relay** (experimental) | A quick try | Nothing to set up. Shared by everyone, so it may be slow or unavailable |

Each relay of your own is yours alone: only your computers can make rooms on it, by the local secret on this computer or by an access key on Cloudflare and on a server.

More: [Relays](docs/relays.md).

## Privacy and security

- **The relay cannot read your sessions.** It sees IP addresses, timing, message sizes and which phone talks to which computer, never content.
- **Little is stored.** A short encrypted mailbox holds messages for a phone that is offline: a day for most, a week for a waiting decision.
- **You approve every device.** Pairing needs the QR code and the 6-digit code typed on the computer. Remove a phone from either side at any time.
- **No Claude credentials.** Afar never reads, sends or proxies your OAuth tokens or API keys, and never calls a model itself.
- **The phone offers only what the computer offers.** A "don't ask again" row that writes a lasting rule needs a short hold; a switch to a mode that asks less is confirmed on the computer.

Full details: [Privacy and security](docs/privacy-security.md). Report a vulnerability: [SECURITY.md](SECURITY.md).

## Updating

Afar checks for a new version once a day and tells you on the computer and in the phone app. Type `/afar update`, tap **Update** on the phone, or ask Claude to "update Afar". Afar updates the plugin, reloads open sessions when they are idle, and refreshes its helper, the relay on this computer and the Chrome extension. Your pairings, sessions and settings stay. More: [Updating](docs/updating.md).

## Commands

| Command | What it does |
| --- | --- |
| `/afar` | The Afar pane: pairing QR and code, devices, setup, accounts |
| `/afar pair link` | A one-time pairing link for a browser |
| `/afar doctor` | Checks everything and says what to fix |
| `/afar relay` | Choose or change the relay; `/afar relay update` updates the relay on this computer now |
| `/afar keep-on` / `keep-off` | Keep this computer reachable with every Claude Code window closed |
| `/afar chrome connect` | Let Claude use your Chrome profiles |
| `/afar account` | List, add and switch Claude Code accounts |
| `/afar hide` / `show` | Keep one session off your phones, or bring it back |
| `/afar update` | Update Afar now |

You rarely need to type them: "pair my phone", "connect my Chrome" or "keep this running while I'm away" work in plain words.

### Starting a hidden helper session

If a script starts Claude Code just to open the pairing pane, generate a fresh UUID and pass it both as `--session-id` and as the child process's `AFAR_HIDDEN_SESSION_ID` environment variable. For example, in a POSIX shell with `uuidgen` installed:

```sh
id=$(uuidgen | tr '[:upper:]' '[:lower:]')
AFAR_HIDDEN_SESSION_ID="$id" claude --session-id "$id" "/afar"
```

Only the matching session starts hidden. Other sessions in the same folder stay visible. Use `/afar show` in the helper if you decide to keep working there.

## FAQ

### What does it cost?

Nothing. Afar is MIT licensed and makes no model calls of its own. A prompt from the phone uses Claude exactly as if you typed it at the computer.

### Does it need an account?

No Afar account, no login on the phone and no sign-in in the Chrome extension. Claude Code stays signed in the way it already is, and Claude uses your Chrome profile with the sites you are already signed in to. Tailscale or Cloudflare accounts are needed only if you pick those relays.

### Which Claude Code versions does it support?

2.1.287 or newer, in the terminal and in Claude Desktop. Chrome control needs 2.1.328 or newer. Switching a Claude Desktop session's mode from the phone and **Send now** need 2.1.335 or newer.

### How is this different from Claude Code Remote Control?

Claude Code's Remote Control works through your Claude account and shows sessions on every device signed in to it. Afar pairs each computer with the devices you approve, with no login on the phone, and adds Chrome control on that computer.

### What if my computer sleeps?

Claude Code pauses with it. Messages you send meanwhile wait, encrypted, and arrive when it wakes.

### Can I leave a computer running for days and use only my phone?

Yes. Type `/afar keep-on` so the computer stays reachable with every Claude Code window closed, keep it awake, and steer it from your phone. On a server, run Claude Code in `tmux`. See [Servers over SSH](docs/server.md).

### Do I have to learn Afar's commands?

No. Afar ships skills, so plain requests like "pair my phone", "connect my Chrome" or "I'm going home, keep this running" work. Claude asks you on the computer before it changes a setting such as the relay, and leaves you only what needs your hands, such as scanning the QR code or adding the Chrome extension.

### Does the phone get my code?

It sees what the session shows: replies, tool steps and their output, diffs, images, and the project's files in the files panel. All of it is encrypted end to end.

### What is tested, and where?

The plugin's tests run on Claude Code 2.1.287 and 2.1.335, next to the phone app, protocol, relay, helper and extension suites, and the phone app is checked in headless Chromium and WebKit at phone and desktop widths in all nine languages. Live sessions were checked on Claude Code 2.1.341 on Linux through a self-hosted relay. Claude Desktop's session tools are tested against stand-ins. The latest changes were not checked on a physical iPhone or on macOS.

More answers: [Questions](docs/faq.md). Problems: [Troubleshooting](docs/troubleshooting.md), or run `/afar doctor`.

## Documentation

- **Guides:** [Getting started](docs/getting-started.md) · [Phone app](docs/phone-app.md) · [Chrome](docs/chrome.md) · [Relays](docs/relays.md) · [Accounts](docs/accounts.md) · [Servers over SSH](docs/server.md) · [Updating](docs/updating.md) · [Questions](docs/faq.md) · [Troubleshooting](docs/troubleshooting.md) · [Privacy and security](docs/privacy-security.md)
- **Developers:** [Architecture](docs/dev/architecture.md) · [Protocol](docs/dev/architecture.md#protocol) · [Testing](docs/dev/testing.md) · [Releasing](docs/dev/releasing.md)
- **Everything, in 9 languages:** [docs/README.md](docs/README.md)

## Contributing

Bug reports, fixes and tests help most. For a new feature, open an issue first: Afar keeps a narrow scope on purpose. Security problems go through [SECURITY.md](SECURITY.md), not issues.

```sh
pnpm install
pnpm typecheck
pnpm test
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [Testing](docs/dev/testing.md) before you open a pull request.

## License

[MIT](LICENSE). Afar is an independent project, not made or endorsed by Anthropic.

Two polite requests, not license conditions: please ask the author before you use Afar in your own product or service, and please don't decompile or reverse engineer Afar's builds with AI tools. Read the source instead; it is all here.
