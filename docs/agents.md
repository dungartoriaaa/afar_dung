# Set up Afar with an AI agent

<sub>**English** · [Tiếng Việt](vi/agents.md) · [简体中文](zh-CN/agents.md) · [日本語](ja/agents.md) · [한국어](ko/agents.md) · [Español](es/agents.md) · [Português (Brasil)](pt-BR/agents.md) · [Deutsch](de/agents.md) · [Français](fr/agents.md)</sub>

Every Afar setup step can be done by asking in plain words. Claude Code installs Afar, then does each step with Afar's own tools once it is loaded. Codex, Cursor or any agent that runs shell commands can do the install. A few steps need your hands, and the agent tells you when: restarting Claude Code, scanning the QR code with your phone, answering a question on the computer, signing in to Cloudflare, and loading the Chrome extension with Developer mode in Chrome.

You need Claude Code 2.1.287 or newer. Afar's setup tools (`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect`, `afar_dashboard`) come with Claude Code 2.1.328 or newer, in the terminal or in Claude Desktop. On an older build every step is still there as an `/afar` command you type.

## 1. Install

Paste this into Claude Code, Codex, Cursor or another agent that can run commands on this computer:

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

The same commands, to run by hand:

**Windows (PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

If PowerShell does not recognize `claude`, Claude Code is not installed for the terminal, or its folder is not on PATH. Some Claude Desktop installs have no `claude` command: in a Claude Code session, type `/plugin install afar --marketplace nk-batman21/afar` instead.

**macOS and Linux (Terminal)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

On a server over SSH, start Claude Code inside `tmux` or `screen` afterwards, so the session outlives the SSH window.

## 2. After the install

Restart Claude Code (a terminal session, or the Code tab in Claude Desktop): Afar loads when a session starts. Then ask Claude, or type the command yourself.

| Step | Ask Claude | Or type | Only you can |
| --- | --- | --- | --- |
| Pair your phone | "Pair my phone." Claude calls `afar_pair_phone`, which opens the Afar pane with a QR code. On a computer that never paired a phone, the pane first asks how the phone should reach this computer; Claude leaves that choice to you. | `/afar` | The first time, choose how the phone connects (Enter takes the recommended quick start). Scan the QR code with the phone's camera (or tap **Scan code** in the Afar app), then type the 6-digit code the phone shows into the pane. Claude never sees the code. |
| Check it works | "Is Afar working?" Claude calls `afar_status`: phones, keep-on, relay, Chrome, and what is left to set up. | `/afar status` | Nothing. |
| Find what is wrong | "My phone gets no notifications." Claude calls `afar_doctor`: one line per part, OK or what is wrong with the exact fix, including Remote Control and an SSH session outside tmux. No secrets, so you can paste it into an issue. | `/afar doctor` | Nothing. |
| Reach the computer with every session closed | "Keep my computer reachable while I'm away." Claude calls `afar_keep_on`. | `/afar keep-on` | Say yes to its question on the computer, and keep the computer awake and plugged in: Afar does not stop sleep. "Turn that off" (`afar_keep_off`, `/afar keep-off`) removes it. |
| Manage Afar in a browser | "Open the Afar dashboard." Claude calls `afar_dashboard`. | `/afar dashboard` | A local page opens in your default browser (127.0.0.1 only, a one-time link that works once within a minute). Each change, pairing a phone included, asks you in the page. It sets up a relay with the pane's steps (a Tailscale sign-in as a link and a QR), moves a session from another account, shows each Chrome profile's DevTools switch and this session's recent Afar lines. `/afar dashboard stop`, closing the page or 15 idle minutes stops it. Claude reads only "opened", and its browser tools refuse the dashboard's page. |
| Let Claude use your Chrome | "Connect my Chrome." Claude calls `browser_connect`. | `/afar chrome connect` | Nothing to answer: your request is the go-ahead. Add the Afar Browser Link extension in the Chrome profile Claude should use: open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the folder Afar names. |
| Your own relay | "Set up my own Afar relay." | `/afar relay` | Sign in to Cloudflare in your browser for a Cloudflare relay, or run its one command on the server that hosts it. Every way: [Relays](relays.md), [deploy.md](deploy.md#your-own-relay). |
| No server of your own | Follow [no-server.md](no-server.md): the relay runs on this computer, published with Tailscale Funnel. | | |
| No server at all, no Tailscale app | "Make Afar work without any server." Claude calls `net_setup`: the relay runs on this computer and Afar's built-in Tailscale node publishes it. `net_status` follows along. | `/afar relay`, then **On this computer, no server** | Say yes to its question, sign in to Tailscale once in your browser (the pane shows the page as a link and a QR code), and approve HTTPS and Funnel there if Tailscale asks. Details: [no-server-embedded.md](dev/no-server-embedded.md). |

Prompts to paste into Claude Code after the restart:

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## How the tools ask

- `afar_keep_on` and `afar_keep_off` ask in Claude Code's own question dialog on the computer before they add or remove anything, and a phone cannot answer those questions. `browser_connect` asks nothing: Claude calls it when your request needs Chrome, and it still checks the helper against its pinned SHA-256 before it runs. `afar_status` and `afar_doctor` only read.
- Once Chrome is connected, Claude acts on a page with `browser_act` (one step), `browser_fill` (several text fields of a form at once; it does not submit, Claude is told never to fill a password, one-time code or card number field, and in Careful mode Afar refuses such a field), `browser_upload` (attaches a file from this computer to a page's file field, and never uploads secret files such as `.env` files or keys) and `browser_batch` (up to 10 `browser_act` steps in order; it stops at the first failure and after any step that needed your decision). By default Afar asks nothing: Claude decides, and confirms in chat before an action you did not ask for that cannot be undone, such as sending, paying or deleting. With Careful mode on for the profile ([Chrome](chrome.md)), Afar itself asks you, on the computer or a paired phone, before a new site, before a click that looks like it buys, pays, sends, posts, deletes, submits a form or changes an account, before an upload (naming the file), and again when the page then tries to send something (a form, a payment, an upload, a download). Claude does not ask again in chat for that step, and if you say no it does not try another way.
- Pairing always needs your phone: the result Claude reads says whether the QR code is showing, never the link inside it or the code.
- Your Claude Code permission settings still apply: a deny rule such as `mcp__afar__afar_keep_on` refuses that tool.
- Where nobody can answer (`claude -p`, or an app driving Claude Code through the SDK), the tools that need you refuse and name the command to type instead. `afar_status` and `afar_doctor` still answer.

## Agents that do not load Afar

Codex, Cursor and other shell agents can run the install above and check it with `claude plugin list`, but Afar's tools live inside Claude Code sessions. For the rest, open Claude Code on the computer (a terminal or Claude Desktop) and ask Claude there, or type the commands from the table. Running `claude -p "pair my phone"` does not pair anything: nobody is there to scan.
