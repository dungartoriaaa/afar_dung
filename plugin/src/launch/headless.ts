import type { EngineInterface } from 'claude-code'
import { removeFile } from '../compat/files'
import { host, shell } from '../compat/host'
import { hasUnapprovedServers, WITHOUT_PROJECT_SOURCE } from './project-servers'
import { claudeHome } from './projects'
import type { LaunchSettings } from './settings'
import {
  claudeArguments, dropPattern, launchEngine, openTerminal, POSIX_CLEAN, POSIX_PROMPT_FILE, windowsProgram, type LaunchOptions, type Launched,
} from './terminal'

// A session with no window, for the home folder. Claude Code asks about that
// folder at every interactive start and keeps no yes ("This is your home
// folder, so Yes lasts for this session only", on 2.1.287 and 2.1.335), so a
// terminal opened from the phone would wait on that question with nobody at
// it. `claude -p` with stream-json input, the way Claude Desktop starts Claude
// Code, asks nothing: the person answered on the phone, for this one session,
// and nothing is recorded. Afar loads in it as in any session and takes the
// phone's prompts, decisions and stop; a permission no hook answers is
// refused there, never granted. A small runner holds its input open, writes
// the first prompt there at once (so it runs as soon as Claude Code is up,
// with no round trip to the phone), reads and drops its output, and ends it
// after IDLE_MS without a turn.

/** Set in the process for its Afar, which tells phones the session has no window. */
export const HEADLESS_VARIABLE = 'AFAR_HEADLESS'
/**
 * The file the session's Afar writes the time to (seconds since the epoch) as
 * a turn starts, a phone's prompt among them, which writes nothing to the
 * output before Claude's first answer: the runner counts the idle time from it too.
 */
export const BEAT_VARIABLE = 'AFAR_HEADLESS_BEAT'
/** How long a session with no window stays after its last turn, or with none since it started. */
export const IDLE_MS = 30 * 60_000
/** Print mode reading stream-json, which 2.1.287 to 2.1.335 take only with stream-json output and --verbose. */
export const HEADLESS_ARGS = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] as const

/** Sessions started with no window, by id: a `-p` run Afar started for a person is no script (conversations.ts, views/closed.ts). */
const MARK = 'launch.headless.'

/** A session id Claude Code takes, and nothing a shell could read as more. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Claude Code's arguments: plain words (flags and session ids), and the JSON
 * that turns Afar on (`afar`), which only Windows' command line quotes
 * (windowsLine). `withoutProject` when a `.mcp.json` server waits for the
 * person's yes, which print mode would take as given (launch/project-servers.ts).
 */
export function headlessArguments(sessionId: string, resume?: string, withoutProject = false, settings?: LaunchSettings,
  afar?: string): string[] {
  return ['-p', ...claudeArguments(sessionId, resume, settings, afar), ...HEADLESS_ARGS, ...(withoutProject ? WITHOUT_PROJECT_SOURCE : [])]
}

/** One command line as a Windows program splits it: a word with a space or a quote is quoted, its quotes escaped. */
export function windowsLine(args: readonly string[]): string {
  return args.map(arg => (/^[^\s"]+$/.test(arg) ? arg : '"' + arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"')).join(' ')
}

/**
 * Past this the first input line stays out of a Windows variable (32,767
 * characters at most): the session starts without it and the phone sends it.
 */
const INPUT_MOST = 30_000

/**
 * The first prompt as stream-json input takes a user message: one line, in
 * ASCII alone (every other character escaped), so no console code page can
 * change it on its way. Undefined when it would not fit.
 */
export function firstInput(prompt: string): string | undefined {
  const line = JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })
    .replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
  return line.length <= INPUT_MOST ? line : undefined
}

/**
 * Windows: starts the runner in a hidden PowerShell and returns at once. The
 * runner's text and its values travel in variables, which the new PowerShell
 * inherits, so nothing is ever spliced into a command line. Start-Process
 * (ShellExecute) passes the runner none of this PowerShell's handles: one
 * started by Process.Start inherits the pipes `$.process.run` reads, which
 * then stay open until the session ends and the start times out as failed.
 */
export const WINDOWS_HEADLESS_START = [
  "$ErrorActionPreference = 'Stop'",
  "$shell = $env:SystemRoot + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'",
  "Start-Process -FilePath $shell -WindowStyle Hidden -ArgumentList '-NoProfile -NonInteractive -Command & ([scriptblock]::Create($env:AFAR_LAUNCH_RUNNER))'",
].join('\n')

/**
 * The Windows runner: drops the session's variables (its own AFAR_LAUNCH_*
 * among them, once read), starts Claude Code with a pipe for its input that it
 * holds open, reads its stream-json output line by line, and closes that pipe
 * once no turn has run or started (the beat file) for the idle time: Claude
 * Code then ends by itself.
 */
