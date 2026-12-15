# Afar

Use your Claude Code sessions from your phone or any browser, and let Claude work in the Chrome you are already signed in to. Afar is free, open source (MIT) and has no account of its own.

- **On your phone:** read a session live, answer Claude Code's permission prompts and questions, send messages, photos and files, and start new sessions.
- **In your Chrome:** Claude opens, reads and fills in pages in your own Chrome profile on this computer, in a tab group of its own.
- **Several accounts:** keep your own work and personal Claude Code accounts apart on one computer, each with its own folder and sign-in.

Afar is an independent project, not made or endorsed by Anthropic.

## Requirements

- Claude Code 2.1.287 or newer, in a terminal or in Claude Desktop, on Windows, macOS or Linux. Chrome control needs 2.1.328 or newer.
- A phone with a current browser. Notifications on iPhone need iOS 16.4 or newer and Afar added to the Home Screen.

## Get started

Install it from Claude Code:

```text
/plugin install afar --marketplace nk-batman21/afar
```

1. Open a new Claude Code session, and type `/afar`.
2. Choose how your phone reaches this computer, then scan the QR code with the phone.
3. Type the six digits the phone shows on the computer.

For Chrome, ask Claude to "connect my Chrome" and follow the steps it gives you to add the extension.

## Things to ask

- "Pair my phone."
- "I'm going home, keep this running so I can answer from my phone."
- "Open my staging site in Chrome and tell me why the checkout button does nothing."
- "Open this project under my personal account."

## What Afar reads

- **Your sessions.** The messages, steps, questions and project files that a session shows, and the session files Claude Code keeps on this computer, so that the devices you paired can show them. `/afar hide` keeps a session off your devices. Files you send from the phone are saved in `uploads/` in the project.
- **Account names.** The email and organization Claude Code recorded for each account, to label your accounts. Afar never reads, copies or sends your Claude sign-in, tokens or API keys, and never calls a model itself.
- **Chrome.** Only after you add the extension: the profile's name and email, its list of tabs, and the pages Claude works in. What Claude reads there becomes part of your conversation, like anything else Claude reads.

## What Afar sends, and where

Messages between the computer and your devices are encrypted end to end. A relay passes them on and cannot read them. It does see IP addresses, timing, sizes and which device talks to which computer, and it holds encrypted messages for a device that is offline: up to 24 hours, or a week for a waiting decision.

| Address | When | What goes there |
| --- | --- | --- |
| The relay you choose: on this computer through Tailscale, on your Cloudflare account, on your own server, or Afar's shared relay `afar-relay.afarhq.workers.dev` | Once you pair a device | Encrypted messages |
| `afar-app.afarhq.workers.dev` | When your phone opens the app with the shared relay | Nothing from your sessions; it serves the app's files |
| `stun.cloudflare.com`, `stun.l.google.com` | When an open phone and the computer set up a direct link | A request for the computer's public IP address |
| The push service of your phone's browser (Google, Apple, Mozilla or Microsoft) | When you turn on notifications | An encrypted notification |
| `raw.githubusercontent.com` | Once a day, and when you open `/afar` | A request for Afar's latest version number |
| `github.com` | The first time Afar needs its helper program | A download, see below |
| `registry.npmjs.org`, Cloudflare | Only if you set up a relay on your Cloudflare account | Cloudflare's Wrangler tool is fetched and deploys the relay |
| Tailscale | Only if you pick a relay on this computer through Tailscale | Tailscale's own connection |

Afar has no analytics, ads or tracking.

## What Afar downloads and runs

- **`afar-core`**, Afar's helper for Chrome, the direct link and a relay on this computer, and **`afar-net`**, only if you pick Afar's built-in Tailscale. Both come from this project's GitHub releases at a fixed version. The plugin holds the SHA-256 of each build and never runs a file that does not match. Their source is in the same repository.
- **System tools**, such as `curl`, PowerShell or `ps`, and `claude` itself to start or resume a session and to update the plugin when you ask.
- **A login item**, only if you turn on `/afar keep-on`, so that your phone reaches the computer with every Claude Code window closed. `/afar keep-off` removes it.
- **A Chrome native messaging entry**, only when you connect Chrome, so that the extension can talk to the helper on this computer.

`hooks/register.js` is the built plugin. It is made from the source in `src/`, and the project's checks fail when the two differ.

## Permissions

- **Approvals stay yours.** The phone offers the choices Claude Code's own prompt offers. An error, a timeout or a lost connection never approves anything; the prompt stays on the computer.
- **A lasting rule** is saved only when you pick the "don't ask again" choice Claude Code suggests.
- **Afar's own tools** (`mcp__afar__*`, for Chrome and set-up) run without Claude Code's permission prompt. Your deny rules for them still refuse, and your ask rules still ask on the computer. For Chrome, `/afar chrome careful on` makes Afar ask before a new site and before a click that sends, deletes or submits.
- **Settings.** Afar changes one Claude Code setting, `disableRemoteControl`, and only after you say yes on the computer.

## Stop or remove it

- `/afar hide` keeps a session off your devices. Remove a paired device from the `/afar` pane at any time.
- `/afar chrome stop` stops Claude in your browser; so does **Stop** in the extension's popup.
- Type `/afar keep-off` if you turned keep-on on, then uninstall Afar from Claude Code's `/plugin` menu.

## Help

- Something does not work: type `/afar doctor`, or read [Troubleshooting](https://github.com/nk-batman21/afar/blob/main/docs/troubleshooting.md).
- Guides: [Documentation](https://github.com/nk-batman21/afar/blob/main/docs/README.md).
- Questions and bugs: [GitHub issues](https://github.com/nk-batman21/afar/issues).
- Security problems: report them privately as [SECURITY.md](https://github.com/nk-batman21/afar/blob/main/SECURITY.md) explains.
- [Privacy policy](https://github.com/nk-batman21/afar/blob/main/PRIVACY.md) and [license](https://github.com/nk-batman21/afar/blob/main/LICENSE).
- Changing the plugin: [developer notes](https://github.com/nk-batman21/afar/blob/main/docs/dev/plugin.md).
