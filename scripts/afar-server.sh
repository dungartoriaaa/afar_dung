#!/bin/sh
# Claude Code on a Linux server, used from a browser through Afar (docs/server.md).
# Run it over SSH as the person who will use the server, never as root:
#
#   sh afar-server.sh             set up, or check and repair (safe to run again)
#   sh afar-server.sh --relay https://relay.example.com
#                                 the same, on a relay of your own from the start
#                                 (a relay that wants a key: --relay-key-file FILE, AFAR_RELAY_KEY=... or --relay-key)
#   sh afar-server.sh --tailscale [name] [--tailscale name2]
#                                 the same, and publish the relay on this server through Tailscale Funnel,
#                                 once per Tailscale account, each at its own https://<name>.<tailnet>.ts.net
#   sh afar-server.sh pair-link   print a new one-time pairing link (on the relay in use)
#   sh afar-server.sh pair-link --via <address or name>
#                                 the same, through another way in: a Tailscale identity's address or name
#   sh afar-server.sh pair-link --each
#                                 one link per way in, each for one browser or phone
#   sh afar-server.sh tailscale [name]
#                                 add one Tailscale identity later, or show its sign-in page again
#   sh afar-server.sh path add <address> [--relay-key-file FILE] | path remove <address> | path list
#                                 another relay this server is reachable on, as /afar relay add|remove does
#   sh afar-server.sh unit        print the systemd user unit setup writes, changing nothing
#
# From a private checkout, before Afar publishes releases (docs/server.md, "Pilot from a private checkout"):
#   --marketplace <folder | owner/repo>   the plugin from a folder holding .claude-plugin/marketplace.json
#                                 (or AFAR_SERVER_MARKETPLACE), such as the extracted source tarball
#   --core-bin <path> --net-bin <path>
#                                 Afar's helper and Tailscale node built for this server (or AFAR_CORE_BIN and
#                                 AFAR_NET_BIN), given to the background Claude Code; --core-bin also accepts
#                                 that helper for it, as the Afar pane's Use it does on a computer with a screen
#
# Setup installs Claude Code with Anthropic's own installer and the Afar plugin
# from its marketplace, keeps a background Claude Code running for Afar (the
# same login item as /afar keep-on), has the person sign in to their own Claude
# account with Claude Code's own sign-in, and ends with a pairing link. Afar
# never sees, stores or passes on a Claude sign-in code, token or password.
set -eu

MARKETPLACE=${AFAR_SERVER_MARKETPLACE:-nk-batman21/afar}
# Set when this run names the marketplace, by --marketplace or AFAR_SERVER_MARKETPLACE.
MARKETPLACE_GIVEN=${AFAR_SERVER_MARKETPLACE:+1}
PLUGIN=afar@afar
INSTALLER=https://claude.ai/install.sh
# Tests name their own unit; everyone else gets the one /afar keep-on and keep-off manage.
UNIT=${AFAR_SERVER_UNIT:-afar-host.service}
CONFIG=${CLAUDE_CONFIG_DIR:-$HOME/.claude}
HOST_DIR=$CONFIG/afar-host
LINKS=$HOST_DIR/links
# How long pair-link waits for the background host to answer.
LINK_WAIT=${AFAR_SERVER_LINK_WAIT:-90}
# Tailscale identities to set up, one name a line; a path or identity name pair-link uses.
IDENTITIES=
VIA=
EACH=
# Set by --core-bin only: the one way setup accepts a helper for the host. A path from the environment is
# passed on, never accepted (plugin/src/browser/helper-trust.ts).
CORE_ACCEPT=
CORE_FROM_ENV=${AFAR_CORE_BIN:+1}
# How keep_running started the host: systemd, or plain (cron at boot).
HOST_RUNS=

