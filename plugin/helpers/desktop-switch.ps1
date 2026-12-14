# Moves Claude Desktop to another of the person's accounts (docs/accounts.md,
# "Claude Desktop"). Afar starts it in a window of its own, since Claude
# Desktop, and the session that asked, close before anything moves. It waits
# for the person to quit Claude Desktop, sets Desktop's data folder aside under
# the account's own name, puts the chosen account's folder in its place, opens
# Claude Desktop again and reopens the conversation where it can. Nothing is
# ever deleted: each step is a rename on the same disk, and a failed second
# rename puts the first one back. -Params names a one-use JSON file Afar wrote.
param([Parameter(Mandatory = $true)][string]$Params)

$ErrorActionPreference = 'Stop'
$p = Get-Content -LiteralPath $Params -Raw -Encoding UTF8 | ConvertFrom-Json
Remove-Item -LiteralPath $Params -ErrorAction SilentlyContinue

function Say([string]$text) {
  Write-Host $text
  if ($p.log) { Add-Content -LiteralPath $p.log -Encoding UTF8 -Value ((Get-Date).ToString('s') + ' ' + $text) -ErrorAction SilentlyContinue }
}

function Finish([int]$code) {
  if (-not $p.autoClose) {
    Write-Host ''
    Read-Host 'Press Enter to close this window' | Out-Null
  }
  exit $code
}

# A folder of its own, not a link or junction to somewhere else.
function Test-PlainFolder([string]$path) {
  if (-not (Test-Path -LiteralPath $path -PathType Container)) { return $false }
  $item = Get-Item -LiteralPath $path -Force
  return -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

# Claude Desktop runs while its main process does, while any process has its
# program (every window of it does), or while any program runs from its data
# folder (the Claude Code it started): Windows refuses to move a folder in use.
function Test-DesktopRunning([bool]$byPid) {
  if ($byPid -and $p.desktopPid) {
    $main = Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$p.desktopPid) -ErrorAction SilentlyContinue
    if ($main -and (-not $p.desktopExe -or $main.ExecutablePath -eq $p.desktopExe)) { return $true }
  }
  $inside = $p.data.TrimEnd('\') + '\'
  foreach ($process in @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)) {
    $exe = $process.ExecutablePath
    if (-not $exe) { continue }
    if ($exe.StartsWith($inside, [StringComparison]::OrdinalIgnoreCase)) { return $true }
    if ($p.sameExe -and $p.desktopExe -and $exe -eq $p.desktopExe) { return $true }
  }
  return $false
}

function Wait-DesktopQuit([bool]$byPid) {
  $until = (Get-Date).AddSeconds([int]$p.waitSeconds)
  while (Test-DesktopRunning $byPid) {
    if ((Get-Date) -gt $until) { return $false }
    Start-Sleep -Milliseconds 1500
  }
  Start-Sleep -Seconds 2
  return $true
}

# A rename on one disk: retried for a while, since Windows keeps a folder busy
# for a moment after the last program in it closes.
function Move-Folder([string]$from, [string]$to) {
  for ($i = 0; $i -lt 30; $i++) {
    try { [IO.Directory]::Move($from, $to); return $true } catch { Start-Sleep -Seconds 1 }
  }
  return $false
}

# Desktop's folder goes to $aside, then $incoming (if any) takes its place. On
# any failure nothing is left half done: what moved is moved back.
function Switch-Folders([string]$aside, [string]$incoming) {
  if (-not (Test-PlainFolder $p.data)) { Say "Claude Desktop's folder is not where Afar expected ($($p.data)). Nothing changed."; return $false }
  if (Test-Path -LiteralPath $aside) { Say "$aside already exists, so Afar left everything as it was."; return $false }
  if ($incoming -and -not (Test-PlainFolder $incoming)) { Say "The folder for $($p.label) is missing ($incoming). Nothing changed."; return $false }
  if (-not (Move-Folder $p.data $aside)) { Say 'Windows would not let Afar move the folder, so nothing changed. Is a program still using it?'; return $false }
  if ($incoming -and -not (Move-Folder $incoming $p.data)) {
    if (Move-Folder $aside $p.data) { Say "Afar couldn't put $($p.label) in place, so it put everything back." }
    else { Say "Afar couldn't put either folder back. Your previous Claude Desktop folder is in ${aside}: rename it to $($p.data)." }
    return $false
  }
  return $true
}

# Only the session being resumed belongs in the other account's Code sidebar.
# Leave the original in place, even if Desktop already knows the session.
function Find-SidebarEntry([string]$root, [string]$sessionId) {
  if (-not (Test-PlainFolder $root)) { return }
  foreach ($account in Get-ChildItem -LiteralPath $root -Force -Directory) {
    if (-not (Test-PlainFolder $account.FullName)) { continue }
    foreach ($org in Get-ChildItem -LiteralPath $account.FullName -Force -Directory) {
      if (-not (Test-PlainFolder $org.FullName)) { continue }
      foreach ($file in Get-ChildItem -LiteralPath $org.FullName -Force -File -Filter 'local_*.json') {
        if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        try {
          # PowerShell unwraps single-item arrays and normally ignores key case.
          $raw = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8
          if (-not $raw.TrimStart().StartsWith('{')) { continue }
          $entry = $raw | ConvertFrom-Json
          if ($entry.PSObject.Properties.Name -ccontains 'cliSessionId' -and
              $entry.cliSessionId -is [string] -and $entry.cliSessionId.Equals($sessionId)) { return $file }
        } catch { continue }
      }
    }
  }
}

