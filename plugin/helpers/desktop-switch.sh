#!/bin/sh
# Moves Claude Desktop to another of the person's accounts on macOS and Linux
# (docs/accounts.md, "Claude Desktop"); desktop-switch.ps1 is the same on
# Windows. Afar starts it in a window of its own, since Claude Desktop, and the
# session that asked, close before anything moves. It waits for Claude Desktop
# to quit (on macOS it asks the app to quit, as Cmd+Q does), sets Desktop's data
# folder aside under the account's own name, puts the chosen account's folder
# in its place, opens Claude Desktop again and reopens the conversation where it
# can. Nothing is ever deleted: each step is a rename on the same disk, and a
# failed second rename puts the first one back. $1 is a one-use file of shell
# assignments Afar wrote, each value quoted.
params=$1
[ -f "$params" ] || { echo "Afar: no switch to make."; exit 1; }
. "$params"
rm -f -- "$params"

say() {
  printf '%s\n' "$1"
  [ -n "$log" ] && printf '%s %s\n' "$(date +%Y-%m-%dT%H:%M:%S)" "$1" >>"$log" 2>/dev/null
  return 0
}

finish() {
  if [ "$auto_close" != 1 ]; then
    printf '\nPress Enter to close this window. '
    read -r _ || true
  fi
  exit "$1"
}

# A folder of its own, not a link to somewhere else.
plain_folder() { [ -d "$1" ] && [ ! -L "$1" ]; }

# Every running program with its arguments, one a line.
processes() { ps -A -o args= 2>/dev/null; }

# Claude Desktop runs while its main process does, while any process runs its
# program (every window of it does), or while any program runs from its data
# folder (the Claude Code it started), which would keep writing to the folder
# after it moved.
desktop_running() {
  if [ "$1" = pid ] && [ -n "$desktop_pid" ] && kill -0 "$desktop_pid" 2>/dev/null; then
    [ -z "$desktop_exe" ] && return 0
    ps -o args= -p "$desktop_pid" 2>/dev/null | grep -qF -- "$desktop_exe" && return 0
  fi
  # The values go to awk in its environment: on its command line they would match awk itself.
  processes | AFAR_DATA="$data/" AFAR_EXE="$desktop_exe" AFAR_SAME="$same_exe" awk '
    index($0, ENVIRON["AFAR_DATA"]) { found = 1 }
    ENVIRON["AFAR_SAME"] == 1 && ENVIRON["AFAR_EXE"] != "" && index($0, ENVIRON["AFAR_EXE"]) == 1 { found = 1 }
    END { exit found ? 0 : 1 }'
}

wait_quit() {
  waited=0
  while desktop_running "$1"; do
    [ "$waited" -ge "$wait_seconds" ] && return 1
    sleep 2
    waited=$((waited + 2))
  done
  sleep 2
  return 0
}

ask_quit() {
  if [ -n "$mac_app" ] && command -v osascript >/dev/null 2>&1; then
    osascript -e "tell application \"$mac_app\" to quit" >/dev/null 2>&1 || say "$quit_hint"
  else
    say "$quit_hint"
  fi
}

# Desktop's folder goes to $1, then $2 (if any) takes its place. On any
# failure nothing is left half done: what moved is moved back.
switch_folders() {
  aside=$1 incoming=$2
  plain_folder "$data" || { say "Claude Desktop's folder is not where Afar expected ($data). Nothing changed."; return 1; }
  [ -e "$aside" ] || [ -L "$aside" ] && { say "$aside already exists, so Afar left everything as it was."; return 1; }
  if [ -n "$incoming" ] && ! plain_folder "$incoming"; then
    say "The folder for $label is missing ($incoming). Nothing changed."
    return 1
  fi
  mv -- "$data" "$aside" || { say "Afar couldn't move the folder, so nothing changed."; return 1; }
  if [ -n "$incoming" ] && ! mv -- "$incoming" "$data"; then
    if mv -- "$aside" "$data"; then say "Afar couldn't put $label in place, so it put everything back."
    else say "Afar couldn't put either folder back. Your previous Claude Desktop folder is in $aside: rename it to $data."
    fi
    return 1
  fi
  return 0
}

