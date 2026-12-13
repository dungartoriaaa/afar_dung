# Inside a company network without a domain

<sub>**English** · [Tiếng Việt](vi/private-network.md) · [简体中文](zh-CN/private-network.md) · [日本語](ja/private-network.md) · [한국어](ko/private-network.md) · [Español](es/private-network.md) · [Português (Brasil)](pt-BR/private-network.md) · [Deutsch](de/private-network.md) · [Français](fr/private-network.md)</sub>

A team can run one Afar relay on an internal server and reach it at `http://<private-ip>:<port>`, with no domain and no certificate. The work servers running Claude Code point at that relay, and laptops and phones on the office network or VPN open the app the relay serves itself. Everything between the computers and the phones stays end-to-end encrypted. Use this for a pilot or a closed network; move to https for daily use (below).

## Steps

1. **Run the relay with the app on the internal server.** `afar-core relay serve --team` carries the phone app and serves it on its own address. A team relay needs an access key, so only your work servers make rooms on it: make one once, then start the relay with it. It listens on `127.0.0.1` of that server:

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   Replace `10.0.0.5:8080` with the address people will type. Keep the data folder readable by the relay's user only.

2. **Publish it on the private address, on plain http.** Any reverse proxy that passes the `Host` header and WebSockets works. With Caddy, an `http://` address turns its automatic https off:

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   Check it from a laptop on the network: `curl http://10.0.0.5:8080/v1/info` answers `"afar":1` and an `"app"` field. Without `"app"` the relay has no app to serve, and plain http cannot work (see the table).

3. **Give the access key to each work server once**, with the address in the next step ([deploy.md, the access key](deploy.md#keep-a-team-relay-to-yourselves-the-access-key)). Phones never need it.

4. **Point each work server at it**, one of:
   - in `~/.claude/settings.json`, the `env` block: `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`;
   - `/afar relay`, choose **Other** and type `http://10.0.0.5:8080`;
   - ask Claude to use the relay at that address (the `relay_setup` tool), which asks before it changes anything.

   `/afar status` and `/afar relay` then say "Plain http on a private network".

5. **Pair each phone or laptop.** `/afar` shows a QR code and a link to `http://10.0.0.5:8080/#...`, the app on the relay itself, never Afar's hosted https app (a browser blocks an https page from reaching a plain-http relay). On a phone, scan the QR with the **camera app**; the Scan button inside Afar needs https. On a laptop, open the link, or open `http://10.0.0.5:8080`, choose **Pair with a link** and paste it. Then type the 6-digit code the phone shows on the computer.

6. **First open.** The app says once, calmly, that it runs on plain http, and Settings keeps a small marker with the address.

## The rule

Afar takes plain http only for these hosts. Everything else is https only. The mod (`relayBase`), the pairing link (`packages/protocol/src/ticket.ts`), `relay.move` and the app share one rule, `packages/protocol/src/private-http.ts`; `scripts/afar-server.sh --relay` (`relay_address`) keeps the same list and spelling, so change both together.

| Kind | Allowed |
|---|---|
| Loopback | `127.0.0.0/8`, `[::1]`, and the names `localhost` and `*.localhost` (below) |
| IPv4 private ranges | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` |
| IPv6 | unique local `fc00::/7`, link-local `fe80::/10` |
| Names | a single label with no dot (such as `relay`), or a name ending in `.local`, `.lan`, `.internal`, `.intranet`, `.corp`, `.home.arpa` or `.localhost` |

The address is read as written, not as a browser would rewrite it:

- **Scheme**: exactly `http://` in lowercase. `https://` is always taken.
- **Relay addresses** on plain http carry no `?`, `#` or `@` anywhere. (A pairing link carries its ticket after `#`; only its host is checked.)
- **Port**: none, or `:` and digits.
- **Host**: compared in lowercase.
- **IPv4**: only plain dotted decimal, four parts, each `0` to `255` with no leading zero. `010.0.0.1` (octal), `0x0a.1` and `0x0a000001` (hex), `10.1` (shortened) and `167772161` (one number) are refused, since a browser reads them as other addresses.
- **IPv6**: in brackets, hex digits and colons only, with the first group written in full: `[fd12:3456::1]`, `[fc00::1]`, `[fe80::1]`, and `[::1]` as written. `[fc0::1]`, `[::ffff:10.0.0.1]` and any form with dots are refused.
- **Names**: letters, digits, dots and hyphens; no leading or trailing dot or hyphen, no empty label (`a..corp`), no trailing dot (`relay.corp.`). A single label of only digits, or `0x` and hex digits, is an IPv4 address to a browser and is refused; `0xrelay` is a name.

Any other name (`relay.example.com`, `relay.corp.test`) and any public IP address need https.

## What works on plain http

| Works on plain http | Needs https |
|---|---|
| Pairing with the camera app's scan, a pasted link, and the 6-digit code | Scan inside the app (browsers give no camera to a plain-http page) |
| Sessions, live updates, prompts, decisions, images | Notifications (no service worker or push) |
| Settings, languages, themes | Adding Afar to the Home Screen as an app |
| The PIN app lock (hashed with the protocol's own code, so it takes a few seconds on a phone) | The passkey app lock (Face ID, fingerprint) |
| The direct link between phone and computer, where the network allows | Opening the app offline: each visit loads it from the relay |

## Security note

Messages, titles, prompts, output and images stay end-to-end encrypted: the relay and anyone on the network see only ciphertext, exactly as over https. What plain http does not protect is the page itself. Someone who can change traffic on the network (a compromised router, a rogue Wi-Fi access point, anyone on the VPN path) could serve a changed app that reads what you type. Use plain http for a pilot inside a network you trust, and https for daily use.

A relay on plain http is reachable only by the app it serves. Phones paired earlier from Afar's hosted https app cannot follow it (a browser blocks an https page from reaching plain http) and pair again from the relay's address. A phone on the plain-http app can still move to an https relay later.

## Moving to https

Either way, people then open the https address, and each phone pairs again once from it: a phone keeps its keys under the address it was paired from.

- **Caddy with its own certificate authority** (`tls internal`), no domain needed. A Caddyfile on the internal server:

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Restart the relay with `--allow-origin https://10.0.0.5:8443`. Then install Caddy's root certificate (`pki/authorities/local/root.crt` in Caddy's data folder) on every phone and laptop: on iPhone open it, install the profile, then turn on full trust under Settings, General, About, Certificate Trust Settings; on Android, Settings, Security, Install a certificate, CA certificate; on a laptop, the system's trusted roots.
- **An internal domain with a real certificate**, such as `afar.corp.example.com` with a certificate from your company's CA or from a public CA through DNS validation. Point Caddy or your usual reverse proxy at `127.0.0.1:8787` and restart the relay with `--allow-origin` set to that https origin.

Then point the work servers at the https address (`AFAR_RELAY_URL`, or `/afar relay` and **Other**) and pair each phone again from it: that pairing gets notifications, install and the passkey lock.