# Desktop keeps the sessions of every account that ever signed in to a folder,
# each under that account's id. The one opening next is the account its
# config.json last ran on. Only that id is taken from the file, which also
# holds sign-in data. With a single account folder no id is needed.
function Find-AccountFolder([string]$root) {
  $folders = @(Get-ChildItem -LiteralPath $root -Force -Directory)
  $id = $null
  try {
    $match = [regex]::Match([IO.File]::ReadAllText((Join-Path $p.data 'config.json')),
      '"lastKnownAccountUuid"\s*:\s*"([0-9a-fA-F-]{36})"')
    if ($match.Success) { $id = $match.Groups[1].Value }
  } catch { }
  $named = @($folders | Where-Object { $id -and $_.Name -eq $id })
  $found = if ($named.Count -eq 1) { $named[0] } elseif ($folders.Count -eq 1) { $folders[0] }
  if ($found -and (Test-PlainFolder $found.FullName)) { return $found }
}

function Copy-SidebarEntry {
  if (-not $p.resume.sessionId) { Say 'Sidebar: no session to resume.'; return }
  try {
    $file = Find-SidebarEntry (Join-Path $p.park 'claude-code-sessions') $p.resume.sessionId
    if (-not $file) { Say 'Sidebar: no matching entry.'; return }
    $root = Join-Path $p.data 'claude-code-sessions'
    if (-not (Test-PlainFolder $root)) { Say 'Sidebar: no sessions folder.'; return }
    $account = Find-AccountFolder $root
    if (-not $account) { Say 'Sidebar: could not tell which account folder.'; return }
    $orgs = @(Get-ChildItem -LiteralPath $account.FullName -Force -Directory)
    if ($orgs.Count -ne 1 -or -not (Test-PlainFolder $orgs[0].FullName)) {
      Say 'Sidebar: expected exactly one organization folder.'
      return
    }
    $dest = Join-Path $orgs[0].FullName $file.Name
    if (Test-Path -LiteralPath $dest) { Say 'Sidebar: kept the existing entry.'; return }
    [IO.File]::Copy($file.FullName, $dest, $false)
    Say 'Sidebar: copied the entry.'
  } catch { Say 'Sidebar: could not copy the entry.' }
}

function Start-Desktop {
  $launch = @($p.launch)
  if ($launch.Count -eq 0) { return }
  if ($launch.Count -eq 1) { Start-Process -FilePath $launch[0]; return }
  # Start-Process joins its arguments with spaces: one holding a space is quoted.
  $rest = @($launch[1..($launch.Count - 1)] | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } })
  Start-Process -FilePath $launch[0] -ArgumentList $rest
}

function Wait-DesktopUp {
  if (-not $p.sameExe -or -not $p.desktopExe) { return }
  $until = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $until) {
    if (@(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -eq $p.desktopExe }).Count -gt 0) {
      Start-Sleep -Seconds 8
      return
    }
    Start-Sleep -Seconds 1
  }
}

# `claude --desktop --resume`, which Claude Code allows only where it is
# signed in to a Claude account: each Claude Code Afar knows of is tried, the
# default one first, then each signed-in profile.
function Open-Conversation {
  if (-not $p.resume) { return }
  $kept = $env:CLAUDE_CONFIG_DIR
  $env:DISABLE_AUTOUPDATER = '1'
  $where = if ($p.resume.cwd -and (Test-Path -LiteralPath $p.resume.cwd -PathType Container)) { $p.resume.cwd } else { $HOME }
  foreach ($claude in @($p.claudes)) {
    if (-not $claude.path) { continue }
    if ($claude.configDir) { $env:CLAUDE_CONFIG_DIR = $claude.configDir } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
    Push-Location -LiteralPath $where
    try {
      & $claude.path --desktop --resume $p.resume.sessionId
      $code = $LASTEXITCODE
    } catch { $code = 1 } finally { Pop-Location }
    if ($code -eq 0) {
      if ($kept) { $env:CLAUDE_CONFIG_DIR = $kept } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
      Say "Reopened the conversation in Claude Desktop."
      return
    }
  }
  if ($kept) { $env:CLAUDE_CONFIG_DIR = $kept } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
  Say "To continue the conversation, start a session in Claude Desktop and type /resume, then pick it."
}

Say "Afar is moving Claude Desktop to $($p.label)."
if (Test-DesktopRunning $true) { Say $p.quitHint }
if (-not (Wait-DesktopQuit $true)) { Say 'Claude Desktop is still open, so nothing changed.'; Finish 2 }
if (-not (Switch-Folders $p.park $p.target)) { Finish 1 }
Copy-SidebarEntry
Say 'Done. Opening Claude Desktop...'
Start-Desktop
Wait-DesktopUp
Open-Conversation

if ($p.autoClose -or -not $p.undoPark) { Finish 0 }
Write-Host ''
Write-Host "To go back to the account you were on, quit Claude Desktop and press Enter here. Otherwise close this window."
Read-Host | Out-Null
Say 'Going back...'
if (Test-DesktopRunning $false) { Say $p.quitHint }
if (-not (Wait-DesktopQuit $false)) { Say 'Claude Desktop is still open, so nothing changed.'; Finish 2 }
# A new sign-in Desktop never got to make has no folder to set aside: the previous one only goes back.
if (-not (Test-Path -LiteralPath $p.data)) {
  if (-not (Move-Folder $p.park $p.data)) { Say "Afar couldn't put your previous folder back. It is in $($p.park): rename it to $($p.data)."; Finish 1 }
} elseif (-not (Switch-Folders $p.undoPark $p.park)) { Finish 1 }
Say 'Back where you were. Opening Claude Desktop...'
Start-Desktop
exit 0
