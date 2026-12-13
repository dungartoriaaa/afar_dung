#!/usr/bin/env bash
# Installs afar-core as a team's relay on a Linux server with systemd
# (docs/deploy.md, "Team relay on your own server"). Run it again at any time:
# it keeps the access key and the rooms, replaces only what changed, and
# restarts the relay only then.
#
#   sudo ./afar-team-relay.sh [--binary <afar-core>] [--bind <private IP>|0.0.0.0] [--port 8787]
#   sudo ./afar-team-relay.sh --domain relay.example.com [--binary <afar-core>]
#
# Without --domain the relay listens on the server's private address over
# plain http, for a pilot inside one network (docs/private-network.md); with
# --bind 0.0.0.0 on every address, named by the private one. With
# --domain it listens on 127.0.0.1 only, behind Caddy on that name with https.
set -euo pipefail
umask 077

# The afar-core release this script installs, with each Linux build's SHA-256.
# Empty until the first core-v* release (docs/deploy.md, "Releasing afar-core"):
# until then it takes a binary you built, with --binary.
PIN_VERSION="0.1.0"
PIN_BASE_URL="https://github.com/nk-batman21/afar/releases/download/core-v0.1.0/"
PIN_SHA256_X86_64="ef59b377e10a7654aaba4f009770bfb4b1632708b898ec52da1169020b2eb98e"
PIN_SHA256_AARCH64="3f34b391536fc2dfe12ad6b7ff0df974c53e3c6c38d5431ca7ccefb51031bf1e"

BIN=/usr/local/bin/afar-core
CONFIG_DIR=/etc/afar-relay
ENV_FILE=$CONFIG_DIR/relay.env
UNIT=/etc/systemd/system/afar-relay.service
SERVICE_USER=afar-relay

binary="" bind="" port=8787 domain=""

fail() { echo "afar-team-relay: $*" >&2; exit 1; }
usage() { sed -n '7,8p' "$0" | sed 's/^# *//'; exit 2; }

while [ $# -gt 0 ]; do
  case "$1" in
    --binary) binary=${2:?}; shift 2 ;;
    --bind) bind=${2:?}; shift 2 ;;
    --port) port=${2:?}; shift 2 ;;
    --domain) domain=${2:?}; shift 2 ;;
    -h|--help) usage ;;
    *) fail "unknown argument: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || fail "run it as root (sudo)"
command -v systemctl >/dev/null || fail "this script needs systemd"
case "$port" in ''|*[!0-9]*) fail "--port takes a number" ;; esac
[ "$port" -ge 1 ] && [ "$port" -le 65535 ] || fail "--port takes 1 to 65535"
if [ -n "$domain" ]; then
  printf '%s' "$domain" | grep -Eq '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' \
    || fail "--domain takes a lowercase name such as relay.example.com"
fi

# This server's private IPv4 address: the one its traffic leaves from, else the
# first private address on an interface other than loopback (not a /32, which
# is a tunnel's or a VM's own, nor a container bridge's).
private_address() {
  local private='^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'
  local routed
  routed=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')
  if printf '%s' "$routed" | grep -Eq "$private"; then echo "$routed"; return; fi
  ip -4 -o addr show scope global 2>/dev/null |
    awk '$2 != "lo" && $2 !~ /^(docker|br-|veth|virbr|cni|flannel)/ && $4 !~ /\/32$/ {print $4}' |
    cut -d/ -f1 | grep -E "$private" | head -n 1
}

if [ -n "$domain" ]; then
  bind=127.0.0.1
  origin="https://$domain"
  proxy_flags="--trusted-proxy 127.0.0.1"
else
  [ -n "$bind" ] || bind=$(private_address)
  [ -n "$bind" ] || fail "no private IPv4 address found; give one with --bind"
  # Listening on every address, the relay is still named by its private one.
  name=$bind
  case "$bind" in 0.0.0.0|::) name=$(private_address) ;; esac
  [ -n "$name" ] || fail "no private IPv4 address found to name the relay by"
  case "$name" in *:*) origin="http://[$name]:$port" ;; *) origin="http://$name:$port" ;; esac
  proxy_flags=""
fi

changed=0

# 1. The binary: the pinned release, checked against its SHA-256, or the one given.
install_binary() {
  local source=$1
  [ "$(head -c 4 "$source" | od -An -c | tr -d ' ')" = '177ELF' ] || fail "$source is not a Linux program"
  if [ -f "$BIN" ] && cmp -s "$source" "$BIN"; then
    return
  fi
  install -m 0755 -o root -g root "$source" "$BIN.new"
  mv -f "$BIN.new" "$BIN"
  changed=1
}

if [ -n "$binary" ]; then
  [ -f "$binary" ] || fail "no file at $binary"
  if [ -n "$PIN_VERSION" ]; then
    echo "Installing $binary instead of the pinned release $PIN_VERSION."
  else
    echo "No afar-core release is pinned in this script yet: installing $binary as given."
  fi
  echo "Its SHA-256: $(sha256sum "$binary" | cut -d' ' -f1)"
  install_binary "$binary"
