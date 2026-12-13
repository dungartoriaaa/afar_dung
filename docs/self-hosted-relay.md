# Self-hosted relay

<sub>**English** · [Tiếng Việt](vi/self-hosted-relay.md) · [简体中文](zh-CN/self-hosted-relay.md) · [日本語](ja/self-hosted-relay.md) · [한국어](ko/self-hosted-relay.md) · [Español](es/self-hosted-relay.md) · [Português (Brasil)](pt-BR/self-hosted-relay.md) · [Deutsch](de/self-hosted-relay.md) · [Français](fr/self-hosted-relay.md)</sub>

Run Afar's relay on your own Linux server with `afar-core relay serve`. It is one small program with no runtime and no Docker; it keeps its rooms in a folder and serves the phone app on its own address. One relay can serve a whole team.

Two ways to run it:

- **By hand**, below: no root needed, good for a pilot or a single user.
- **As a systemd service** with `scripts/afar-team-relay.sh`: installs a locked-down service that starts at boot ([team relay on your own server](deploy.md#team-relay-on-your-own-server)).

The server that runs the relay and the computer that runs Claude Code can be different machines. The examples use `10.0.0.5` for the server's private address and `relay.example.com` for a domain; use your own.

## 1. Get afar-core

On the server, download the Linux build from the latest `core-v*` release on GitHub and check its SHA-256:

```sh
mkdir -p ~/afar && cd ~/afar
VERSION=0.1.0   # the latest core-v* release
ARCH=x86_64     # or aarch64
BASE=https://github.com/nk-batman21/afar/releases/download/core-v$VERSION
curl -fLO $BASE/afar-core-$ARCH-unknown-linux-musl
curl -fLO $BASE/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
mv afar-core-$ARCH-unknown-linux-musl relay-core && chmod 755 relay-core
```

## 2. Make an access key

Team mode requires `RELAY_ACCESS_KEY` before it starts. Generate the key once and keep it for restarts and updates. Each computer supplies it when creating a room. Phones use their own room tokens.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. Run the relay

Pick one.

### A. Inside a private network, over http

Phones must be on the same network. Plain http has no notifications and no Add to Home Screen ([what works on http](private-network.md)).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. On a domain, over https behind Caddy

You need a domain pointing at the server, and ports 80 and 443 open. The relay listens on the server only and Caddy handles https.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

Add this to `/etc/caddy/Caddyfile`, then run `sudo systemctl reload caddy`:

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

The second `--allow-origin` lets phones that opened Afar's hosted app use your relay too.

## 4. Check it

On the server:

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

The answer should include `"afar":1` and `"keyRequired":true`, and the log should report a ready relay with a few hundred connections or more. Then, from the computer that runs Claude Code, run the same `curl` against the relay's address: it must answer too.

## 5. Connect your computer

In Claude Code on your computer:

```text
/afar relay use http://10.0.0.5:8788
```

(or `https://relay.example.com`). Afar checks that the relay answers, then asks for the access key: paste the contents of `relay.key`. The key is stored on that computer only.

## 6. Pair

Type `/afar` and scan the QR code, or `/afar pair link` and open the link in a browser. `/afar doctor` confirms the relay is in use.

## Troubleshooting

| You see | Fix |
| --- | --- |
| `No Afar relay answers at ...` and no key prompt | The computer cannot reach the relay. Repeat step 4 from that computer. |
| `Connection refused` | The relay is not running (`ss -ltn` does not show the port), or listens on another address (see `relay.log`). Run step 3 again. |
| `Connection timed out` | A firewall blocks the port. For example: `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| The pairing page stays on Loading and `relay.log` says `connections capped at 0` | The open-files limit is too low. Stop the relay, run `ulimit -n $(ulimit -Hn)`, then step 3 again. |
| The relay is gone after a reboot | A relay started by hand does not come back. Start it again, or use the [systemd script](deploy.md#team-relay-on-your-own-server). |

## Stop and remove

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

Then move your computers to another relay with `/afar relay`.

## Flags

Every flag of `relay serve` (`--max-rooms`, `--max-connections`, `--rooms-per-hour`, `--trusted-proxy` and their environment variables) is listed in [deploy.md](deploy.md#team-relay-on-your-own-server).