say() { printf '%s\n' "$*"; }
step() { printf '\n%s\n' "$*"; }
fail() { printf 'afar-server: %s\n' "$*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }

# Root, or sudo or apt run without a terminal, only when the person may use them without a password prompt nobody sees.
as_root() {
  if [ "$(id -u)" = 0 ]; then "$@"; return; fi
  has sudo || return 1
  sudo "$@"
}

check_system() {
  [ "$(uname -s)" = Linux ] || fail "this script sets up Linux servers. On macOS, install Claude Code and Afar as the README says, then run /afar keep-on."
  if [ "$(id -u)" = 0 ] && [ "${AFAR_SERVER_ALLOW_ROOT:-}" != 1 ]; then
    fail "run this as the person who will use the server, not as root, for example: sudo -iu <their user> sh afar-server.sh"
  fi
  [ -n "${HOME:-}" ] && [ -d "$HOME" ] || fail "HOME is not set to a folder."
}

# curl for the installers, tmux so sessions opened from the browser keep running in the background.
install_packages() {
  missing=
  for tool in curl tmux; do has "$tool" || missing="$missing $tool"; done
  step "1. Checking curl and tmux"
  [ -n "$missing" ] || return 0
  say "   Installing:$missing"
  if has apt-get && as_root sh -c "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq$missing" >/dev/null; then
    return 0
  fi
  has curl || fail "curl is missing and could not be installed. Install curl, then run this again."
  say "   tmux could not be installed, so sessions from the browser run without a terminal window and end after 30 idle minutes."
  say "   To fix that later: sudo apt-get install tmux (or your system's package manager), then run this again."
}

find_claude() {
  if has claude; then command -v claude; return; fi
  [ -x "$HOME/.local/bin/claude" ] && printf '%s\n' "$HOME/.local/bin/claude"
}

install_claude() {
  PATH=$HOME/.local/bin:$PATH
  export PATH
  if [ -n "$(find_claude)" ]; then
    step "2. Claude Code is installed: $(find_claude)"
    return
  fi
  step "2. Installing Claude Code with Anthropic's installer ($INSTALLER)"
  curl -fsSL "$INSTALLER" | bash
  [ -n "$(find_claude)" ] || fail "Claude Code did not install. See https://code.claude.com/docs/en/setup and run this again."
}

install_afar() {
  claude=$(find_claude)
  if "$claude" plugin list 2>/dev/null | grep -q "$PLUGIN"; then
    step "3. Updating the Afar plugin"
    [ -z "$MARKETPLACE_GIVEN" ] || add_marketplace
    "$claude" plugin marketplace update afar >/dev/null 2>&1 || true
    "$claude" plugin update "$PLUGIN" >/dev/null 2>&1 || true
    return
  fi
  step "3. Installing the Afar plugin from $MARKETPLACE"
  add_marketplace
  "$claude" plugin install "$PLUGIN"
}

# Afar's marketplace, added where Claude Code has none; one this run names, added again unless Claude Code
# lists it as the source already, which points the marketplace there (a new copy of the source among them).
add_marketplace() {
  listed=$("$claude" plugin marketplace list 2>/dev/null || true)
  if [ -n "$MARKETPLACE_GIVEN" ]; then
    case $listed in *"($MARKETPLACE)"*) return 0;; esac
  else
    case $listed in *afar*) return 0;; esac
  fi
  "$claude" plugin marketplace add "$MARKETPLACE" ||
    fail "could not add Afar's marketplace from $MARKETPLACE. If Claude Code says one named afar exists: claude plugin marketplace remove afar, then run this again."
}

