# No server at all, with the Tailscale node built into Afar

Afar's relay can run on your own computer, so no server, no Cloudflare account and no shared relay sit between your phone and your sessions. To reach it from anywhere, the relay needs a stable public https address. Tailscale Funnel gives one, `https://<name>.<tailnet>.ts.net`, for free. You do not need the Tailscale app for it: Afar carries a small Tailscale node of its own, `afar-net`, that signs in once in your browser and publishes the relay.

The phone pairs with that address like with any relay. Messages stay end-to-end encrypted between the phone and the computer: Tailscale's Funnel servers pass encrypted TLS through to your computer and cannot read it, and the relay itself only ever sees ciphertext.

If the Tailscale app is already installed and signed in on this computer, Afar can publish with it instead ([no-server.md](../no-server.md)). The question offers both.

## For people: three steps

1. **Pick the option.** Type `/afar relay` and choose **On this computer, no server**, then say yes. Or ask Claude: "Make Afar work without any server."
2. **Sign in once.** The Afar pane shows a Tailscale page as a link and a QR code. Open it, sign in with a Google, Microsoft, GitHub or Apple account, among others (a free Tailscale account is fine), and connect the device. If Tailscale then shows a page to turn on HTTPS and Funnel for your tailnet, click to approve it. That happens once per tailnet. Afar continues by itself.
3. **Scan.** Phones already paired move to your relay by themselves, with no new scan. A new phone scans the QR code from `/afar` as usual.

From then on Afar starts the relay and its Tailscale node again each time you log in. Your computer has to be on and awake for the phone to reach it.

### Good to know

