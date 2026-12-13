# Deploying the relay and the phone app

<sub>**English** · [Tiếng Việt](vi/deploy.md) · [简体中文](zh-CN/deploy.md) · [日本語](ja/deploy.md) · [한국어](ko/deploy.md) · [Español](es/deploy.md) · [Português (Brasil)](pt-BR/deploy.md) · [Deutsch](de/deploy.md) · [Français](fr/deploy.md)</sub>

Two pieces go on the internet, both on Cloudflare's free plans: the relay (a Worker with Durable Objects) and the phone app (static files served by a second Worker, its own origin). Nothing else runs anywhere.

The first part is for anyone who wants a relay of their own, by hand or with an AI agent. The rest is the maintainer's runbook for the shared relay and the phone app.

## Your own relay

Afar's shared relay is an experimental quick try: pairing takes a minute and there is nothing to install, but it may be slow or unavailable. It runs on Cloudflare's free plan and everyone shares its day, with a share per computer; past it, live updates on open phones pause while session states, decisions, answers and the phone's own messages still go. **For real use, run a relay of your own.** It costs nothing either, only your computers can use it, and it takes one step.

Two ways need only this computer and a free account, and both are recommended. **On this computer, no server:** the computer is its own relay, published by Tailscale Funnel. It is the most durable way and uses no Cloudflare allowance at all; it needs a free Tailscale account and Tailscale on the computer only, nothing on the phone, and the computer awake as with every option. Steps per OS, Funnel's limits, and a prompt that lets an agent do it: [no-server.md](no-server.md). **Your own free Cloudflare relay:** Afar deploys it to your account in about 2 minutes (below). A server with Docker suits a team or an always-on machine.

### The recommended path: one step from Afar