export const WINDOWS_HEADLESS_RUNNER = [
  "$ErrorActionPreference = 'Stop'",
  '$claude = $env:AFAR_LAUNCH_CLAUDE; $folder = $env:AFAR_LAUNCH_FOLDER; $line = $env:AFAR_LAUNCH_ARGS',
  '$drop = $env:AFAR_LAUNCH_DROP; $idle = [double]$env:AFAR_LAUNCH_IDLE; $first = $env:AFAR_LAUNCH_INPUT; $status = $env:AFAR_LAUNCH_STATUS',
  "foreach ($name in @(Get-ChildItem Env: | ForEach-Object Name)) { if ($name -match $drop) { Remove-Item -LiteralPath ('Env:' + $name) } }",
  "$env:" + HEADLESS_VARIABLE + " = '1'",
  '$beat = [System.IO.Path]::GetTempFileName()',
  '$env:' + BEAT_VARIABLE + ' = $beat',
  '$info = New-Object System.Diagnostics.ProcessStartInfo',
  '$info.FileName = $claude',
  '$info.Arguments = $line',
  '$info.WorkingDirectory = $folder',
  '$info.UseShellExecute = $false',
  '$info.CreateNoWindow = $true',
  '$info.RedirectStandardInput = $true',
  '$info.RedirectStandardOutput = $true',
  '$info.RedirectStandardError = $true',
  '$process = [System.Diagnostics.Process]::Start($info)',
  '$err = $process.StandardError.ReadToEndAsync()',
  'if ($first) { $process.StandardInput.WriteLine($first); $process.StandardInput.Flush() }',
  '$busy = $false; $since = [DateTime]::UtcNow; $closed = $false; $told = $false',
  '$read = $process.StandardOutput.ReadLineAsync()',
  'while ($true) {',
  '  if ($read.Wait(15000)) {',
  '    $text = $read.Result',
  '    if ($null -eq $text) { break }',
  "    if ($text.StartsWith('{\"type\":\"result\"')) { $busy = $false; $since = [DateTime]::UtcNow",
  // The first turn's end tells the start's outcome (startOutcome): up, or its error line.
  "      if (-not $told) { $told = $true; $said = if ($text.Contains('\"is_error\":true')) { $text } else { 'up' }; [System.IO.File]::WriteAllText($status, $said) } }",
  "    elseif ($text.StartsWith('{\"type\":\"assistant\"') -or $text.StartsWith('{\"type\":\"user\"')) { $busy = $true; $since = [DateTime]::UtcNow }",
  '    $read = $process.StandardOutput.ReadLineAsync()',
  '  }',
  // Looked at after every line too: other lines (a status) may come often, and keep nothing alive.
  '  $at = 0; try { $at = [long][System.IO.File]::ReadAllText($beat).Trim() } catch { }',
  '  if ($at -gt 0) { $began = [DateTimeOffset]::FromUnixTimeSeconds($at).UtcDateTime; if ($began -gt $since) { $since = $began } }',
  '  if (-not $closed -and -not $busy -and ([DateTime]::UtcNow - $since).TotalMilliseconds -ge $idle) {',
  '    $process.StandardInput.Close(); $closed = $true',
  '  }',
  '}',
  '$process.WaitForExit()',
  // Ended before any turn: what it wrote as it ended says why.
  "if (-not $told) { [System.IO.File]::WriteAllText($status, 'exit ' + $err.Result) }",
  'Remove-Item -LiteralPath $beat -ErrorAction SilentlyContinue',
  '',
].join('\n')

/** POSIX: detached from this session (setsid where there is one), the runner in "$1" with the rest as its arguments. */
export const POSIX_HEADLESS_START = 'r=$1; shift; command -v setsid >/dev/null && s=setsid || s=; ' +
  HEADLESS_VARIABLE + '=1 nohup $s /bin/sh -c "$r" sh "$@" >/dev/null 2>&1 & exit 0'

/**
 * The POSIX runner, given the idle time in seconds, the private file holding
 * the first input line (or nothing), the folder, the file it tells the start's
 * outcome in (startOutcome), then Claude Code's command:
 * its input is a FIFO in a private folder that the runner holds open, the
 * first line goes in at once and its file is removed, its output is read line
 * by line into a state file ("busy" or "idle" and when), a turn's start comes
 * in the beat file, and once idle long enough the runner lets go of the FIFO,
 * so Claude Code reads the end of its input and ends.
 */