# A GitHub repository as Claude Code's marketplace add takes it: owner/repo.
is_repo() {
  case $1 in */*/*|.*|/*|*/|*[!A-Za-z0-9_./-]*) return 1;; */*) return 0;; esac
  return 1
}

# The marketplace this run names: a git address or owner/repo as it is, else a folder holding
# .claude-plugin/marketplace.json (a checkout, or the extracted source tarball of a private repository),
# by its full path. Claude Code reads the plugin from that folder in place, so the folder must stay.
choose_marketplace() {
  [ -n "$MARKETPLACE_GIVEN" ] || return 0
  plain --marketplace "$MARKETPLACE"
  case $MARKETPLACE in https://*|ssh://*|git@*) return 0;; esac
  if [ ! -d "$MARKETPLACE" ]; then
    is_repo "$MARKETPLACE" && return 0
    fail "--marketplace takes a folder holding .claude-plugin/marketplace.json, or owner/repo (got $MARKETPLACE)."
  fi
  [ -f "$MARKETPLACE/.claude-plugin/marketplace.json" ] ||
    fail "$MARKETPLACE holds no .claude-plugin/marketplace.json: give the folder the Afar source was extracted to."
  MARKETPLACE=$(cd "$MARKETPLACE" && pwd -P)
}

# A program the host runs by its path (--core-bin, --net-bin): Afar checks no pin for it, so it must be a full
# local path (plugin/src/browser/folders.ts) to a file this user can run and nobody else can change or replace.
check_program() {
  case $2 in ""|//*|[!/]*) fail "$1 takes a full path, such as /home/me/afar-pilot/afar-core (got $2).";; esac
  [ -f "$2" ] && [ -x "$2" ] || fail "$1: $2 is not a program this user can run. Check the path, then: chmod 755 $2"
  [ -z "$(find -H "$2" -prune \( -perm -0020 -o -perm -0002 \) 2>/dev/null)" ] || fail "$1: others can change $2. Run: chmod 755 $2"
  folder=$(dirname "$2")
  [ -z "$(find -H "$folder" -prune -perm -0002 2>/dev/null)" ] ||
    fail "$1: anyone can replace $2 in $folder. Keep it in a folder of yours, such as ~/afar-pilot."
}

# The helper and Tailscale node from --core-bin and --net-bin (or AFAR_CORE_BIN and AFAR_NET_BIN), else the
# ones an earlier setup put in the unit; checked before anything is written.
choose_programs() {
  unit_file=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$UNIT
  [ -n "${AFAR_CORE_BIN:-}" ] || AFAR_CORE_BIN=$(unit_value AFAR_CORE_BIN "$unit_file" || true)
  [ -n "${AFAR_NET_BIN:-}" ] || AFAR_NET_BIN=$(unit_value AFAR_NET_BIN "$unit_file" || true)
  plain AFAR_CORE_BIN "$AFAR_CORE_BIN"
  plain AFAR_NET_BIN "$AFAR_NET_BIN"
  [ -z "$AFAR_CORE_BIN" ] || check_program --core-bin "$AFAR_CORE_BIN"
  [ -z "$AFAR_NET_BIN" ] || check_program --net-bin "$AFAR_NET_BIN"
}

# The helper --core-bin names, accepted for the host: the admin naming it on this command line, on their own
# server where no Afar pane is ever open, is the yes the pane's Use it gives (plugin/src/browser/helper-trust.ts).
# The host records it only for the AFAR_CORE_BIN its unit names, then starts again once to use it.
accept_helper() {
  if [ -z "$CORE_ACCEPT" ]; then
    [ -z "$CORE_FROM_ENV" ] || say "   AFAR_CORE_BIN came from your environment, so Afar uses that helper only once accepted: run this again with --core-bin $AFAR_CORE_BIN"
    return 0
  fi
  text=$(ask_host "{\"helper\":$(json_string "$AFAR_CORE_BIN")}")
  said=$(printf '%s' "$text" | field text)
  [ -n "$said" ] || fail "Afar's background Claude Code did not answer. Check it runs: systemctl --user status $UNIT"
  say "   $said"
  case $text in *'"error"'*) exit 1;; esac
  case $text in *'"isNew":true'*) restart_host;; esac
}

# Starts the host again, so its hub picks up a helper accepted just now.
restart_host() {
  if [ "$HOST_RUNS" = systemd ]; then
    systemctl --user restart "$UNIT" || fail "could not restart $UNIT. See: systemctl --user status $UNIT"
  else
    stop_plain
    start_plain
  fi
}

# A folder only this user can open: whoever could write in it could ask for a pairing link.
private_dir() {
  (umask 077; mkdir -p "$1")
  [ -d "$1" ] && [ ! -L "$1" ] && [ -O "$1" ] || fail "$1 is not a folder of yours."
  # One made by an earlier version or by hand may be open to others.
  chmod 700 "$1"
}

# A new file only this user can read, made so before anything is written in it ($1 the path; the text on stdin).
private_file() {
  rm -f "$1"
  (umask 077; set -C; cat > "$1")
}

# The host's run script, word for word the one /afar keep-on writes (POSIX_RUN in plugin/src/launch/login-item.ts).
write_run_script() {
  cat > "$HOST_DIR/run.sh.new" <<'AFAR_RUN'
dir=$AFAR_LAUNCH_DIR
cd "$dir" || exit 1
if [ -n "${AFAR_LAUNCH_PATH:-}" ]; then PATH=$AFAR_LAUNCH_PATH:$PATH; export PATH; fi
if [ "${1:-}" = loop ]; then
  echo $$ > host.pid
  while :; do /bin/sh "$0"; sleep 10; done
fi
[ -p stdin ] || { rm -f stdin && mkfifo -m 600 stdin; } || exit 1
claude=$(command -v claude 2>/dev/null) || claude=${AFAR_LAUNCH_ENGINE:-}
[ -n "$claude" ] || { echo "afar host: no claude command found" >&2; exit 127; }
exec "$claude" -p --input-format stream-json --output-format stream-json --verbose --no-session-persistence --strict-mcp-config <>stdin >/dev/null
AFAR_RUN
  mv -f "$HOST_DIR/run.sh.new" "$HOST_DIR/run.sh"
}

# One value inside systemd's double quotes, taken literally (systemdQuote in login-item.ts); `$` doubled on ExecStart.
# No value holds a line break or another control character: check_settings refused those first.
quote_unit() {
  quoted=$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/%/%%/g')
  [ -z "${2:-}" ] || quoted=$(printf '%s' "$quoted" | sed 's/\$/$$/g')
  printf '"%s"' "$quoted"
}

# The value of one Environment= line of a unit quote_unit wrote, as it was before quoting.
unit_value() {
  sed -n "s/^Environment=\"$1=\\(.*\\)\"\$/\\1/p" "$2" 2>/dev/null | sed -e 's/%%/%/g' -e 's/\\\(.\)/\1/g'
}

# Refuses a setting holding a line break, a tab or any other control character, naming it ($1), never showing it.
plain() {
  case $2 in *[[:cntrl:]]*) fail "$1 holds a line break or another control character. Remove it, then run this again.";; esac
}

# Every value the host starts with is one line of plain text, so each stays one unit line, never two settings.
check_settings() {
  plain AFAR_RELAY_URL "${AFAR_RELAY_URL:-}"
  plain "The relay key" "${AFAR_RELAY_KEY:-}"
  plain AFAR_APP_ORIGIN "${AFAR_APP_ORIGIN:-}"
  plain CLAUDE_CONFIG_DIR "${CLAUDE_CONFIG_DIR:-}"
  plain HOME "$HOME"
  plain PATH "$PATH"
}

# One shell word, whatever the text holds.
shell_quote() {
  printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

# The variables the host starts with, in the order /afar keep-on writes them.
host_variables() {
  printf '%s\n' "AFAR_HOST=1"
  [ -z "${CLAUDE_CONFIG_DIR:-}" ] || printf '%s\n' "CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR"
  [ -z "${AFAR_RELAY_URL:-}" ] || printf '%s\n' "AFAR_RELAY_URL=$AFAR_RELAY_URL"
  [ -z "${AFAR_APP_ORIGIN:-}" ] || printf '%s\n' "AFAR_APP_ORIGIN=$AFAR_APP_ORIGIN"
  # A team relay's access key: only in the service's environment (a file only this user reads), never printed.
  [ -z "${AFAR_RELAY_KEY:-}" ] || printf '%s\n' "AFAR_RELAY_KEY=$AFAR_RELAY_KEY"
  # Afar's helper and Tailscale node by path, from --core-bin and --net-bin.
  [ -z "${AFAR_CORE_BIN:-}" ] || printf '%s\n' "AFAR_CORE_BIN=$AFAR_CORE_BIN"
  [ -z "${AFAR_NET_BIN:-}" ] || printf '%s\n' "AFAR_NET_BIN=$AFAR_NET_BIN"
  printf '%s\n' "AFAR_LAUNCH_DIR=$HOST_DIR" "AFAR_LAUNCH_PATH=$PATH" "AFAR_LAUNCH_ENGINE=$(find_claude)"
}

# The unit /afar keep-on writes (systemdUnit in login-item.ts), so keep-on and keep-off manage this one too.
host_unit() {
  printf '%s\n' '[Unit]' 'Description=Afar: keeps this computer reachable from your phone' '' '[Service]' 'Type=simple'
  host_variables | while IFS= read -r pair; do printf 'Environment=%s\n' "$(quote_unit "$pair")"; done
  printf 'ExecStart=/bin/sh %s\n' "$(quote_unit "$HOST_DIR/run.sh" command)"
  printf '%s\n' 'Restart=always' 'RestartSec=10' 'KillMode=process' '' '[Install]' 'WantedBy=default.target'
}

# Lingering starts this user's service manager at boot, with nobody logged in, and keeps it after logout.
linger() {
  user=$(id -un)
  [ "$(loginctl show-user "$user" --property=Linger --value 2>/dev/null)" = yes ] && return 0
  loginctl enable-linger --no-ask-password "$user" >/dev/null 2>&1 && return 0
  has sudo && sudo -n loginctl enable-linger "$user" >/dev/null 2>&1 && return 0
  return 1
}

keep_running() {
  step "4. Keeping Afar running in the background, through logout and restarts"
  private_dir "$CONFIG"
  private_dir "$HOST_DIR"
  private_dir "$LINKS"
  write_run_script
  has loginctl && { linger || say "   Lingering is off, so after a restart Afar waits for a login. An admin can turn it on: sudo loginctl enable-linger $(id -un)"; }
  [ -n "${XDG_RUNTIME_DIR:-}" ] || { XDG_RUNTIME_DIR=/run/user/$(id -u); export XDG_RUNTIME_DIR; }
  # Lingering just turned on starts the user's service manager: it gets a few seconds.
  tries=0
  while [ -d /run/systemd/system ] && has systemctl && ! systemctl --user show-environment >/dev/null 2>&1 && [ "$tries" -lt 5 ]; do
    sleep 1
    tries=$((tries + 1))
  done
  if has systemctl && systemctl --user show-environment >/dev/null 2>&1; then
    units=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user
    mkdir -p "$units"
    host_unit | private_file "$units/$UNIT.new"
    if cmp -s "$units/$UNIT.new" "$units/$UNIT" 2>/dev/null; then
      rm -f "$units/$UNIT.new"
      systemctl --user enable --now "$UNIT" >/dev/null 2>&1 || fail "could not start $UNIT. See: systemctl --user status $UNIT"
    else
      mv -f "$units/$UNIT.new" "$units/$UNIT"
      { systemctl --user daemon-reload && systemctl --user enable "$UNIT" >/dev/null 2>&1 && systemctl --user restart "$UNIT"; } ||
        fail "could not start $UNIT. See: systemctl --user status $UNIT"
    fi
    HOST_RUNS=systemd
    say "   Running as the systemd user service $UNIT."
    return
  fi
  # No user service manager (a container, or an init without systemd): started now, and at each boot by cron where there is one.
  # Its variables (a relay key among them) wait in a file only this user reads, never on a command line or in the crontab.
  host_variables | private_file "$HOST_DIR/host.env"
  HOST_RUNS=plain
  stop_plain
  start_plain
  if has crontab; then
    line="@reboot /bin/sh -c $(shell_quote "$HOST_START") $(shell_quote "$HOST_DIR/host.env") $(shell_quote "$HOST_DIR/run.sh") # afar-host"
    # cron reads an unescaped % as a line break, so a % in a path is written \%.
    line=$(printf '%s' "$line" | sed 's/%/\\%/g')
    { crontab -l 2>/dev/null | grep -v '# afar-host$' || true; printf '%s\n' "$line"; } | crontab -
    say "   No systemd here: started now, and again at each boot from your crontab."
  else
    say "   No systemd or cron here: started now, but not again after a restart. Run this script again after one."
  fi
}

# Exports each NAME=value line of the file in "$0" as it is (nothing in a value runs), then runs the host's loop, "$1".
HOST_START='while IFS= read -r v; do export "$v"; done < "$0" && exec /bin/sh "$1" loop'

# Starts the host's loop now, as cron does at boot.
start_plain() {
  command -v setsid >/dev/null && s=setsid || s=
  nohup $s /bin/sh -c "$HOST_START" "$HOST_DIR/host.env" "$HOST_DIR/run.sh" >/dev/null 2>&1 &
}

# Stops a host this script started without systemd (POSIX_STOP in login-item.ts).
stop_plain() {
  pid_file=$HOST_DIR/host.pid
  [ -f "$pid_file" ] || return 0
  p=$(cat "$pid_file"); case $p in ""|*[!0-9]*) return 0;; esac
  kill -TERM -- "-$p" 2>/dev/null || kill -TERM "$p" 2>/dev/null || true
  rm -f "$pid_file"
}

is_signed_in() {
  "$(find_claude)" auth status --json 2>/dev/null | grep -Eq '"loggedIn" *: *true'
}

sign_in() {
  if is_signed_in; then
    step "5. Claude Code is signed in to your Claude account."
    return
  fi
  step "5. Sign in to your own Claude account (once)"
  say "   Claude Code signs you in itself; Afar never sees the code or your account."
  say "   Run: claude"
  say "   Follow its first screens, sign in with your own account, then type /exit."
  say "   (Signed in before and only need to sign in again? claude auth login)"
  if [ -t 1 ] && [ -r /dev/tty ] && [ "${AFAR_SERVER_NO_SIGN_IN:-}" != 1 ]; then
    printf '   Start Claude Code now to sign in? [Y/n] '
    read -r answer </dev/tty || answer=n
    case $answer in [nN]*) ;; *) (cd "$HOME" && "$(find_claude)" </dev/tty) || true;; esac
  fi
  is_signed_in || say "   Not signed in yet. Do it before opening the link: the browser needs a signed-in Claude Code."
}

# Asks the background host for a link: an ask file in the private links folder, answered beside it (pairing/link.ts).
# A person typing in a terminal: a TTY on both standard input and output.
at_terminal() {
  [ -t 0 ] && [ -t 1 ]
}

# Asks the background host ($1, one JSON line) and prints its answer: an ask file in the private links folder,
# answered beside it (pairing/link.ts). Empty when it did not answer in time.
ask_host() {
  [ -d "$LINKS" ] || fail "Afar is not set up here yet. Run: sh afar-server.sh"
  id=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
  ask=$LINKS/$id.ask
  answer=$LINKS/$id.link
  (umask 077; set -C; printf '%s\n' "$1" > "$ask") || fail "could not ask for a link in $LINKS."
  waited=0
  reply=
  while [ "$waited" -lt "$LINK_WAIT" ]; do
    if [ -f "$answer" ]; then
      reply=$(cat "$answer")
      case $reply in *'}'*) break;; esac
    fi
    sleep 1
    waited=$((waited + 1))
  done
  rm -f "$ask" "$answer"
  printf '%s' "$reply"
}

# One JSON string field of an answer, its escapes read back ($1 the field, the answer on stdin).
field() {
  sed -n "s/.*\"$1\":\"\(\([^\"\\]\|\\\\.\)*\)\".*/\1/p" | sed -e 's/\\n/\n/g' -e 's/\\"/"/g' -e 's/\\\\/\\/g'
}

