# Claude Code on a server, from your browser

<sub>**English** · [Tiếng Việt](vi/server.md) · [简体中文](zh-CN/server.md) · [日本語](ja/server.md) · [한국어](ko/server.md) · [Español](es/server.md) · [Português (Brasil)](pt-BR/server.md) · [Deutsch](de/server.md) · [Français](fr/server.md)</sub>

Each person gets their own Linux server and their own Claude account, signed in on that server with Claude Code's own sign-in. Afar gives them a Claude Desktop-like way to use Claude Code there from a browser or phone, with no terminal work after the first setup. Sessions run on the server, so they keep working while the laptop is closed.

Accounts: each person uses their own Claude account on their own server. Don't share logins. Afar never sees, stores or passes on a Claude sign-in code, token or password, and never changes Claude Code itself.

Claude Desktop can also reach a server through its SSH environments. Afar's browser approach helps when you want no app to install, any OS (a Chromebook, a locked-down laptop), a phone, and sessions that keep running while the laptop sleeps.

## Quick way: an SSH session in tmux

If you already use Claude Code on a server over SSH, you need nothing more than the plugin. Run Claude Code inside `tmux` so the session outlives the SSH window:

```sh
tmux new -s afar
claude
```

Install Afar there ([getting started](getting-started.md)), type `/afar` and scan the QR code shown in the terminal, or use `/afar pair link` and open the link in a browser. Close the SSH window: the session keeps running and your phone keeps control. Come back with `tmux attach -t afar`.

For a server that someone uses only from a browser, with Claude Code kept running through logout and reboot, use the setup below.

## For the admin

1. Create the server: Ubuntu 22.04 or 24.04, or Debian 12, with a user account for the person (not root). 2 GB of memory is enough for a few sessions at once.
2. Sign in to it over SSH as that person, or from your own account run `sudo -iu <their user>`. Then run one command:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
     echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   That takes the script from release `v0.1.0` and checks it before running it. To try the newest script instead, take it from `main`:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   With your team's own relay, add `--relay https://relay.example.com` ([below](#many-servers-one-relay)).

   It is safe to run again: a second run checks each step and repairs only what is missing. It:
   1. installs `curl` and `tmux` with apt where they are missing (asks for your sudo password if needed);
   2. installs Claude Code with Anthropic's own installer (`https://claude.ai/install.sh`);
   3. installs the Afar plugin from its marketplace (`nk-batman21/afar`); Afar's helper comes with it, checked against the version the plugin pins, the first time a browser connects;
   4. keeps a background Claude Code running for Afar as the systemd user service `afar-host.service`, the same one `/afar keep-on` makes, with lingering on so it starts at boot and stays after logout. Without systemd it starts it now and adds an `@reboot` line to the person's crontab;
   5. checks the person is signed in to Claude Code, and if not, starts `claude` so they sign in once with their own account (see below);
   6. prints a one-time pairing link.
3. Send the link to the person over a private channel (a direct message, not a shared channel). It works once, within 10 minutes. If it expires, run `sh afar-server.sh pair-link` for a new one, in a terminal: over SSH without one (`ssh` with no `-t`), setup says so instead of printing a link, and `pair-link` refuses.

Setting up many servers: run the same command on each, as each person's user (next section). Only the sign-in needs the person.

## Many servers, one relay