export const POSIX_HEADLESS_RUNNER = [
  'idle=$1; first=$2; st=$4; cd "$3" || exit 1; shift 4',
  'd=$(mktemp -d "${TMPDIR:-/tmp}/afar-XXXXXX") || exit 1',
  'trap \'rm -rf "$d"\' EXIT',
  'mkfifo -m 600 "$d/in" || exit 1',
  'echo "idle $(date +%s)" > "$d/s"; : > "$d/b"',
  // The start's outcome for startOutcome, once, in a file made new for it alone: up, the first turn's error line, or exit and stderr.
  'tell() { [ -f "$d/t" ] && return; : > "$d/t"; ( umask 077; set -C; printf "%s\\n" "$1" > "$st" ) 2>/dev/null; }',
  '( ' + BEAT_VARIABLE + '="$d/b" "$@" < "$d/in" 2>"$d/e" | while IFS= read -r l; do',
  '    case $l in',
  '      \'{"type":"result"\'*) echo "idle $(date +%s)" > "$d/s"',
  '        case $l in *\'"is_error":true\'*) tell "$l";; *) tell up;; esac;;',
  '      \'{"type":"assistant"\'*|\'{"type":"user"\'*) echo "busy $(date +%s)" > "$d/s";;',
  '    esac',
  '  done; tell "exit $(head -c 2000 "$d/e")"; echo end > "$d/s" ) &',
  'exec 3> "$d/in"',
  'if [ -n "$first" ]; then cat -- "$first" >&3; echo >&3; rm -f -- "$first"; fi',
  'while sleep 15; do',
  '  read -r s t < "$d/s" || continue',
  '  [ "$s" = end ] && break',
  '  b=$(cat "$d/b" 2>/dev/null); case $b in ""|*[!0-9]*) ;; *) [ "$b" -gt "$t" ] && t=$b;; esac',
  '  [ "$s" = idle ] && [ $(( $(date +%s) - t )) -ge "$idle" ] && break',
  'done',
  'exec 3>&-',
  'wait',
  '',
].join('\n')

/**
 * The program to run (launchEngine): the Claude Code running now, else the
 * `claude` command (on Windows the executable an npm `.cmd` wraps, where
 * there is one, so cmd.exe reads nothing).
 */
async function headlessProgram($: EngineInterface, isWindows: boolean): Promise<string | 'no-claude' | 'claude-old'> {
  const claude = await launchEngine($)
  if (claude === 'no-claude' || claude === 'claude-old') return claude
  return isWindows ? (await windowsProgram($, claude, true)) ?? claude : claude
}

/**
 * How long a start with no window is watched before it counts as running: a
 * Claude Code that cannot go on (no sign-in, an expired one) ends its first
 * turn with an error within a few seconds of starting.
 */
export const START_WATCH_MS = 12_000
const START_POLL_MS = 500

/**
 * Why a Claude Code that ended as it started could not go on, from its first
 * turn's error or what it wrote as it ended: a sign-in it needs, a first-run
 * question, a build too old for its options, or another reason.
 */
export function startProblem(text: string): 'signed-out' | 'onboarding' | 'claude-old' | 'not-started' {
  if (/\/login|log ?in|sign ?in|logged out|not logged|authenticat|api key|oauth|token[^\n]*expired|expired[^\n]*token|\b401\b/i.test(text)) {
    return 'signed-out'
  }
  if (/onboarding|first[- ]run|welcome to claude|choose (a|the) (text )?style|theme/i.test(text)) return 'onboarding'
  if (/unknown option|unrecognized (option|argument)|unexpected argument|too old|please update|claude update/i.test(text)) return 'claude-old'
  return 'not-started'
}

/**
 * What the runner wrote to `file` (WINDOWS_HEADLESS_RUNNER, POSIX_HEADLESS_RUNNER):
 * `up` once the first turn ended well, the first turn's result line when it
 * ended in an error, or `exit` and what Claude Code wrote to stderr when it
 * ended before any turn. Nothing within START_WATCH_MS: it is running.
 */
async function startOutcome($: EngineInterface, file: string): Promise<'up' | ReturnType<typeof startProblem>> {
  try {
    for (let i = 0; i < START_WATCH_MS / START_POLL_MS; i++, await $.clock.sleep(START_POLL_MS)) {
      const said = (await $.fs.read(file).catch(() => '')).trim()
      if (!said) continue
      if (said === 'up') return 'up'
      if (said.startsWith('{')) return startProblem(resultText(said))
      if (said.startsWith('exit')) return startProblem(said.slice(4))
    }
    return 'up'
  } finally {
    await removeFile($, file).catch(() => {})
  }
}

/** A stream-json result line's error text (`result`, else `errors`), else the line. */
function resultText(line: string): string {
  try {
    const row = JSON.parse(line) as { result?: unknown; errors?: unknown }
    if (typeof row.result === 'string' && row.result) return row.result
    if (Array.isArray(row.errors)) return row.errors.join('\n')
  } catch { /* Cut or not JSON: the line itself. */ }
  return line
}

/**
 * How a session with no window starts: `resume` as for a terminal, `prompt`
 * (firstPrompt) written to its input at once, `settings` as its flags.
 */
