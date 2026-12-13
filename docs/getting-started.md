# Getting started

<sub>**English** · [Tiếng Việt](vi/getting-started.md) · [简体中文](zh-CN/getting-started.md) · [日本語](ja/getting-started.md) · [한국어](ko/getting-started.md) · [Español](es/getting-started.md) · [Português (Brasil)](pt-BR/getting-started.md) · [Deutsch](de/getting-started.md) · [Français](fr/getting-started.md)</sub>

Afar lets your phone, tablet or a desktop browser watch and control the Claude Code sessions on your computer. This page takes you from nothing to a paired phone in a few minutes.

## What you need

- Claude Code 2.1.287 or newer, in a terminal or in Claude Desktop (`claude --version`). Claude Desktop already ships a newer one.
- Windows, macOS or Linux.
- A phone or browser that can scan a QR code or open a link.

## 1. Install

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Sessions that were already open do not have Afar yet: type `/reload-plugins` in them, or open a new session.

You can also ask Claude to do it ("install the Afar plugin from nk-batman21/afar"). For Codex, Cursor or a plain shell, see [Set up with an AI agent](agents.md).

## 2. Choose how your phone reaches this computer

Type `/afar`. The first time, the Afar pane asks how your phone should reach this computer. The first choice is the recommended one; press **Enter** to take it.

| Choice in the pane | What happens |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | Recommended where it can work. You sign in to Tailscale once if asked, and Afar does the rest ([guide](no-server.md)). |
| **Your own free Cloudflare relay** | You sign in to Cloudflare in your browser and Afar deploys a relay to your account, with an access key so only your computers use it. Recommended when Tailscale is not set up here. |
| **Your own server** | Type the address of a relay you run, and its access key ([self-hosted relay](self-hosted-relay.md)). |
| **Afar's shared relay (experimental)** | For a quick try: works at once with nothing to set up, but shared by everyone, so it may be slow or unavailable. |

You can change this later with `/afar relay`. Paired phones follow by themselves. More in [Relays](relays.md).

## 3. Pair

1. The pane shows a QR code. Scan it with your phone camera. If Afar is already open on the phone, tap **Scan code** instead.
2. The phone shows a 6-digit code. Type it in the pane on the computer.
3. The phone turns on the app lock and notifications if you want them, then lists the sessions on this computer.

You pair once. The phone and the computer remember each other across restarts and updates.

### iPhone

Add Afar to the Home Screen: in Safari tap Share, then **Add to Home Screen**. Open Afar from the Home Screen and pair from there once more (the Home Screen app keeps its own pairing). Notifications on iPhone need the Home Screen app and iOS 16.4 or later.

### A desktop browser

Type `/afar pair link`. Afar prints a one-time link that pairs the first browser to open it within 10 minutes, with no code to type. On a wide screen the app shows a sidebar with your sessions and a files panel ([desktop layout](phone-app.md#on-a-desktop-browser)).

## 4. Try it

- Start something in Claude Code and watch it on the phone.
- Ask Claude to run a command and approve it from the phone.
- Start a new session from the phone's home screen.
- Lock the computer screen and keep going from the phone.

Claude Desktop: keep the app open. A session that is asleep there wakes up when you send it a message from the phone.

## Keep the computer reachable

The phone reaches the computer while Claude Code is open there. To keep it reachable with every Claude Code window closed, choose **Turn on** when Afar asks after pairing, or type `/afar keep-on` later. It adds a login item for your user (no administrator rights) that starts a background Claude Code when you log in; it starts no turns and makes no model calls. `/afar keep-off` removes it. A computer that sleeps pauses Claude Code too.

## If something is off

Type `/afar doctor`. It checks the plugin, the helper and the relay, and names the fix. Common problems are in [Troubleshooting](troubleshooting.md).

## Uninstall

1. If you turned on `/afar keep-on`, type `/afar keep-off` first.
2. Run `claude plugin uninstall afar@afar`, then `claude plugin marketplace remove afar`.
3. Delete Afar's data folder, `~/.claude/plugins/data/afar-afar`, to forget pairings and settings.
