# Troubleshooting

<sub>**English** · [Tiếng Việt](vi/troubleshooting.md) · [简体中文](zh-CN/troubleshooting.md) · [日本語](ja/troubleshooting.md) · [한국어](ko/troubleshooting.md) · [Español](es/troubleshooting.md) · [Português (Brasil)](pt-BR/troubleshooting.md) · [Deutsch](de/troubleshooting.md) · [Français](fr/troubleshooting.md)</sub>

Start with `/afar doctor` in Claude Code. It checks the plugin, the helper and the relay, and names the fix for what it finds.

## Install and pairing

| Problem | Fix |
| --- | --- |
| `Unknown command: /afar` | The session started before Afar was installed. Type `/reload-plugins`, or open a new session. Still missing? Run `claude plugin list` and check that `afar@afar` is there. |
| Afar says Claude Code is too old | Update Claude Code (`claude update`) to 2.1.287 or newer. Chrome control needs 2.1.328 or newer. |
| The phone camera does not open the QR code | Open Afar on the phone and tap **Scan code**, or use `/afar pair link` and open the link. |
| The 6-digit code is refused | Three wrong codes, a second scan or 3 minutes end an attempt. Type `/afar` for a fresh QR code. |
| The iPhone app asks to pair again after adding it to the Home Screen | Expected: the Home Screen app keeps its own pairing. Pair once more from inside it. |

## Connection

| Problem | Fix |
| --- | --- |
| The phone says the computer is offline | Claude Code must be open on the computer, in a terminal or Claude Desktop. To reach it with every window closed, use `/afar keep-on`. |
| The computer is asleep | Claude Code pauses with it. Messages you send wait, encrypted, and arrive when it wakes. |
| Live text pauses but decisions still arrive | The shared relay, an experimental quick try, has used up today's share. Move to your own relay with `/afar relay` ([relays](relays.md)). |
| "No longer paired" | This device was removed on the computer or its pairing was reset. Tap **Pair again** and scan a new code. |
| A Claude Desktop session does not answer | Keep Claude Desktop open. A sleeping session wakes when you send it a message; if it does not, update Claude Desktop. |
| The phone stays on the relay and never shows **Direct** | The network does not allow a direct path. Everything still works through the relay; see [the direct link](direct-link.md). |
| The status line says **Slow link** | The computer's answer takes more than 3 s. With several relay paths the phone moves to a quicker one by itself ([relays](relays.md#several-relays-at-once)). With the relay on this computer, run `/afar relay update` once after updating so it gets its higher priority. |

## Notifications

| Problem | Fix |
| --- | --- |
| No notifications at all | They need the app on https. A relay on plain http cannot send them. |
| No notifications on iPhone | Use Afar added to the Home Screen, on iOS 16.4 or later, and allow notifications in the app's settings. Safari tabs cannot get them. |
| No notifications while at the computer | Expected: Afar does not notify a phone while you are active at the computer. |

## Relays

| Problem | Fix |
| --- | --- |
| `No Afar relay answers at ...` | The computer cannot reach that address. Check it with `curl <address>/v1/info`. |
| The relay asks for a key again | It refused the key Afar kept. Type the current key when Afar asks, or run `/afar relay use <url>` again. |
| Tailscale Funnel does not start | Sign in to Tailscale and allow HTTPS and Funnel for your tailnet when its page asks ([no-server.md](no-server.md)). |
| A self-hosted relay fails | See [self-hosted relay troubleshooting](self-hosted-relay.md#troubleshooting). |

## Chrome

| Problem | Fix |
| --- | --- |
| The extension popup says Not connected | Run `/afar chrome connect` again, and make sure the extension was loaded from the folder it names. |
| Claude uses the wrong profile | Name the one you want ("use my Work profile"). Claude switches, and that profile becomes the default on this computer. |

## Still stuck

Open an [issue](https://github.com/nk-batman21/afar/issues) with the `/afar doctor` output, your OS, `claude --version`, and where you run Claude Code (terminal or Claude Desktop). Remove anything private first. Security problems go through [SECURITY.md](../SECURITY.md), not issues.
