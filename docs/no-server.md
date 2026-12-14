# No server at all: the relay on your own computer

<sub>**English** · [Tiếng Việt](vi/no-server.md) · [简体中文](zh-CN/no-server.md) · [日本語](ja/no-server.md) · [한국어](ko/no-server.md) · [Español](es/no-server.md) · [Português (Brasil)](pt-BR/no-server.md) · [Deutsch](de/no-server.md) · [Français](fr/no-server.md)</sub>

The most durable way to run Afar. Your computer is its own relay: no Afar server, no Cloudflare account, no server of yours, nothing installed on the phone. It needs one free Tailscale account and Tailscale on the computer, and a few minutes once. After that it starts by itself at each login.

How it works: `afar-core relay serve` (the same relay API as Afar's shared relay, [core/README.md](../core/README.md#home-relay)) runs in the background on `127.0.0.1:8788`. [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) gives it a fixed public address, `https://<machine>.<tailnet>.ts.net`, with a valid certificate, so the phone app reaches it from anywhere as it reaches any https site. Afar then moves your paired phones there with no new scan. Messages stay end-to-end encrypted as on every relay. It is also the fastest way without the helper's socket: Afar reads its own relay on `127.0.0.1`, with a poll the relay holds until a phone's message arrives, and sends there too, so nothing waits on a timer and nothing goes out through Funnel and back.

What it needs:

- A free [Tailscale account](https://login.tailscale.com/start) and Tailscale on this computer only. Nothing on the phone: no Tailscale app, no VPN.
- The computer awake, as with every option: your sessions run on it.
- Claude Code with Afar ([getting started](getting-started.md#1-install)).

No Tailscale app? Afar can publish the relay with a Tailscale node built into it: you sign in once in your browser and install nothing. Picking **On this computer, no server** uses it when the app is missing. See [no-server-embedded.md](dev/no-server-embedded.md).

## Steps for a person

### 1. Install Tailscale (one command)

| OS | Command | Then sign in |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e` ([Tailscale on Windows](https://tailscale.com/kb/1022/install-windows)) | Click the Tailscale icon in the taskbar, choose **Log in**, sign in in the browser |
| macOS | `brew install tailscale && sudo brew services start tailscale` ([Tailscale's Homebrew route](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | `sudo tailscale up --operator=$USER`, sign in in the browser it opens |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh` ([Tailscale on Linux](https://tailscale.com/kb/1031/install-linux)) | `sudo tailscale up --operator=$USER`, sign in in the browser it opens |

On a Mac, Tailscale's [variants table](https://tailscale.com/kb/1065/macos-variants) lists Funnel only for the open-source `tailscaled` that Homebrew installs, not the App Store or standalone app; Tailscale calls that variant less tested. If you already use the Tailscale app and its Funnel works, Afar uses it as it is. `--operator=$USER` lets your user publish a port without `sudo` ([CLI reference](https://tailscale.com/kb/1080/cli)).

### 2. Let Afar do the rest

In Claude Code type `/afar relay` (or press **Make it unlimited** on the Relay row in the `/afar` pane, **Change** once you use a relay of your own, or ask Claude to run Afar's relay on this computer) and choose **On this computer, no server (Tailscale Funnel)**. No phone paired yet? The first `/afar` asks how your phone should reach this computer before its QR code: choose the same there; where it can work it is the recommended way, and that press is the yes. In `/afar relay`, say yes once. Afar:

1. checks Tailscale is signed in and reads this computer's address; if Tailscale is missing, signed out or stopped, it shows the one step (install, or sign in or connect from the Tailscale icon) and goes on by itself once Tailscale is connected,
2. copies its helper to a private folder and starts the relay there, set to start again at each login: a scheduled task on Windows (it runs outside Claude Desktop, so it outlives Claude Code), a LaunchAgent on macOS, a systemd user service with lingering on Linux (so it also starts at boot, before anyone logs in),
3. runs `tailscale funnel --bg 8788`, which stays on across restarts,
4. waits for the public address to answer, then moves your phones there. They switch the next time Afar opens on them.

### 3. Approve Funnel once

The first time, Tailscale may print a link to turn Funnel on for your tailnet. Afar shows it. Open it and approve it (this is the only click in Tailscale's admin console; it also turns on HTTPS certificates for your tailnet). Afar asks Funnel again every few seconds and goes on by itself once it is on. A new certificate can take a minute.

Chose it on the first `/afar`? The QR code shows as soon as the relay answers, and the phone pairs straight on it. Set it up with `/afar relay` before pairing? Type `/afar` and scan the QR code: the phone pairs straight on your own relay.

## Let your AI do it

Paste this into Claude Code (or any agent with a shell: Codex, Cursor). It names the steps only you can do.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

The steps that need you: signing in to Tailscale, approving Funnel once, saying yes to Afar's question, and scanning the QR code if no phone is paired yet.

## Updates

The relay's service runs copies of `afar-core` and, with the built-in node, `afar-net` from the relay's own folder, so a newer download never fights the running program. When Afar updates, the first Claude Code session that starts compares each copy with the program Afar runs now (its pinned release, or the one `AFAR_CORE_BIN` or `AFAR_NET_BIN` names). If they differ, it replaces the copy and starts the service again, keeping the rooms in `data`, and says so in the transcript: "Updated the relay on this computer to afar-core <version>." `/afar doctor` shows the last update on its **Relay update** line. It runs in the background and never holds a session's turn, and a hot reload of Afar starts none.

- **One session at a time.** Sessions that start together leave it to one of them, which holds a lease in Afar's store and renews it while it waits; a session that dies mid-update is taken over five minutes later.
- **Once per program.** Each program is tried once. A copy that could not be replaced starts again as it was, and Afar tries again only when the program changes (its next update, or a rebuild at the `AFAR_CORE_BIN` path); `/afar relay` sets it up again at once.
- **Only when it cuts nothing short.** A restart costs open phones a few seconds of reconnecting and interrupts nothing on the computer, so it waits until no session's main turn is running (streaming to the phones) and no decision or question is pending. Background agents and background commands do not hold it. If that moment never comes within 30 minutes, it goes at the next moment with no decision or question pending. Open phones first say "Afar is updating the relay on your computer; back in a few seconds", then it stops the relay, copies the new program in (on Windows, again for a few seconds while the stopped program lets go of its file) and starts it. If the session ends first, a later one does it.
- **Now, from this computer.** While a newer relay waits, `/afar doctor` says so on its **Relay update** line. `/afar relay update`, typed at this computer, updates it at once without waiting, still one session at a time; a program that failed before is tried again. A phone, a plugin or Claude cannot run it. Run it once after the update that raised the relay's priority (above normal on Windows, a standard launch agent on macOS), so the relay restarts with it ([updating](updating.md#one-step-after-this-update-the-relay-on-this-computer)).
- **A short gap, then a check.** Afar checks the relay on its local port and at its public address. Back within about a minute, it says one line; otherwise it says phones are reconnecting and a second line once they can. Still down after four minutes, the line says what is wrong and how to fix it, on `/afar doctor` too.
- **Programs Afar does not check.** A program `AFAR_CORE_BIN` or `AFAR_NET_BIN` names runs without a question only from the same path the setup accepted; a rebuild there needs no new yes, since changing that file already takes the account (each copy's SHA-256 is kept as information). A new path is asked about on this computer (a phone shows the question but cannot answer it), once; after a no, or in the background keep-on host where nobody can answer, the relay keeps its copy and `/afar doctor` says why.
- **Only Afar's own service.** Nothing happens unless Afar set this relay up here and its service files are where Afar wrote them. A relay in Docker is never touched.

## Your own domain: the app loads from your computer

With the relay on this computer, the phone app loads from your own address too: the QR opens `https://<machine>.<tailnet>.ts.net/`, served by the same helper as the relay, so nothing depends on Afar's hosted app. There is nothing to turn on.

1. Set the relay up as above (or it already runs).
2. Type `/afar` and pick **New code** if a QR is showing. Under the QR the pane says "The app now loads from your own address: `<machine>.<tailnet>.ts.net`".
3. Scan it with the phone camera and pair as usual. On an iPhone, add Afar to the Home Screen from that address (Share, then Add to Home Screen) for notifications.

Phones paired before, from Afar's hosted app, moved here by themselves and keep working as they are. Adding Afar from your own address is optional: open the address on the phone, add it to the Home Screen, and pair with a new code; then remove the old entry under Devices in `/afar`.

Troubleshooting:

- **The QR still opens `afar-app.afarhq.workers.dev`.** The helper running the relay is from before this change. Open a new Claude Code session: Afar brings the relay here up to date by itself (see Updates), or set the relay up again with `/afar relay`. `AFAR_APP_ORIGIN`, when set, also wins.
- **The page opens but says it cannot reach the relay.** Check the address answers from outside: `curl https://<machine>.<tailnet>.ts.net/v1/info` should show `"app"`. If Funnel is off, `/afar relay` shows the link that turns it on.
- **A blank page or a certificate warning right after setup.** A new Funnel certificate can take a minute; reload.
- **You later move to another relay.** Phones installed from this address keep working while this computer serves it; once the relay here is turned off, they run the copy they kept, without updates, until they pair again from the new address.

## Limits, honestly

- **The computer must be on and awake.** As with every option, a sleeping computer cannot run sessions or answer the phone. Decisions wait on the computer until it wakes.
- **Funnel's terms.** Funnel is available on every Tailscale plan, including the free Personal plan, which Tailscale offers for non-commercial use ([pricing](https://tailscale.com/pricing)). Traffic over Funnel "is subject to non-configurable bandwidth limits" ([Funnel](https://tailscale.com/kb/1223/funnel)); Tailscale publishes no number. Afar's traffic is small: encrypted text, a few MB per watched hour. Funnel works only over TLS, on ports 443, 8443 or 10000.
- **Teams.** Tailscale's free plan is for personal use. A team or a company needs a paid Tailscale plan, or another relay: their own Cloudflare account or a server ([deploy.md](deploy.md#your-own-relay)).
- **The address is public.** Funnel's certificate puts `<machine>.<tailnet>.ts.net` in public certificate transparency logs ([HTTPS in Tailscale](https://tailscale.com/kb/1153/enabling-https)). The relay holds only ciphertext and token hashes, and makes rooms only for programs on this computer, which read the secret it keeps in its data folder (requests that come through Funnel or any other front end cannot), so a stranger who finds the address can store nothing there.
- **One relay per computer.** It serves this computer's phones. Another computer of yours runs its own.
- **No TURN.** The relay hands out no TURN credentials; everything goes through the relay as on the shared one.

## Turning it off

Type `/afar relay off`, or ask Claude to turn off Afar's relay on this computer (the `net_setup` tool with `way: "off"`, which asks you first). It refuses while your phones use the relay. Otherwise it removes what starts the relay and Afar's built-in Tailscale node at login, stops both, takes down only the Funnel mapping Afar made, and asks whether to sign the built-in node out of Tailscale. The rooms stay in `~/.claude/afar-relay/data` until you delete that folder.

Moving your phones to another relay (`/afar relay` then **Go back to the shared relay**, `/afar relay reset`, or any other relay) turns it off by itself: at once when no phone has to read the move, otherwise once each phone has opened Afar and switched, 7 days at most. A phone not opened by then pairs again. `/afar relay off` does not wait.

By hand, once your phones use another relay (`dir` is `afar-relay` in Claude Code's config folder, `~/.claude` unless `CLAUDE_CONFIG_DIR` is set):

**Windows (PowerShell).** Stopping a task leaves the program it started running, so the processes are ended too:

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** `launchctl bootout` alone leaves the LaunchAgent's file, and the relay comes back at the next login:

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux (systemd user units):**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

Setting the relay up turned on lingering (`loginctl enable-linger`) unless it was on already, so your services run while you are logged out. Turn it off with `loginctl disable-linger "$USER"` unless you had it on before or something else of yours needs it; Afar's own keep-on (`afar-host.service`) does.

**Funnel, with the Tailscale app.** `tailscale serve status` shows Afar's mapping as `https://<machine>.<tailnet>.ts.net` proxying to `http://127.0.0.1:8788`. Remove only that one, the counterpart of the `tailscale funnel --bg 8788` Afar ran:

```sh
tailscale funnel --https=443 off
```

Not `tailscale funnel reset`: it also clears every other Serve and Funnel setting of this computer ([CLI](https://tailscale.com/kb/1311/tailscale-funnel)). With the built-in node there is nothing to remove: stopping it ends its Funnel.

**Signing the built-in node out** (optional; setting it up again then takes a new sign-in): run `afar-net logout --state <dir>/net` from the relay's folder after the steps above, as [no-server-embedded.md](dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell) shows. It refuses while the node still runs.