# A path or identity name as pair-link and --tailscale take it: plain letters, digits and URL punctuation only.
plain_word() {
  case $2 in ""|*[!A-Za-z0-9:/._-]*) fail "$1 takes an address like https://work.example.ts.net or a name like work (got $2).";; esac
}

# An identity's name: also its machine name and the first word of its public address.
identity_name() {
  case $1 in
    *[!a-z0-9-]*|-*|*-|"") fail "a Tailscale identity's name is lowercase letters, digits and inner hyphens, such as work (got $1).";;
  esac
  [ ${#1} -le 24 ] || fail "a Tailscale identity's name is at most 24 characters (got $1)."
}

pair_link() {
  # Only a person at a terminal makes a link, never a process without one (Claude's own Bash tool among them).
  # Each pairing by link is also noted on this server and told to every device paired before (docs/server.md).
  at_terminal || fail "pair-link makes a link only in a terminal a person types in (ssh -t). Run it there: sh afar-server.sh pair-link"
  if [ -n "$EACH" ]; then
    paths=$(ask_host '{"paths":true}' | sed -n 's/.*"paths":\[\(.*\)\].*/\1/p' | tr ',' '\n' | tr -d '"')
    [ -n "$paths" ] || fail "Afar's background Claude Code did not answer. Check it runs: systemctl --user status $UNIT"
    for path in $paths; do one_link "{\"via\":\"$path\"}"; done
    say ""
    say "Each link works once: send each person the one their network reaches (inside the office, the company relay)."
    return
  fi
  if [ -n "$VIA" ]; then one_link "{\"via\":\"$VIA\"}"; else one_link '{}'; fi
}

# Asks for one link ($1, the ask) and prints it, or fails saying why.
one_link() {
  text=$(ask_host "$1")
  url=$(printf '%s' "$text" | sed -n 's/.*"url":"\([^"]*\)".*/\1/p')
  error=$(printf '%s' "$text" | sed -n 's/.*"error":"\([^"]*\)".*/\1/p')
  if [ -z "$url" ]; then
    case ${error:-} in
      too-many) fail "two pairing links are already open. Use one, or wait 10 minutes.";;
      ticket-cap) fail "three pairing codes or links are already open for this server on the relay. Use one, or wait up to 10 minutes.";;
      relay-busy) fail "the relay is busy. Try again in a few minutes.";;
      relay-key) fail "the relay refused its access key. Run setup again with the right one (--relay-key-file).";;
      relay-unreachable) fail "Afar could not reach the relay. Check this server reaches it, then try again.";;
      unknown-path) fail "$VIA is not one of this server's ways in. See them with: sh afar-server.sh pair-link --each";;
      "") fail "Afar's background Claude Code did not answer. Check it runs: systemctl --user status $UNIT";;
      *) fail "no link could be made ($error). Try again in a few minutes.";;
    esac
  fi
  computer=$(printf '%s' "$text" | sed -n 's/.*"computer":"\([^"]*\)".*/\1/p')
  fingerprint=$(printf '%s' "$text" | sed -n 's/.*"fingerprint":"\([^"]*\)".*/\1/p')
  relay=$(printf '%s' "$text" | sed -n 's/.*"relay":"\([^"]*\)".*/\1/p')
  # The link's own time: 10 minutes, or 4 on a relay from before links (pairing/controller.ts).
  expires=$(printf '%s' "$text" | sed -n 's/.*"expiresAt":\([0-9][0-9]*\).*/\1/p')
  minutes=$(( (${expires:-0} / 1000 - $(date +%s) + 30) / 60 ))
  [ "$minutes" -gt 1 ] && minutes="$minutes minutes" || minutes="1 minute"
  step "Pairing link for $computer (key $fingerprint)${relay:+ through $relay}:"
  say "$url"
  say ""
  say "It works once, within $minutes. Send it only over a private channel: whoever opens it first"
  say "can use Claude Code on this server. The browser shows \"$computer\" and the key above before pairing."
  say "Lost or not used in time? Run: sh afar-server.sh pair-link"
}

