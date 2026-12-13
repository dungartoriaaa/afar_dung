# Updating

<sub>**English** · [Tiếng Việt](vi/updating.md) · [简体中文](zh-CN/updating.md) · [日本語](ja/updating.md) · [한국어](ko/updating.md) · [Español](es/updating.md) · [Português (Brasil)](pt-BR/updating.md) · [Deutsch](de/updating.md) · [Français](fr/updating.md)</sub>

## How you hear about a new version

Afar checks for a new version once a day. When one is out, it tells you on the computer and in the phone app.

## Update

Pick one:

- Type `/afar update` in Claude Code.
- Tap **Update** in the phone app.
- Ask Claude to "update Afar".

Afar then:

1. Updates the plugin.
2. Reloads each open session when it is idle, so nothing is cut off mid-turn.
3. Refreshes its helper (`afar-core`) and, if you run the relay on this computer, the relay.

## The Chrome extension

Afar Browser Link is loaded with Developer mode, so Chrome does not update it. After an update, the next Claude Code session writes the new build into the extension's folder and asks the extension to reload itself. If Claude says the extension is too old to reload by itself, open `chrome://extensions` in that profile and press the reload arrow on **Afar Browser Link**, once.

## What is kept

Your pairings, sessions and settings stay as they are. Paired phones reconnect by themselves; there is nothing to scan again.

## One step after this update: the relay on this computer

If the relay runs on this computer (Tailscale Funnel, [no server](no-server.md)), type `/afar relay update` once at the computer after updating. The relay restarts with its new priority settings: above normal on Windows, and a standard rather than background launch agent on macOS, so a busy computer no longer starves the phones' link. Open phones reconnect by themselves within a few seconds. If it answers that the relay already runs the current programs, set the relay up again from `/afar relay` to apply the new settings. Only you can run it: a phone, a plugin or Claude cannot.

## A relay on your own server

The update covers the relay only when it runs on the same computer. A relay you run on a server is updated there: download the new `afar-core` and restart it ([self-hosted relay](self-hosted-relay.md#1-get-afar-core)), or run the systemd script again ([team relay](deploy.md#team-relay-on-your-own-server)), which replaces only what changed and keeps the key and the rooms.

## If an update does not show up

- Run `/afar doctor`: it shows the installed version and what is out of date.
- A session that was open during the update may still run the old version until it reloads. Type `/reload-plugins` in it, or open a new session.