elif [ -n "$PIN_VERSION" ]; then
  case "$(uname -m)" in
    x86_64|amd64) target=x86_64-unknown-linux-musl expected=$PIN_SHA256_X86_64 ;;
    aarch64|arm64) target=aarch64-unknown-linux-musl expected=$PIN_SHA256_AARCH64 ;;
    *) fail "no afar-core build for $(uname -m); build one and pass --binary" ;;
  esac
  [ -n "$expected" ] || fail "release $PIN_VERSION carries no $target build"
  download=$(mktemp)
  trap 'rm -f "$download"' EXIT
  curl -fsSL --proto '=https' --tlsv1.2 -o "$download" "${PIN_BASE_URL}afar-core-$target" \
    || fail "could not download afar-core $PIN_VERSION"
  actual=$(sha256sum "$download" | cut -d' ' -f1)
  [ "$actual" = "$expected" ] || fail "the download's SHA-256 is $actual, not the pinned $expected: not installed"
  echo "Downloaded afar-core $PIN_VERSION for $target; SHA-256 checked."
  install_binary "$download"
else
  fail "no afar-core release is pinned in this script yet. Build one for Linux
  (cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl, with web/dist built first)
  and run again with --binary <path to afar-core>."
fi

# 2. A user of its own, with no login and no home.
if ! id "$SERVICE_USER" >/dev/null 2>&1; then
  nologin=$(command -v nologin || echo /bin/false)
  useradd --system --no-create-home --home-dir /nonexistent --shell "$nologin" "$SERVICE_USER"
  echo "Created the system user $SERVICE_USER."
fi

# 3. The access key, made once and kept: readable by root only, as systemd reads it.
install -d -m 0700 -o root -g root "$CONFIG_DIR"
if ! grep -Eq '^RELAY_ACCESS_KEY=.{32,}$' "$ENV_FILE" 2>/dev/null; then
  key=$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')
  printf 'RELAY_ACCESS_KEY=%s\n' "$key" > "$ENV_FILE.new"
  mv -f "$ENV_FILE.new" "$ENV_FILE"
  changed=1
  echo "Made a new access key in $ENV_FILE."
fi
chown root:root "$ENV_FILE"
chmod 0600 "$ENV_FILE"

# 4. The service. A port under 1024 needs one capability, and only then.
bind_capability=""
if [ "$port" -lt 1024 ]; then
  bind_capability="AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE"
else
  bind_capability="CapabilityBoundingSet="
fi
unit_text="[Unit]
Description=Afar team relay
Documentation=https://github.com/nk-batman21/afar/blob/main/docs/deploy.md
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$SERVICE_USER
Group=$SERVICE_USER
EnvironmentFile=$ENV_FILE
ExecStart=$BIN relay serve --team --bind $bind --port $port --data /var/lib/afar-relay --allow-origin $origin $proxy_flags
StateDirectory=afar-relay
StateDirectoryMode=0700
UMask=0077
Restart=on-failure
RestartSec=2
TimeoutStopSec=15
# One file per connection and one per busy room: the team caps (10,000 and 2,000) fit.
LimitNOFILE=65536
$bind_capability
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
ProcSubset=pid
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
RemoveIPC=yes
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged
SystemCallErrorNumber=EPERM

[Install]
WantedBy=multi-user.target
"
if ! printf '%s' "$unit_text" | cmp -s - "$UNIT"; then
  printf '%s' "$unit_text" > "$UNIT.new"
  chmod 0644 "$UNIT.new"
  mv -f "$UNIT.new" "$UNIT"
  systemctl daemon-reload
  changed=1
fi
systemctl enable --quiet afar-relay.service
if [ "$changed" -eq 1 ] || ! systemctl is-active --quiet afar-relay.service; then
  # A stop stores what it holds and tells sockets to dial again: rooms survive.
  systemctl restart afar-relay.service
fi

# 5. Ready: the relay answers its health check.
case "$bind" in
  0.0.0.0) health="http://127.0.0.1:$port/v1/health" ;;
  ::) health="http://[::1]:$port/v1/health" ;;
  *:*) health="http://[$bind]:$port/v1/health" ;;
  *) health="http://$bind:$port/v1/health" ;;
esac
for _ in $(seq 1 20); do
  if curl -fsS --max-time 2 "$health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -fsS --max-time 2 "$health" >/dev/null 2>&1 \
  || fail "the relay does not answer at $health: see journalctl -u afar-relay"

key=$(sed -n 's/^RELAY_ACCESS_KEY=//p' "$ENV_FILE")
active_a="" active_b=""
if [ -n "$domain" ]; then active_b=" (installed)"; else active_a=" (installed)"; fi
cat <<EOF

The Afar team relay is running: $health answers.

(a) Pilot, plain http on a private address$active_a
    Every computer, in Claude Code's settings env or its shell:
      AFAR_RELAY_URL=${origin/https:\/\/$domain/http://<private IP>:$port}
      AFAR_RELAY_KEY=$key
    or in Claude Code: /afar relay, choose Other, type the address, then the key when asked;
    a server setup takes --relay <address> --relay-key <key>.
    Phones open the app at that address on the same network (docs/private-network.md).
    Install it this way: sudo $0 --bind <private IP> [--port $port]

(b) https on relay.example.com with Caddy$active_b
    Install it this way: sudo $0 --domain relay.example.com
    then in /etc/caddy/Caddyfile:
      relay.example.com {
        reverse_proxy 127.0.0.1:$port
      }
    and: sudo systemctl reload caddy
    Every computer: AFAR_RELAY_URL=https://relay.example.com and AFAR_RELAY_KEY=$key

The key is in $ENV_FILE (root only). Rooms are kept in /var/lib/afar-relay.
EOF