# One JSON string, quoted: backslashes and double quotes escaped (check_settings refused control characters).
json_string() {
  printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
}

# `path add|remove|list`: the background host adds or removes a path (own-relay/paths.ts) and says what it did.
path_command() {
  case $PATH_VERB in
    list) ask='{"path":"list"}';;
    add|remove)
      [ -n "$PATH_URL" ] || fail "path $PATH_VERB needs a relay address, such as http://10.0.0.5:8788 or https://relay.example.com"
      relay_address "$PATH_URL" || fail "a path must be an https address, or http:// on a private network address (got $PATH_URL)."
      ask="{\"path\":\"$PATH_VERB\",\"url\":$(json_string "$PATH_URL")${AFAR_RELAY_KEY:+,\"key\":$(json_string "$AFAR_RELAY_KEY")}}";;
    *) fail "path takes add <address>, remove <address> or list.";;
  esac
  text=$(ask_host "$ask")
  said=$(printf '%s' "$text" | field text)
  [ -n "$said" ] || fail "Afar's background Claude Code did not answer. Check it runs: systemctl --user status $UNIT"
  printf '%s\n' "$said"
  case $text in *'"error"'*) exit 1;; esac
}

# Publishes the relay on this server through Tailscale, once per identity named: the background host sets each up
# (own-relay/net-accounts.ts) and answers its sign-in page, which only the person at this terminal sees.
publish_tailscale() {
  [ -n "$IDENTITIES" ] || return 0
  step "7. Publishing through Tailscale, no VPN needed for the people you pair"
  [ -n "${AFAR_NET_BIN:-}" ] || say "   No --net-bin: Afar uses the afar-net its release pins. Where it has none, run this again with --net-bin <path to afar-net>."
  if ! at_terminal; then
    say "   No terminal here, so no sign-in page was shown. In a terminal on this server (ssh -t), run for each: sh afar-server.sh tailscale <name>"
    return 0
  fi
  for name in $IDENTITIES; do one_identity "$name"; done
}