- **Cost.** Tailscale's Personal plan is free (up to 6 users, for personal, non-commercial use). A team or a company needs a paid Tailscale plan, or another relay: its own Cloudflare account or a server ([deploy.md](../deploy.md#your-own-relay)). Funnel is part of every plan. Its traffic has bandwidth limits you cannot change; Afar's messages are small.
- **The one-time admin toggles.** Funnel needs MagicDNS (on by default for tailnets made since October 20, 2022), HTTPS certificates (off by default) and the `funnel` attribute in the tailnet policy (off by default). The page Afar shows in step 2 turns on the last two in one click. If you are not an admin of the tailnet, ask one to approve it, or to approve the new "afar" machine when the tailnet asks admins to approve devices.
- **Your machine name is public.** HTTPS certificates are logged publicly, so the machine name ("afar", or "afar-1" when one exists) and your tailnet's name (such as `tail1234.ts.net`) appear in those logs. Afar never uses your computer's own name for it.
- **Signing in again.** Tailscale asks every device to sign in again after a while, 180 days by default. Afar warns in the Claude Code transcript from a month before, when a session starts, and once the day has come it gives the new sign-in page there; until you sign in again the relay does not answer. `net_status` (ask Claude "is Afar's no-server mode OK?") gives the date and the page too. To stop it for good, open [the Machines page](https://login.tailscale.com/admin/machines), open the menu on the "afar" machine and choose **Disable key expiry**.
- **The first address can take a few minutes.** A new `ts.net` name can take up to 10 minutes to reach every DNS server. Afar waits for it before it moves your phones.
- **Firewall.** The first time it runs, Windows may ask whether `afar-net` may communicate on networks, and macOS may ask whether it may accept incoming connections. Either answer works. Allowing it lets Tailscale connect directly, which is a little faster. Declining keeps Funnel working through Tailscale's relay servers, because every connection starts from your computer: the node needs no open port. See [Firewall](#firewall).
- **Privacy.** `afar-net` is built without Tailscale's log upload, so it sends no logs anywhere. Its keys live in Afar's own folder, never in the Tailscale app's.
- **Turning it off.** Type `/afar relay off`, or ask Claude "turn off Afar's relay on this computer", once your phones use another relay. That stops the relay and the node, removes what starts them at login, and asks whether to sign the node out of Tailscale and remove its keys. Moving your phones to another relay with `/afar relay` turns it off by itself once each phone has switched (7 days at most). By hand: see the commands below and [no-server.md](../no-server.md#turning-it-off).

## For AI agents

### With the Afar mod loaded (Claude Code 2.1.328 or newer)

| The person says | Call | What happens |
| --- | --- | --- |
| "Make Afar work without any server", "no Cloudflare, no shared relay", "the most stable connection" | `net_setup` | Asks the person, starts the relay and the built-in node, and answers once the Afar pane shows the Tailscale sign-in page as a link and a QR code. The answer never carries that page's address: whoever opens it first owns the node, so it stays with the person. Tell them to open it in the pane and sign in. Never sign in for them. Afar moves the phones by itself once the address answers. The page that turns on HTTPS and Funnel, which only a tailnet admin can use, is given by address. |
| "Is it working?", "when do I have to sign in again?" | `net_status` | The node's state, its public address, a page still waiting for the person, the key expiry date, and which relay the phones use. Changes nothing. |
| "Use my Tailscale app" | `net_setup` with `way: "app"` | The same, published with the Tailscale app on this computer. |
| "Turn it off" | `net_setup` with `way: "off"` | Refuses while the phones still use its address; otherwise asks (No first), stops the relay and the node, removes what starts them at login and takes down only Afar's own Funnel mapping. It signs the node out only when the person picks **Turn it off and sign out**. |

`relay_setup_here` and `/afar relay` run the same setup; with no Tailscale app on the computer they use the built-in node.

### Without the mod (Codex, Cursor, a shell)

Everything lives in the relay's folder, `afar-relay` in Claude Code's config folder: `~/.claude/afar-relay` on macOS and Linux, `%USERPROFILE%\.claude\afar-relay` on Windows (under `CLAUDE_CONFIG_DIR` instead when that is set). The node's keys are in its `net` subfolder. Set it up from Claude Code (`/afar relay`); these commands check, stop, start and sign out what it set up.

**Windows (PowerShell)**

Stopping the task ends only the PowerShell loop it runs; `afar-net.exe` keeps running, and `logout` refuses while it does. So each stop also ends the process, found by its path in the relay's folder:

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
& "$dir\afar-net.exe" status --state "$dir\net"
# Stop it.
Stop-ScheduledTask -TaskName 'Afar net'
$node = Get-Process afar-net -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" }
$node | Stop-Process -Force; $node | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue
Remove-Item "$dir\net.pid" -ErrorAction SilentlyContinue
# Start it again.
Start-ScheduledTask -TaskName 'Afar net'
# Sign out and remove the keys: stop it as above first, then
& "$dir\afar-net.exe" logout --state "$dir\net"
# Remove what starts it at login.
Unregister-ScheduledTask -TaskName 'Afar net' -Confirm:$false
```

**macOS**

```sh
dir="$HOME/.claude/afar-relay"
"$dir/afar-net" status --state "$dir/net"
launchctl bootout "gui/$(id -u)/dev.afar.net"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/dev.afar.net.plist"
# Sign out and remove the keys: stop it and wait until it has exited (logout refuses while it runs).
launchctl bootout "gui/$(id -u)/dev.afar.net"
while pgrep -f "$dir/afar-net up" >/dev/null; do sleep 1; done
"$dir/afar-net" logout --state "$dir/net"
# Remove what starts it at login.
rm "$HOME/Library/LaunchAgents/dev.afar.net.plist"
```

**Linux (systemd user unit)**

```sh
dir="$HOME/.claude/afar-relay"
"$dir/afar-net" status --state "$dir/net"
systemctl --user stop afar-net.service
systemctl --user start afar-net.service
# Sign out and remove the keys: stop it first (systemctl waits until it has exited).
systemctl --user stop afar-net.service; "$dir/afar-net" logout --state "$dir/net"
# Remove what starts it at boot.
systemctl --user disable --now afar-net.service; rm "$HOME/.config/systemd/user/afar-net.service"
```

### The `afar-net` command

```text
afar-net up --relay 127.0.0.1:<port> --state <dir> [--hostname afar] [--verbose]
afar-net status --state <dir>
afar-net logout --state <dir>
afar-net version
```

Every line it prints on stdout is one JSON object with a `state`:

| State | Fields | Meaning, and what to do |
| --- | --- | --- |
| `starting` | `text`, `error` | Connecting to Tailscale, or getting the HTTPS certificate. Wait. |
| `needs-login` | `url` | The person opens `url` and signs in. Shown again with a new page after the key expires. |
| `needs-approval` | `url` | The tailnet asks an admin to approve new devices; `url` is the Machines page. |
| `needs-funnel` | `url`, `text` | HTTPS or Funnel is off for the tailnet. `url` is Tailscale's one-click page (the one `tailscale funnel` prints); `text` is Tailscale's own words. |
| `ready` | `url`, `keyExpiry` | The relay answers at `url`. `keyExpiry` (RFC 3339) is when the node must sign in again; absent when expiry is off. |
| `error` | `error` | Something failed; `up` keeps trying unless it exits with code 1. |
| `stopped` | `url` | `status` only: no `up` holds the folder; `url` is the address it last had. |
| `logged-out` | | No keys in the folder. |

`status` also says `running`. `up` refuses to start while another `up` holds the same folder, and `logout` refuses while one runs: each holds an OS lock on `afar-net.lock` in the folder, which the OS frees when the process ends. `logout` removes what Tailscale's node wrote in the folder (its keys, certificates, network map cache and Tailnet Lock state) and nothing else. `--relay` takes a loopback address only, so Funnel can never publish anything but the relay on this computer.

## How it works

`afar-net` is a small Go program built on Tailscale's [`tsnet`](https://pkg.go.dev/tailscale.com/tsnet) library (BSD-3-Clause, the license of the [Tailscale repository](https://github.com/tailscale/tailscale/blob/main/LICENSE)). It runs a userspace Tailscale node, with no TUN device and no administrator rights. `afar-net up`:

1. starts the node with its keys in the state folder and reports the sign-in page while it needs one;
2. once signed in, checks the node may use Funnel on port 443 (the `https` and `funnel` capabilities, the allowed ports, a certificate name). If not, it asks Tailscale how to turn it on (the same question `tailscale funnel` asks) and reports Tailscale's one-click page;
3. gets the HTTPS certificate, opens Funnel on 443 with `ListenFunnel`, and reverse-proxies every request, WebSocket upgrades included, to the relay on `127.0.0.1`. It adds `X-Forwarded-For`, `X-Forwarded-Host` and `X-Forwarded-Proto`, so the relay treats nothing from Funnel as local: rooms are made only straight through the loopback port;
4. keeps reading the node, and reads it again as soon as the node's notices on its IPN bus say its state or its own record changed: a key that expires sends it back to `needs-login` with a new page, and Funnel stays open across the new sign-in. Funnel serves only the name it was opened for, so when the node's name changes (the machine renamed in the admin console, or signed in again to another account), `up` gets the certificate for the new name, closes Funnel and opens it again for that name, and only then reports `ready` with the new `url`.

At most 64 connections from Funnel reach the relay at once, idle ones and open WebSockets included; one more request is answered `relay-unreachable` at once. The relay serves 256, so the computer's own connection always gets through. `up` closes an unused connection to the relay after 30 seconds and gives up on an answer after a minute (the relay holds a poll 25 seconds at most).

Funnel takes ports 443, 8443 and 10000; Afar uses 443. The release workflow builds `afar-net` for the six targets afar-core is built for (Windows, macOS and Linux, x86_64 and aarch64; about 21 to 23 MB each), with `CGO_ENABLED=0`, `-trimpath`, `-ldflags "-s -w"` and the `ts_omit_logtail` tag, and publishes them in the same `core-v<version>` release with their SHA-256 in `SHA256SUMS`, beside `THIRD_PARTY_NOTICES-afar-net.txt`, the licences of Go and of every module `afar-net` links (`go run ./notices` in `net/` writes it). The mod downloads `afar-net` only when the person picks this option and checks it against the SHA-256 it pins before every run, as it does for afar-core.

### Firewall

The node opens UDP sockets on all interfaces for WireGuard (random ports) and connects out to Tailscale's coordination server over TCP 80 and 443. Tailscale [needs no inbound ports](https://tailscale.com/kb/1082/firewall-ports): when UDP cannot get through, it uses its DERP relay servers over outbound TCP 443. Funnel visitors reach Tailscale's Funnel servers, which forward the encrypted connection to the node over the tailnet. So if the person declines the Windows Firewall prompt (Windows then blocks inbound connections to `afar-net` on that network), the node still reaches Tailscale through its own outbound connections and Funnel keeps working, at worst relayed through DERP. On Linux, the node observed on a test machine held UDP sockets on `0.0.0.0` and `[::]` and one outbound TCP connection to the coordination server, and reached the sign-in step with no inbound rule.

Sources: [Tailscale Funnel](https://tailscale.com/kb/1223/funnel), [Enabling HTTPS](https://tailscale.com/kb/1153/enabling-https), [Key expiry](https://tailscale.com/kb/1028/key-expiry), [Firewall ports](https://tailscale.com/kb/1082/firewall-ports), [Pricing](https://tailscale.com/pricing), [tsnet](https://pkg.go.dev/tailscale.com/tsnet).