On a computer with no phone paired yet, the first `/afar` asks this before the QR code ("How should your phone reach this computer?"), with the person's own relays first (the relay on this computer where it can work, else their own Cloudflare relay) and Afar's experimental shared relay last; each way below then runs the same step, and the QR is made on the relay you chose. Once paired, press **Make it unlimited** on the Relay row in the `/afar` pane (after pairing and in the Setup tab), type `/afar relay`, or ask Claude in plain words ("set up my own Afar relay"; Claude calls the mod's `relay_setup` tool). It shows the relay in use and how full its day is, then asks one question. Nothing runs before your yes, and each answer has exactly one next step:

| Answer | What happens |
| --- | --- |
| On this computer, no server (Tailscale Funnel) (always first) | With Tailscale signed in, after your yes Afar starts `afar-core relay serve` here, set to start at each login, publishes it with `tailscale funnel --bg 8788`, and moves your phones to `https://<machine>.<tailnet>.ts.net`. Without Tailscale it shows the one install command for this OS; signed out, how to sign in; Funnel off, the link that turns it on ([no-server.md](no-server.md)). |
| Run my own relay here, reachable through my Tailscale (offered when Docker and a running Tailscale are found) | Afar starts Docker with a private key file, checks that the relay requires the key, then publishes it with Funnel. It checks the https address and remembers its key on this computer. |
| Run my own relay here (Docker found, no Tailscale) | Afar starts the keyed container and remembers the key for its local address. Give it a stable https address as in the [server steps](#your-own-server-or-always-on-computer), then enter that address and its key. |
| My own Cloudflare relay (free, about 2 minutes) | After your yes, Afar does it all (below): Cloudflare opens in your browser to sign in, Afar deploys the relay to your account, sets its access key, checks it and moves your phones. |
| My own server or always-on computer (offered when Docker is not found here) | The steps for the server, then the address (below). |
| An address you already have | Type it under Other. |
| Keep the shared relay | Nothing changes. |

Docker here keeps its key file in `.afar-docker-relay` in your home folder. If another computer needs the key, the container's `dev.afar.key-file` label gives the filename before `.env`. Enter the value after `RELAY_ACCESS_KEY=` when Afar asks for the key on that computer.

Then Afar checks the address answers `GET /v1/info` as an Afar relay that lets the phone app in, and moves your phones: they switch the next time Afar opens on them, with no new scan (how: [architecture.md](dev/architecture.md#self-hosting)). A phone not opened within 7 days pairs again. `/afar relay use <https address>` and `/afar relay reset` (back to the shared relay) do the same without the question. `AFAR_RELAY_URL`, once your phones use its relay, wins over all of this (see below).

### The phone app on your own domain

A relay of your own also serves the phone app, so the QR opens it at the relay's own address (`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, your server's domain, or `https://<machine>.<tailnet>.ts.net`) and nothing depends on Afar's hosted app. It is the same build as the hosted app, deployed in the same step as the relay; there is no setting. How it works: [architecture.md](dev/architecture.md#the-app-on-a-relay-of-your-own).

1. Set up the relay by any way above: Afar's one step, `pnpm deploy:own-relay --access-key`, or the Docker image with its key file.
2. Type `/afar` (or press **New code**). Under the QR the pane says "The app now loads from your own address: <host>".
3. Scan and pair. On an iPhone, add Afar to the Home Screen from that address.

Phones paired before keep the address they were installed from and follow the relay as always; adding Afar from the new address is optional (open it on the phone, add it to the Home Screen, pair with a new code). Every relay Afar sets up afterwards lets those phones in too.

Troubleshooting:

- **The QR still opens the hosted app.** Check `curl <relay>/v1/info` shows `"app"`. Without it: Afar deployed the Cloudflare relay without the app because the helper was not available (it said so in one line; set it up again), the Docker image is older (pull it again), or the relay sits under a path behind a proxy (the app needs the root of an address). `AFAR_APP_ORIGIN` also wins when set.
- **`origin-refused` from the app on a server behind a proxy.** The proxy must pass the original `Host` header, or set `X-Forwarded-Host` (Caddy does both). With nginx add `proxy_set_header Host $host;`.
- **Moving phones to a relay you run by hand fails with "does not let the phone app in".** Set `ALLOWED_APP_ORIGINS` there to the list Afar names (the hosted app and each address phones were paired from, joined by commas) and try again.

### Your own Cloudflare account, set up by Afar

Afar writes the relay it carries (the same Worker as the shared relay, bundled into the plugin's `relay-bundle/` folder with its `wrangler.toml`: the two Durable Objects and their migration, no per-computer share) to the plugin's data folder and runs Wrangler, Cloudflare's tool, there with `npx --yes --ignore-scripts wrangler@4.164.0`: the exact release `relay/package.json` pins, fetched without running any package's install scripts (a deploy needs none of them):

1. `wrangler deploy` under a name of its own, `afar-relay-` and six letters or digits, with the phone app beside the Worker as static assets (written by Afar's helper, so it is the build the helper carries). If Wrangler is not signed in, `wrangler login` opens Cloudflare in your browser; sign in or make a free account, and the deploy runs again. Wrangler keeps its own sign-in; Afar never reads, prints or stores it.
2. With several Cloudflare accounts, Afar asks which one. An account that has never deployed a Worker needs its free `workers.dev` name first: Afar gives the Cloudflare page that picks it, then deploys again.
3. Afar reads the address Wrangler printed, `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, waits for it to answer (a new `workers.dev` name can take a few minutes) and checks its access key. On first setup Afar generates a key, sets the Worker's `RELAY_ACCESS_KEY` secret, and waits for `/v1/info` to report `"keyRequired": true`. Afar then saves the key on this computer and moves your phones. An update keeps the key if the relay requires one and Afar already has it. Existing rooms keep their own tokens.
4. Wrangler's sign-in can manage your whole Cloudflare account and stays on this computer. Afar needs it again only to update the relay, so it ends by saying how to sign Wrangler out: `npx --yes --ignore-scripts wrangler@4.164.0 logout`.

It needs Node 22 or newer. Without it, Afar says so in one line and offers the [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) button (it works once the repository is public) and the Docker path instead. Setting it up again updates the same Worker to the relay this Afar carries.

Cloudflare's free plan allows, per day and reset at 00:00 UTC: 100,000 Worker requests ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)), and for Durable Objects 100,000 requests, 13,000 GB-s of duration, 5 million rows read and 100,000 rows written, with 5 GB stored ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Past a limit, requests fail until the reset; nothing is billed. That whole day is yours: about three times a computer's share of the shared relay. The Workers Paid plan has no daily caps and includes larger monthly amounts (same pages); a server of your own has no Cloudflare limits at all. The relay counts its own day in `DAILY_REQUEST_BUDGET` and warns from 80%.

### Your own server or always-on computer

Two places, two short parts.

**On the server** (any always-on machine with Docker):

1. Make a private key file once, in a directory you control. Keep it for updates.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   Start the relay with that file. It listens on port 8787 of that machine only, keeps its data in a volume and starts again after a reboot:

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   The image is published with each relay release (below); before the first one, build it from a checkout with `docker build -f relay/Dockerfile -t afar-relay .`.

2. Give it an https address that never changes, one of:

   - **Caddy**, with a domain whose DNS points at the server (ports 80 and 443 open; Caddy gets the certificate itself): `caddy reverse-proxy --from relay.example.com --to localhost:8787`. Any other reverse proxy that passes WebSockets through works too.
   - **A named Cloudflare Tunnel** on your own domain (the domain must be on Cloudflare): create a tunnel with a public hostname pointing at `http://localhost:8787` in the dashboard and run the `cloudflared tunnel run --token <token>` command it shows ([create a tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)).
   - **Tailscale Funnel**, a fixed `*.ts.net` name and no domain: `tailscale funnel --bg 8787`. Funnel needs HTTPS and the `funnel` attribute turned on for your tailnet ([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).

   Not a quick tunnel (`cloudflared tunnel --url`, a `trycloudflare.com` address): its address changes every time it starts, so after a restart phones lose the relay ([quick tunnels](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)).

3. Check that `/v1/info` at the https address reports `"keyRequired": true`. Copy the address: `https://relay.example.com`, or `https://<machine>.<tailnet>.ts.net`.

**On the computer with Afar**, open `/afar relay`, type the address under **Other**, and enter the value after `RELAY_ACCESS_KEY=` from the server's `relay.env` when Afar asks. The phones move by themselves.

On your own server Cloudflare's limits do not apply; the image turns the relay's day and the per-computer share off (`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`), so no request waits on the meter. For a team on one server, [afar-core](#team-relay-on-your-own-server) needs less.

### Inside a company network without a domain

A relay on an internal server at `http://<private-ip>:<port>`, with no domain and no certificate, works for a pilot: the work servers point at it and phones and laptops on the network open the app it serves. Messages stay end-to-end encrypted, but the page itself is not protected, and notifications, install, the in-app camera scan, the passkey lock and offline use need https. Steps, the exact list of private addresses Afar takes on plain http, and the way to https: [private-network.md](private-network.md).

### Keep a team relay to yourselves: the access key

Every relay of your own needs a key for room creation. Phones use their pairing tickets and room tokens. Rooms made before a key was set keep working.

- **On this computer with Tailscale Funnel**, Afar creates a local secret. Only a program that presents it directly to the loopback port can make a room. Forwarded requests through Funnel are refused.
- **On your Cloudflare account**, Afar sets and remembers the Worker's secret during setup. When deploying from a clone yourself, use `pnpm deploy:own-relay --access-key` for the first deploy. It prints the key once in your terminal. For a Worker deployed by hand, set `RELAY_ACCESS_KEY` with `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` in the account that owns it.
- **On your server**, Docker reads the key from the private env file above. `afar-core relay serve --team` requires `RELAY_ACCESS_KEY` at startup. The team installer generates it for you.

For a server or manually deployed Worker, give each computer the address in `/afar relay` under **Other**. The relay reports `"keyRequired": true` in `GET /v1/info`, and Afar asks for the key on the computer. If you use `relay_setup`, enter the key in Afar's dialog. For unattended setup, set both `AFAR_RELAY_URL` and `AFAR_RELAY_KEY` in the computer's private environment.

**`AFAR_RELAY_KEY`** is the access key of the relay `AFAR_RELAY_URL` names, and goes to that relay only. A server setup that is given `--relay <url> --relay-key <key>` passes them to Claude Code as these two variables. Afar keeps a key typed in `/afar relay` in its own store beside the room's token, by relay address, and sends it only when this computer creates a room on that relay (its first pairing there, a move, a recovery). It never goes into a pairing QR code or link, to a phone, into the transcript or into a log.

When a relay refuses the key, room creation stops and Afar says in one line how to give it again; the key it kept is dropped. The relay answers `401` with `relay-key-required` (no key) or `relay-key-wrong`, compares keys in constant time, and past the creations one address may make in an hour answers `429 rate-limited` until the hour ends: 600 by default on a keyed relay, so a team behind one office address can start (`RELAY_ROOMS_PER_HOUR` sets the number, 0 is no limit). The Worker counts wrong keys among them; `afar-core relay serve` also stops an address after 12 wrong keys in an hour. To change the key, set the new one on the relay and give it to each computer; rooms already made keep working with their own tokens.

### Team relay on your own server

For a team on one internal server, `afar-core relay serve --team` is the relay to run: one 5 MB program with no Docker and no runtime, rooms kept in a folder, and the phone app inside, served on the relay's own address. A pilot reaches it as `http://<private IP>:<port>` inside the office network; later the same relay moves behind Caddy with https on a domain, and phones follow by themselves.

1. **Size the machine.** Measured on a laptop ([architecture.md](dev/architecture.md#many-computers-on-one-relay)), 200 computers streaming at once with 3 phones each used 0.34 of a core and 21 MB of memory (29 MB at peak); 50 computers used 0.09 of a core and 12 MB. Each open socket costs about 15 KB and one file, each busy room one more file. For 30 to 40 heavy users the smallest VM is plenty: 1 vCPU, 512 MB of memory, 2 GB of disk (each room's mailbox is capped at 20 MB; while phones watch, almost nothing is stored). Linux with systemd, x86-64 or ARM64.
2. **Get afar-core for Linux.** The script below downloads the release it pins and checks its SHA-256, so there is nothing to do here. To run your own build instead, build one with the app inside and add `--binary ./afar-core` to the command in step 3: `pnpm -C packages/protocol build && pnpm -C web build`, then `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl` (or `aarch64-unknown-linux-musl`), and copy `target/<target>/release/afar-core` to the server.
3. **Run the script** from a checkout, on the server, as root. For the pilot, on the server's private address:

   ```sh
   sudo ./scripts/afar-team-relay.sh --bind 10.0.0.5 --port 8787
   ```

   Without `--bind` it takes the private address the server's traffic leaves from; `--bind 0.0.0.0` listens on every address and is still named by that one. It installs the program in `/usr/local/bin`, makes a system user `afar-relay` with no login, writes the access key once to `/etc/afar-relay/relay.env` (made under `umask 077`, mode 0600, root only), and starts `afar-relay.service`: `--team`, rooms in `/var/lib/afar-relay` (`StateDirectory`), `LimitNOFILE=65536`, no capabilities, a read-only system, its own `/tmp`, and a system call filter (`systemd-analyze security` rates it 1.4, OK). It waits for `GET /v1/health`, then prints both ready variants, (a) this plain http one and (b) Caddy with https, with the key. Running it again changes only what differs, keeps the key and the rooms, and restarts the relay only then.
4. **The key** is what lets a computer make a room; phones never need it. Read it again with `sudo cat /etc/afar-relay/relay.env`. To change it, delete that line, run the script again, and give the new key to each computer; rooms already made keep working.
5. **Point each computer at it**, once: in the `env` block of `~/.claude/settings.json`, `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`; or `/afar relay`, choose Other, type the address and then the key when Afar asks; or, for a server setup, `--relay http://10.0.0.5:8787 --relay-key <key>`. Phones on the office network open the app at the same address. What plain http on a private address allows and needs on phones and in the mod: [private-network.md](private-network.md).
6. **Later, https on a domain.** Point `relay.example.com` at the server, install Caddy, then run `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`: the relay listens on 127.0.0.1 only and trusts Caddy's `X-Forwarded-For` (`--trusted-proxy 127.0.0.1`), so its per-address limits count each client, not Caddy. Add to `/etc/caddy/Caddyfile`:

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   and `sudo systemctl reload caddy`. Move the computers with `/afar relay use https://relay.example.com` (or the new `AFAR_RELAY_URL`); their phones follow with no new scan.
7. **Run it.** `curl http://10.0.0.5:8787/v1/health` answers `ok` with rooms and connections against their caps; `journalctl -u afar-relay` has its few lines. `systemctl restart afar-relay` (an update, a reboot) stores what it held in memory, tells every socket to dial again (close code 1012), and comes back with every room; phones and computers reconnect within seconds.

| Flag | Environment | Default | |
| --- | --- | --- | --- |
| `--team` | | off | Computers elsewhere need the access key to make rooms |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` or `::` listens everywhere |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, team 2,000 | `409 room-cap` past it |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, team 10,000 | At start the open files limit is raised to its hard limit (10,240 where macOS refuses that); if rooms and connections still do not fit, rooms give way first so 256 connections stay, with a line saying so, and under 16 connections the relay stops with an error naming `ulimit -n` and `LimitNOFILE` |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, 600 with a key | Per source address; 0 is no limit |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | none | Only these peers' `X-Forwarded-For` names the client |
| | `RELAY_ACCESS_KEY` | none | Required at startup with `--team` |

**afar-core or the TypeScript relay.** Choose `afar-core relay serve --team` for a server you run: it measured 145 / 267 ms (p50 / p95, from Claude Code yielding text to a phone receiving it) at 50 computers by 3 phones and 148 / 271 ms at 200 by 3, with 0.1 to 0.34 of a core and 12 to 29 MB. The TypeScript relay under `workerd` (the Docker image), the same code as the shared relay, measured 221 / 1,082 ms at 50 by 3 with 0.64 of a core and 211 MB, and needs Docker ([architecture.md](dev/architecture.md#many-computers-on-one-relay)). Choose the TypeScript relay for Cloudflare (no server at all, the free plan) or when a team already runs its services in Docker.

### Set up with an AI agent

Everything above can be done by asking an agent in plain words.

**Claude Code, with Afar installed.** The mod gives Claude three tools: `relay_status` (which relay, how full its day is, this computer's share), `relay_setup` (the same setup as the pane's button) and `relay_setup_here` (the relay on this computer with no server, [no-server.md](no-server.md#let-your-ai-do-it)). Each setup tool asks you on the computer before it changes anything. Paste one of:

```text
Run Afar's relay on this computer with no server, using Tailscale Funnel, and move my phones to it.
```

```text
Set up my own Afar relay on my free Cloudflare account and move my phones to it.
```

```text
Is Afar's shared relay busy today? If it is, set up my own relay.
```

```text
I run an Afar relay on my server at https://relay.example.com. Move Afar and my phones to it.
```

**From a clone without the mod's tools.** Run `pnpm install`, then run `pnpm deploy:own-relay --access-key` in your own terminal. Wrangler may open the browser for sign-in. The command prints the relay address and its key once. Paste them into Afar's relay dialog, or set both `AFAR_RELAY_URL` and `AFAR_RELAY_KEY` in the computer's private environment and restart Claude Code. Keep the key out of chat. For a later update, use `pnpm deploy:own-relay --name=afar-relay-xxxxxx` with the same Worker name to keep its existing secret.

At its next start Afar sees that `AFAR_RELAY_URL` names a relay its phones are not on yet and asks the person on the computer, naming the address, whether to move them there. A project's checked-in `.claude/settings.json` can set the variable too, so nothing moves without that yes: until then, and wherever nobody can answer (`claude -p`, an SDK program, the background host), this computer stays on the relay its phones use and `/afar status` names the variable's relay apart. After a yes Afar checks that the relay answers `GET /v1/info` as an Afar relay that lets the phone app in, moves the paired phones (the same encrypted move, with one line in the transcript) and saves it, so it never asks twice. A no is kept for that address; `/afar relay use <address>` moves there later. It does nothing for the shared relay or a local `http://` address. If the relay does not answer yet, Afar stays where the phones are, says so, and asks again at the next start.

## The shared relay and the phone app (maintainer)

### 1. Sign in to Cloudflare

```sh
pnpm --filter @afar/relay exec wrangler login
```

A browser window asks to allow Wrangler on the Cloudflare account. The account needs no payment method for this.

### 2. The relay

```sh
pnpm deploy:shared-relay
```

This is `pnpm deploy:relay` with each computer's share of the day set (`ROOM_DAILY_BUDGET=30000`, the estimate is in [relay/README.md](../relay/README.md#budget-and-storage)); a relay of your own leaves it off. Wrangler prints the address, for example `https://afar-relay.<account>.workers.dev`. Opening the address in a browser shows a short page saying it is an Afar relay and it is working.

### 3. The phone app

Build and publish (again after every change to `web/`). It deploys `web/dist` as static assets with `web/wrangler.toml`; Cloudflare now serves new static sites from Workers rather than Pages, and `wrangler pages project create` run from `relay/` deploys the relay a second time under the app's name, so do not use it:

```sh
pnpm deploy:web
```

Wrangler prints the app's address, `https://afar-app.<account>.workers.dev`. Browser navigations to any path get `index.html` (`not_found_handling`), so `/settings` and session links work after a reload. The build includes `_headers` with the content security policy, so the address is ready for phones as is.

**The app's origin is permanent.** Each phone's keys live under it, so moving the app to another address later means every phone pairs again. If a domain is coming, attach it to the `afar-app` Worker before anyone pairs.

### 4. Let the app talk to the relay

The relay accepts browser requests only from listed app origins. Deploy it again with the app's address:

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

To keep it, put the same value in `[vars]` in `relay/wrangler.toml` and commit it.

### 5. Point the plugin at them

To try the deployed pieces before they are built in, start Claude Code with both addresses:

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

On Windows PowerShell set them first with `$env:AFAR_RELAY_URL = "..."` and `$env:AFAR_APP_ORIGIN = "..."`. Then `/afar` shows a QR that opens the deployed app.

Once they work, write both addresses into `PUBLIC` in `plugin/src/config.ts`, so an installed plugin uses them with no setup.

## Releasing the relay image

The image `/afar relay` and the steps above run is published by **Release the relay image** ([release-relay.yml](../.github/workflows/release-relay.yml)) from a tag:

1. Set `version` in `relay/package.json` (the relay reports it in `/v1/info`), commit and push `main`.
2. `git tag relay-v0.1.0` and `git push origin relay-v0.1.0`; the workflow refuses a tag that differs from `relay/package.json`.
3. It builds the image on an x86-64 and an ARM runner, checks each answers `/v1/info`, and publishes `ghcr.io/nk-batman21/afar-relay:0.1.0` and `:latest` for both.
4. The first time only: on GitHub, open the package's settings and make it public, or `docker run` cannot pull it without a login.

## Releasing afar-core

The Chrome helper ships as a GitHub release that the mod downloads and checks ([chrome-link.md](dev/chrome-link.md#distribution)).

1. Set `version` in `core/Cargo.toml` to the new version, commit, and push `main`.
2. Tag that commit and push the tag; the workflow refuses a tag that differs from `core/Cargo.toml`:

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. Wait for **Release afar-core** in the repository's Actions tab to finish. It publishes the release `core-v0.2.0` with six `afar-core-<target>` files and `SHA256SUMS`.
4. Pin it in the mod and rebuild:

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. Commit `plugin/src/browser/core-release.ts` and `plugin/hooks/register.js` together. From then on `/afar chrome connect` downloads that release.
6. Pin the same release in `scripts/afar-team-relay.sh`: `PIN_VERSION`, `PIN_BASE_URL` (the release's download address, ending in `/`) and the SHA-256 of `afar-core-x86_64-unknown-linux-musl` and `afar-core-aarch64-unknown-linux-musl` from `SHA256SUMS`. From then on the script installs it without `--binary`.

To try the builds without a release, run the workflow by hand (**Run workflow**): it uploads the same files as workflow artifacts.

A test build installs the same way on every OS, with its helpers inside the plugin ([chrome-link.md](dev/chrome-link.md#distribution)): put the helper files, named `afar-core-<target>[.exe]` and `afar-net-<target>[.exe]`, in one folder, then from `plugin/` run `node scripts/pin-bundle.mjs <that folder>` and `node scripts/build.mjs`, and copy the same files into the packaged plugin's `bin/`. Testers run `claude plugin marketplace add <folder>/afar` and `claude plugin install afar@afar`. Do not commit that pin: `pin-core.mjs` writes the release pin over it.

## Optional: TURN for phones without a direct path

Only needed once the direct link ships. The relay's README lists the TURN variables and secrets ([relay/README.md](../relay/README.md#cloudflare-setup)); Cloudflare may ask for a payment method before it turns TURN on, and the relay's usage check stops handing out credentials well below the free 1,000 GB a month.