# One identity's setup, or where it stands when it is set up already; its page to open, for the person.
one_identity() {
  text=$(ask_host "{\"net\":\"$1\"}")
  said=$(printf '%s' "$text" | field text)
  [ -n "$said" ] || fail "Afar's background Claude Code did not answer. Check it runs: systemctl --user status $UNIT"
  say ""
  say "   Tailscale identity ${1:-afar}:"
  printf '%s\n' "$said" | sed 's/^/   /'
}

# Whether a relay's address may be used: any https one, and plain http:// only to a host that only a private
# network reaches. The same list as privateHttpHost in the mod (keep them identical): loopback; IPv4 10/8,
# 172.16/12, 192.168/16, 100.64/10, 169.254/16; IPv6 fc00::/7, fe80::/10; a single-label name, or a name ending
# in .local, .lan, .internal, .intranet, .corp, .home.arpa or .localhost.
relay_address() {
  case $1 in
    https://*) return 0;;
    http://*) ;;
    *) return 1;;
  esac
  case $1 in *[?#@]*) return 1;; esac
  rest=${1#http://}
  authority=${rest%%/*}
  case $authority in
    \[*\]*) host=${authority%%\]*}\];;
    *) host=${authority%%:*};;
  esac
  port=${authority#"$host"}
  case $port in "") ;; :|:*[!0-9]*) return 1;; esac
  private_host "$(printf '%s' "$host" | tr 'A-Z' 'a-z')"
}

# True for a lowercase host on the list above. An IPv4 address counts only as four plain decimal numbers,
# and an IPv6 one only with its first group written in full, so a browser reads either the same way.
private_host() {
  case $1 in
    \[*\])
      v6=${1#\[}; v6=${v6%\]}
      case $v6 in ""|*[!0-9a-f:]*) return 1;; esac
      case $v6 in ::1|f[cd][0-9a-f][0-9a-f]:*|fe[89ab][0-9a-f]:*) return 0;; esac
      return 1;;
    *[!0-9.]*) ;;
    *) private_ipv4 "$1"; return;;
  esac
  case $1 in ""|*[!a-z0-9.-]*|.*|*.|*..*|-*|*-) return 1;; esac
  case $1 in
    *.local|*.lan|*.internal|*.intranet|*.corp|*.home.arpa|*.localhost) return 0;;
    *.*) return 1;;
    # One label: a browser reads one of only digits, or 0x and hex digits, as an IPv4 address.
    *[!0-9]*) case $1 in 0x*) case ${1#0x} in *[!0-9a-f]*) return 0;; esac; return 1;; esac; return 0;;
  esac
  return 1
}

private_ipv4() {
  case $1 in .*|*.|*..*) return 1;; esac
  saved_ifs=$IFS
  IFS=.
  # shellcheck disable=SC2086
  set -- $1
  IFS=$saved_ifs
  [ $# -eq 4 ] || return 1
  for octet do
    case $octet in 0|[1-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5]) ;; *) return 1;; esac
  done
  case $1 in 127|10) return 0;; esac
  case $1.$2 in 192.168|169.254) return 0;; esac
  [ "$1" = 172 ] && [ "$2" -ge 16 ] && [ "$2" -le 31 ] && return 0
  [ "$1" = 100 ] && [ "$2" -ge 64 ] && [ "$2" -le 127 ] && return 0
  return 1
}

check_relay() {
  [ -z "${AFAR_RELAY_URL:-}" ] || relay_address "$AFAR_RELAY_URL" ||
    fail "the relay must be an https address, like https://relay.example.com, or http:// on a private network address such as http://10.0.0.5:8787 (got $AFAR_RELAY_URL)."
}

# The relay and key an earlier setup put in the unit, when neither --relay nor AFAR_RELAY_URL names one.
kept_relay() {
  [ -z "${AFAR_RELAY_URL:-}" ] || return 0
  unit_file=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$UNIT
  AFAR_RELAY_URL=$(unit_value AFAR_RELAY_URL "$unit_file" || true)
  [ -n "${AFAR_RELAY_KEY:-}" ] || AFAR_RELAY_KEY=$(unit_value AFAR_RELAY_KEY "$unit_file" || true)
}

# The relay named by --relay or AFAR_RELAY_URL, else the one an earlier setup put in the unit; checked before anything is written.
choose_relay() {
  kept_relay
  check_settings
  [ -z "${AFAR_RELAY_KEY:-}" ] || export AFAR_RELAY_KEY
  [ -n "$AFAR_RELAY_URL" ] || { unset AFAR_RELAY_URL; return 0; }
  AFAR_RELAY_URL=${AFAR_RELAY_URL%/}
  export AFAR_RELAY_URL
  check_relay
  has curl || return 0
  curl -fsS --max-time 15 "$AFAR_RELAY_URL/v1/info" 2>/dev/null | grep -q '"afar"' ||
    fail "$AFAR_RELAY_URL is not an Afar relay that answers: $AFAR_RELAY_URL/v1/info gave no Afar answer."
}

setup() {
  check_system
  install_packages
  choose_programs
  choose_marketplace
  choose_relay
  install_claude
  install_afar
  keep_running
  accept_helper
  sign_in
  step "6. Pairing a browser"
  if at_terminal; then pair_link; else say "   No terminal here, so no link was made. In a terminal on this server (ssh -t), run: sh afar-server.sh pair-link"; fi
  publish_tailscale
}

command=setup
while [ $# -gt 0 ]; do
  case $1 in
    --relay) [ $# -ge 2 ] || fail "--relay needs an address"; AFAR_RELAY_URL=$2; shift 2;;
    --relay=*) AFAR_RELAY_URL=${1#--relay=}; shift;;
    --relay-key) [ $# -ge 2 ] || fail "--relay-key needs a key"; AFAR_RELAY_KEY=$2; shift 2;;
    --relay-key=*) AFAR_RELAY_KEY=${1#--relay-key=}; shift;;
    --relay-key-file) [ $# -ge 2 ] || fail "--relay-key-file needs a file"; key_file=$2; shift 2;;
    --marketplace) [ $# -ge 2 ] || fail "--marketplace needs a folder or owner/repo"; MARKETPLACE=$2; MARKETPLACE_GIVEN=1; shift 2;;
    --marketplace=*) MARKETPLACE=${1#--marketplace=}; MARKETPLACE_GIVEN=1; shift;;
    --core-bin) [ $# -ge 2 ] || fail "--core-bin needs the path of afar-core"; AFAR_CORE_BIN=$2; CORE_ACCEPT=1; shift 2;;
    --core-bin=*) AFAR_CORE_BIN=${1#--core-bin=}; CORE_ACCEPT=1; shift;;
    --net-bin) [ $# -ge 2 ] || fail "--net-bin needs the path of afar-net"; AFAR_NET_BIN=$2; shift 2;;
    --net-bin=*) AFAR_NET_BIN=${1#--net-bin=}; shift;;
    # A name is optional: the first identity is "afar".
    --tailscale|tailscale)
      [ "$1" = tailscale ] && command=tailscale
      case ${2:-} in ""|-*|setup|pair-link|unit) name=afar; shift;; *) name=$2; shift 2;; esac
      identity_name "$name"
      IDENTITIES=$(printf '%s\n%s' "$IDENTITIES" "$name" | sed '/^$/d' | awk '!seen[$0]++');;
    --tailscale=*) name=${1#--tailscale=}; identity_name "$name"; IDENTITIES=$(printf '%s\n%s' "$IDENTITIES" "$name" | sed '/^$/d' | awk '!seen[$0]++'); shift;;
    --via) [ $# -ge 2 ] || fail "--via needs an address or an identity's name"; plain_word --via "$2"; VIA=$2; shift 2;;
    --each) EACH=1; shift;;
    path) command=path; PATH_VERB=${2:-}; PATH_URL=${3:-}; [ $# -ge 3 ] && shift 3 || shift $#;;
    setup|pair-link|unit) command=$1; shift;;
    *) say "usage: sh afar-server.sh [setup | pair-link [--via <address or name> | --each] | tailscale [name] | path add|remove <address> | path list | unit] [--relay https://relay.example.com] [--relay-key-file FILE | --relay-key KEY] [--tailscale [name]]... [--marketplace <folder | owner/repo>] [--core-bin PATH] [--net-bin PATH]"; exit 2;;
  esac
done
# A key from a file stays off every command line, where others on the server could see it.
if [ -n "${key_file:-}" ]; then
  { IFS= read -r AFAR_RELAY_KEY || [ -n "$AFAR_RELAY_KEY" ]; } 2>/dev/null < "$key_file" || fail "could not read a key from $key_file."
  AFAR_RELAY_KEY=${AFAR_RELAY_KEY%"$(printf '\r')"}
fi

case $command in
  setup) setup;;
  pair-link) pair_link;;
  path) check_settings; path_command;;
  tailscale) at_terminal || fail "tailscale shows a sign-in page only in a terminal a person types in (ssh -t)."; publish_tailscale;;
  unit) PATH=$HOME/.local/bin:$PATH; choose_programs; kept_relay; check_settings; check_relay; host_unit;;
esac