# Use Perl's core JSON parser on macOS and Linux. The switch can still go
# ahead without it. Keep file contents and parser errors out of the log.
copy_sidebar_entry() {
  [ -n "$resume_id" ] || { say 'Sidebar: no session to resume.'; return; }
  command -v perl >/dev/null 2>&1 || { say 'Sidebar: no Perl JSON reader.'; return; }
  result=$(perl -MJSON::PP -MFcntl=:DEFAULT - "$park/claude-code-sessions" "$data/claude-code-sessions" "$resume_id" "$data/config.json" 2>/dev/null <<'PERL'
use strict;
use warnings;
my ($source, $dest, $id, $config) = @ARGV;

sub skip { print $_[0]; exit 0 }
sub children {
  my ($dir) = @_;
  opendir my $dh, $dir or die;
  return grep { $_ ne '.' && $_ ne '..' } readdir $dh;
}
sub folders {
  my ($dir) = @_;
  return grep { -d $_ } map { "$dir/$_" } children($dir);
}

-d $source && !-l $source or skip 'no matching entry.';
my ($name, $bytes);
ACCOUNT: for my $account (folders($source)) {
  next if -l $account;
  for my $org (folders($account)) {
    next if -l $org;
    for my $file (children($org)) {
      next unless $file =~ /\Alocal_.*\.json\z/ && -f "$org/$file" && !-l "$org/$file";
      open my $in, '<:raw', "$org/$file" or next;
      local $/;
      my $raw = <$in>;
      my $entry = eval { decode_json($raw) };
      next unless ref($entry) eq 'HASH' && ($entry->{cliSessionId} // '') eq $id;
      ($name, $bytes) = ($file, $raw);
      last ACCOUNT;
    }
  }
}
defined $name or skip 'no matching entry.';
-d $dest && !-l $dest or skip 'no sessions folder.';
# Sessions sit under each account's id; the one opening next is the account
# config.json last ran on. Take only that id from it: it holds sign-in data.
my @accounts = folders($dest);
my $named;
if (open my $cf, '<:raw', $config) {
  local $/;
  ($named) = <$cf> =~ /"lastKnownAccountUuid"\s*:\s*"([0-9a-fA-F-]{36})"/;
}
my ($account) = defined $named ? grep { $_ eq "$dest/$named" } @accounts : ();
$account //= $accounts[0] if @accounts == 1;
defined $account && !-l $account or skip 'could not tell which account folder.';
my @orgs = folders($account);
@orgs == 1 && !-l $orgs[0] or skip 'expected exactly one organization folder.';
$dest = $orgs[0];
sysopen my $out, "$dest/$name", O_WRONLY | O_CREAT | O_EXCL, 0600
  or $!{EEXIST} ? skip 'kept the existing entry.' : die;
print $out $bytes or die;
close $out or die;
print 'copied the entry.';
PERL
  ) || result='could not copy the entry.'
  say "Sidebar: $result"
}

start_desktop() {
  [ "$launch_n" -gt 0 ] 2>/dev/null || return 0
  set --
  i=1
  while [ "$i" -le "$launch_n" ]; do
    eval "set -- \"\$@\" \"\$launch_$i\""
    i=$((i + 1))
  done
  if command -v setsid >/dev/null 2>&1; then setsid "$@" >/dev/null 2>&1 &
  else nohup "$@" >/dev/null 2>&1 &
  fi
}

wait_up() {
  [ "$same_exe" = 1 ] && [ -n "$desktop_exe" ] || return 0
  waited=0
  while [ "$waited" -lt 90 ]; do
    if processes | AFAR_EXE="$desktop_exe" awk 'index($0, ENVIRON["AFAR_EXE"]) == 1 { found = 1 } END { exit found ? 0 : 1 }'; then
      sleep 8
      return 0
    fi
    sleep 1
    waited=$((waited + 1))
  done
}

# `claude --desktop --resume`, which Claude Code allows only where it is
# signed in to a Claude account: each Claude Code Afar knows of is tried, the
# default one first, then each signed-in profile.
open_conversation() {
  [ -n "$resume_id" ] || return 0
  where=$resume_cwd
  [ -d "$where" ] || where=$HOME
  i=1
  while [ "$i" -le "${claude_n:-0}" ]; do
    eval "path=\$claude_${i}_path config=\$claude_${i}_config"
    if [ -n "$path" ]; then
      if [ -n "$config" ]; then
        (cd -- "$where" && DISABLE_AUTOUPDATER=1 CLAUDE_CONFIG_DIR=$config "$path" --desktop --resume "$resume_id") && {
          say "Reopened the conversation in Claude Desktop."; return 0; }
      else
        (cd -- "$where" && unset CLAUDE_CONFIG_DIR && DISABLE_AUTOUPDATER=1 "$path" --desktop --resume "$resume_id") && {
          say "Reopened the conversation in Claude Desktop."; return 0; }
      fi
    fi
    i=$((i + 1))
  done
  say "To continue the conversation, start a session in Claude Desktop and type /resume, then pick it."
}

say "Afar is moving Claude Desktop to $label."
desktop_running pid && ask_quit
wait_quit pid || { say "Claude Desktop is still open, so nothing changed."; finish 2; }
switch_folders "$park" "$target" || finish 1
copy_sidebar_entry
say "Done. Opening Claude Desktop..."
start_desktop
wait_up
open_conversation

[ "$auto_close" = 1 ] || [ -z "$undo_park" ] && finish 0
printf '\nTo go back to the account you were on, quit Claude Desktop and press Enter here. Otherwise close this window.\n'
read -r _ || exit 0
say "Going back..."
desktop_running any && ask_quit
wait_quit any || { say "Claude Desktop is still open, so nothing changed."; finish 2; }
# A new sign-in Desktop never got to make has no folder to set aside: the previous one only goes back.
if [ ! -e "$data" ]; then
  mv -- "$park" "$data" || { say "Afar couldn't put your previous folder back. It is in $park: rename it to $data."; finish 1; }
else
  switch_folders "$undo_park" "$park" || finish 1
fi
say "Back where you were. Opening Claude Desktop..."
start_desktop
exit 0