export type HeadlessOptions = Pick<LaunchOptions, 'resume' | 'prompt' | 'requirePrompt' | 'settings' | 'afar'>

/**
 * Starts Claude Code with no window in `folder` under `sessionId`, resuming
 * `resume` when given; marks the session as one started for a person.
 * `hasPrompt` once it took the first prompt, which runs as soon as it is up.
 */
export async function openHeadless($: EngineInterface, folder: string, sessionId: string,
  options: HeadlessOptions = {}): Promise<Launched | 'prompted'> {
  if (!SESSION_ID.test(sessionId) || (options.resume !== undefined && !SESSION_ID.test(options.resume))) return 'failed'
  const { isWindows, temp } = await host($)
  const program = await headlessProgram($, isWindows)
  if (program === 'no-claude' || program === 'claude-old') return program
  const where = await claudeHome($)
  // Unsure, no project server starts: one nobody approved must never run with no window.
  const withoutProject = !where || await hasUnapprovedServers($, folder, where.config, isWindows).catch(() => true)
  const args = headlessArguments(sessionId, options.resume, withoutProject, options.settings, options.afar)
  const input = options.prompt !== undefined ? firstInput(options.prompt.trim()) : undefined
  if (!input && options.requirePrompt) return 'prompt-too-long'
  let file = ''
  const status = temp + (isWindows ? '\\' : '/') + 'afar-start-' + sessionId
  try {
    const drop = await dropPattern($)
    if (input && !isWindows) {
      // In a file only this user can read, never on a command line (terminal.ts POSIX_PROMPT_FILE).
      file = temp + '/afar-input-' + sessionId
      if ((await $.process.run(shell(POSIX_PROMPT_FILE, file, input), { timeoutMs: 15_000 })).exitCode !== 0) {
        if (options.requirePrompt) return 'failed'
        file = ''
      }
    }
    const launch = isWindows
      ? startOnWindows($, program, folder, args, drop, input, status)
      : $.process.run(shell(POSIX_CLEAN, drop, 'sh', '-c', POSIX_HEADLESS_START, 'sh', POSIX_HEADLESS_RUNNER,
        String(IDLE_MS / 1000), file, folder, status, program, ...args), { timeoutMs: 15_000 }).then(r => r.exitCode)
    const code = await launch.catch(() => undefined)
    if (code === undefined) return 'no-answer'
    if (code !== 0) {
      if (file) await removeFile($, file)
      return 'failed'
    }
  } catch {
    return 'failed'
  }
  // One that cannot go on ends at once: the device hears why, not a wait for a session that never comes.
  const outcome = await startOutcome($, status)
  if (outcome !== 'up') return outcome
  await markHeadless($, sessionId).catch(() => {})
  return (isWindows ? input : file) ? 'prompted' : 'opened'
}

/**
 * A session in a terminal window, the way the person would start it; where
 * none can open (a server reached over SSH, with no desktop and no tmux:
 * docs/server.md), with no window instead (`windowless`), whose first prompt
 * then follows from the phone. Another profile's session always needs a window.
 */
export async function openTerminalOrWindowless($: EngineInterface, folder: string, sessionId: string, configDir: string | undefined,
  options: LaunchOptions = {}): Promise<Launched | 'windowless' | 'prompted'> {
  const launched = await openTerminal($, folder, sessionId, configDir, options)
  if (launched !== 'no-terminal' || options.profile) return launched
  const headless = await openHeadless($, folder, sessionId, options)
  return headless === 'opened' ? 'windowless' : headless
}

async function startOnWindows($: EngineInterface, program: string, folder: string, args: readonly string[],
  drop: string, input: string | undefined, status: string): Promise<number | undefined> {
  const root = (await $.env.get('SystemRoot')) || 'C:\\Windows'
  const ran = await $.process.run(
    [root + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_HEADLESS_START],
    {
      env: {
        AFAR_LAUNCH_RUNNER: WINDOWS_HEADLESS_RUNNER, AFAR_LAUNCH_CLAUDE: program, AFAR_LAUNCH_FOLDER: folder,
        AFAR_LAUNCH_ARGS: windowsLine(args), AFAR_LAUNCH_DROP: drop, AFAR_LAUNCH_IDLE: String(IDLE_MS), AFAR_LAUNCH_STATUS: status,
        ...(input && { AFAR_LAUNCH_INPUT: input }),
      },
      timeoutMs: 30_000,
    })
  return ran.exitCode
}

async function markHeadless($: EngineInterface, sessionId: string): Promise<void> {
  await $.store.set(MARK + sessionId, Date.now())
}

/** Every session Afar started with no window, read in one look at the store's keys. */
export async function headlessIds($: EngineInterface): Promise<Set<string>> {
  return new Set((await $.store.keys()).filter(key => key.startsWith(MARK)).map(key => key.slice(MARK.length)))
}