A team can point every server at one Afar relay on its own domain ([run your own relay](deploy.md#your-own-relay)), for example `https://relay.example.com`. Pass it to setup:

```sh
sh afar-server.sh --relay https://relay.example.com
```

(or set `AFAR_RELAY_URL` instead of the flag). A relay on your internal network may use plain http, for example `--relay http://10.0.0.5:8787`: sessions and pairing stay end-to-end encrypted, but the relay's access key crosses that network in the clear, so use it only on a network you trust. If your relay has an access key (`RELAY_ACCESS_KEY`, [deploy.md](deploy.md#keep-a-team-relay-to-yourselves-the-access-key)), give that too. Both relays, the Worker and `afar-core relay serve`, check it in one place only: creating a room (`POST /v1/rooms` with `Authorization: Bearer <key>`), and `/v1/info` then says `"keyRequired": true`. A missing key is refused as `relay-key-required`, a wrong one as `relay-key-wrong`, and an address that keeps sending wrong keys is limited per hour. Nothing else needs the key: pairing, phones joining and every later call use the room's own tokens, and rooms made before the key was set keep working. So the key stops strangers from starting to use your relay; it does not stop a computer that already has a room there. To give it: put it in a file only you can read and pass `--relay-key-file <file>`, or set `AFAR_RELAY_KEY=<key>` in your shell first. (`--relay-key <key>` works too, but other users of the server can see a command line in the process list.) Setup refuses a key with a line break or another control character. It puts the key only into the background service's environment, in a unit file only that user can read (where there is no systemd, in `~/.claude/afar-host/host.env`, also readable only by that user, never in the crontab); it never prints it, never passes it on a command line, and it never goes into a pairing link. Sessions the background Claude Code opens from the browser start without it in their environment, so Claude's Bash tool there does not see it; Afar keeps it in its own store beside the room's token. Setup checks the address is https, or plain `http://` to a host only a private network reaches (loopback; IPv4 10/8, 172.16/12, 192.168/16, 100.64/10 or 169.254/16; IPv6 fc00::/7 or fe80::/10; a single-label name, or a name ending in .local, .lan, .internal, .intranet, .corp, .home.arpa or .localhost), and that `<relay>/v1/info` answers as an Afar relay, and stops with one line saying which check failed before it installs Claude Code or sets up the service. The server then uses that relay from the start: nothing asks, nothing moves from the shared relay, and where the relay serves the app, the pairing link opens the app on that domain. A later run without `--relay` keeps the relay and key it set. `/afar keep-on` rewrites the same service from a session's own environment, so run it only where that session has the same `AFAR_RELAY_URL` and `AFAR_RELAY_KEY`, or run this script again afterwards.

From your own machine, for a list of servers and their users:

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

The key goes over SSH's own encrypted input into a file only that user can read, so it is never on a command line on either machine.

Each run ends with that server's pairing link, to send to its person. Where nobody is at a terminal (`ssh` without `-t`), setup prints the sign-in step instead of starting it and makes no link; the person signs in later with `claude`, and `sh afar-server.sh pair-link`, run in a terminal, makes a fresh link.

## Office relay inside, Tailscale outside

One server, reachable two ways at once: devices in the office use the company relay at a private address, and people outside reach the same server through Tailscale Funnel at `https://<name>.<tailnet>.ts.net`, with no VPN. You can publish under one or several Tailscale accounts; each is an identity with its own address. Every way in reaches the same sessions, and a device that knows several ways switches to the next one within a few seconds when its way stops answering ([relay-paths.md](dev/relay-paths.md)).

1. Put the company relay's access key in a file only you can read, then run setup with the relay and one `--tailscale` per account, in a terminal (`ssh -t`):

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. Setup prints one Tailscale sign-in page per identity. Open each yourself and sign in to the account it is for (a free account works); whoever opens it first owns that node, so never send these pages to anyone. If Tailscale asks, turn on HTTPS and Funnel with the one click it offers. Afar goes on by itself, and each address becomes a way in for every paired device.
3. Check where each identity stands, and show a sign-in page again:

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. Make a pairing link for each device, one device per link:

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   A device paired through any way learns the others, so an office laptop keeps working from home.
5. Another relay later, with nobody in a session: `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`, `path remove <address>`, `path list`. In a session: `/afar relay add <address>`, or **Add a path** on the pane's Relay row.

Running it again changes nothing that works. Names are lowercase letters, digits and hyphens; a name is public (it is in the address and in public certificate logs), so never use a person's or the server's own name. Each identity runs as its own systemd user service, `afar-net.service` for the first and `afar-net-<name>.service` for the others, all publishing one relay on the server's loopback port; `/afar doctor` lists them with their addresses and key expiry.

## Install from a source checkout

When a server cannot reach GitHub, or you want to run your own build, build the pieces once and copy them over:

- `afar-src.tar.gz`: the source, `git archive --format=tar.gz -o afar-src.tar.gz HEAD` (it holds the built `plugin/hooks/register.js`).
- `afar-core` for Linux, with the phone app and the extension inside: `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build`, then `cargo build --release -p afar-core --target x86_64-unknown-linux-musl` (or `cargo zigbuild`, as the release does).
- `afar-net` for Linux: in `net/`, `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`

On each server, as the person who will use it, keep them in a folder of that user's that nobody else can write, then run setup from the extracted source:

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>` (or `AFAR_SERVER_MARKETPLACE`) installs the plugin from a folder holding `.claude-plugin/marketplace.json`. Claude Code reads the plugin from that folder in place, so leave it there; to update, extract a newer tarball over it, or into a new folder and run setup again with that folder. `owner/repo` works too, where the server can reach it.
- `--core-bin <path>` and `--net-bin <path>` (or `AFAR_CORE_BIN` and `AFAR_NET_BIN`) give the background Claude Code Afar's helper and Tailscale node by full path. Setup refuses a path that is not a program this user can run, or one that others could change or replace. Neither has a pin to check it, so on a computer with a screen Afar runs a helper `AFAR_CORE_BIN` names only after the person presses **Use it** in the Afar pane. A server has no pane: `--core-bin` on the setup's command line is that yes. Setup asks the background Claude Code to record it, through its private folder (`~/.claude/afar-host/links`, as `pair-link` does); it records it only for the path its own service names, then setup restarts it once so it uses the helper at once. A path that only comes from the environment goes into the service but is never accepted. The `--tailscale` identities and the relay they publish on the server run the programs these name.
- A run without these flags keeps the paths the service already names. `/afar keep-on` rewrites the service from a session's own environment and drops them, so on such a server run this script again instead.

## For the person using it

1. **Sign in once.** If the admin's setup asks you to, run `claude` on the server (the admin can open the SSH session for you), follow its first screens, sign in with your own Claude account, then type `/exit`. This is Claude Code's own sign-in; Afar takes no part in it. If you only need to sign in again later: `claude auth login`.
2. **Open the link** in the browser you will use (Chrome, Edge, Safari or Firefox). Check it names your server and the key the admin's setup printed, give this browser a name, and press **Pair this browser**.
3. **Use it.** Press **New session**, pick a project folder (or make one), and type. Claude Code asks before it runs commands or edits files, and those questions show in the browser. Close the laptop whenever you like: sessions keep running on the server, and you pick up where you left off from any paired browser or phone.

To use your phone too, ask the admin for another link and open it on the phone: each link pairs one browser or phone.

## Removing a browser

In the browser app, open Settings, **Devices paired with** your server, and remove the one you no longer use; one paired by link says **Paired by link** there, as `/afar` on the server does. The admin can also run `claude` on the server, then `/afar`, Devices.

## How the link is kept safe

- **It is the secret.** Whoever opens it first, within its time, pairs a browser that can use Claude Code on that server. That is why it goes only over a private channel and the server needs no code typed.
- **Single use.** The relay takes one hello for it and the server ends the pairing after the first browser, so a second open fails as already used. If that happens to the person, the link leaked: remove the unknown browser (above) and ask for a new link.
- **Short life.** 10 minutes, then it is gone from the relay and the server. A relay older than the link feature allows 5 minutes; the link then says 4.
- **Rate limits.** At most two links open at once on a server, and three pairing tickets of any kind per server on the relay; the relay also limits pairing attempts by address.
- **Nothing happens on open.** A chat app's link preview or a security scanner that loads the page sends nothing: the browser shows the server's name, key and relay first and pairs only when the person presses the button. The secret stays in the link's `#` part, which browsers never send to a server.
- **Only the person's account can ask, and only from a terminal.** `pair-link` writes its request in a folder only that user can open (`~/.claude/afar-host/links`, mode 700); the background Claude Code checks that before answering. It refuses to run without a terminal on its input and output, so a process running as that user with none, Claude's own Bash tool among them, cannot simply run it.
- **No pairing by link goes unseen.** Anything running as the user could still ask the background Claude Code for a link, for example after a prompt injection in a session. So every pairing by link adds a line to `~/.claude/afar-host/paired-by-link.log` on the server, notes it in the session that made the link (`/afar pair link`), and every browser or phone already paired shows "A new device was paired by link: <name>" until it is closed. If you don't know that name, remove it (below).
- Everything after pairing is end-to-end encrypted exactly as with a phone paired by QR ([architecture](dev/architecture.md#crypto-and-pairing)).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| `Afar's background Claude Code did not answer` | `systemctl --user status afar-host` and `journalctl --user -u afar-host -n 50`. Run `sh afar-server.sh` again to repair. |
| The browser says the link expired or was used | Ask for a new one: `sh afar-server.sh pair-link`. If you did not use it yourself, remove the unknown browser. |
| The browser says the key does not match | The link was changed or is for another server. Don't pair; ask the admin for a new link. |
| The server shows offline in the browser | It is off, or the background Claude Code stopped: `systemctl --user restart afar-host`. |
| A new session never starts | The browser says why: Claude Code needs a sign-in (run `claude`, then `/login`), is waiting on its first-run questions (run `claude` and answer them), or is too old (`claude update`). |
| After a reboot nothing answers until someone logs in | Lingering is off: `sudo loginctl enable-linger <user>`. |
| Sessions end after 30 idle minutes | tmux is missing, so sessions run without a terminal: `sudo apt-get install tmux`. |
| `could not start afar-host.service` over `sudo -iu` | That login has no user service manager yet: run `sudo loginctl enable-linger <user>`, then the script again. |

Turning it off: `/afar keep-off` (in a Claude Code session on the server) stops the background Claude Code and removes its service. It does not stop sessions already opened from the browser: the service stops only its own process (`KillMode=process`), so a restart of the host never ends someone's work, and keep-off is often typed in one of those sessions. They keep running in their tmux sessions (`tmux ls` lists them as `afar-...`; end one with `tmux kill-session -t afar-...`), and ones without a window end after 30 idle minutes. Phones and browsers can no longer reach them once the host is off.

Other systems: macOS servers use `/afar keep-on` in a Claude Code session instead of the script (a LaunchAgent that starts at login, not at boot). Other Linux distributions work where `curl` and `tmux` are already installed; the script installs packages with apt only. Without systemd the host is started from cron, and `/afar keep-off` does not remove that line: remove it with `crontab -e`.
