import type { EngineInterface } from 'claude-code'
import { removeFile } from '../compat/files'
import { host, shell } from '../compat/host'
import { isAtLeast, MIN_ENGINE } from '../engine'
import { pathKey } from './places'
import { claudeHome } from './projects'
import { settingArguments, type LaunchSettings } from './settings'
import { turnOnArguments } from './afar-here'

// Starts Claude Code in a new terminal window on this computer, the way the
// person would: `claude` in the project folder, with a session id chosen here
// so the phone can open the session before it shows up.

/**
 * How a start went. Beyond opened: no Claude Code to run, one older than Afar
 * runs on (`claude-old`), no terminal to open, or, for a start with no window
 * whose Claude Code ended as it started (launch/headless.ts), why: it needs a
 * sign-in (`signed-out`), a first-run question waits (`onboarding`), or
 * another reason it gave (`not-started`).
 */
export type Launched = 'opened' | 'no-claude' | 'claude-old' | 'no-terminal' | 'no-answer' | 'signed-out' | 'onboarding' | 'not-started' | 'prompt-too-long' | 'failed'

/**
 * Variables Claude Code (or the desktop app around it) sets for the processes a
 * session starts, seen on 2.1.287 and 2.1.335. A new session is the person's
 * own, not a child of this one, so they are dropped; the person's own settings
 * (an API URL, Bedrock, a profile folder) stay. AFAR_HOST marks the background
 * host (mirror/host.ts) and AFAR_HEADLESS a session with no window
 * (launch/headless.ts): a session either opens is an ordinary one.
 * AFAR_RELAY_KEY, a team relay's access key the host's service starts with,
 * stays with the host: Claude's Bash tool in a new session would read it from
 * its environment. That session's Afar finds it in the store (bridge/relay-key.ts).
 */
export const SESSION_VARIABLES = '^(CLAUDECODE|AI_AGENT|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_PREVIEW_CLASSIFIER_FLOOR|' +
  'CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SESSION_ATTENDED|LAUNCHED_BY_SESSION_IDS|SSE_PORT|DESKTOP_APP_VERSION|EXECPATH|' +
  'SIMPLE|TERMINAL_MCP_TOOLS|STARTUP_FAILURE_RESULTS|REPORT_FINDINGS|ENABLE_SDK_FILE_CHECKPOINTING|' +
  'ENABLE_ASK_USER_QUESTION_TOOL|EAGER_FLUSH|DISABLE_CRON|ACCOUNT_UUID|USER_EMAIL|ORGANIZATION_UUID)|' +
  'CLAUDE_CODE_(HOST|MESSAGING|CHILD|SDK|EMIT)_[A-Z0-9_]*|CLAUDE_AGENT_SDK_[A-Z0-9_]*|AFAR_LAUNCH_[A-Z0-9_]*|AFAR_HOST|AFAR_HEADLESS|AFAR_HEADLESS_BEAT|AFAR_RELAY_KEY)$'

/**
 * What a session under another profile must not take from this process:
 * Claude Code prefers a key, token, gateway or extra headers in its
 * environment to the profile's own sign-in, so that account would quietly run
 * on this one's. Any name that looks like a key or token goes too (KEY, TOKEN,
 * SECRET, PASSWORD, PASSPHRASE or CREDENTIALS as a word of it, API_KEY or
 * AUTH_TOKEN anywhere in it), whatever its case.
 */
export const SIGN_IN_VARIABLES = 'ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL|CUSTOM_HEADERS)|CLAUDE_CODE_OAUTH_TOKEN|' +
  '([A-Za-z0-9_]*_)?(KEY|TOKEN|SECRET|PASSWORD|PASSPHRASE|CREDENTIALS?)(_[A-Za-z0-9_]*)?|[A-Za-z0-9_]*(API_?KEY|AUTH_?TOKEN)[A-Za-z0-9_]*'

/** The most names one settings file may add to the pattern; a variable name is a plain word. */
const SETTINGS_MOST = 200
const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * SESSION_VARIABLES, and the variables this session's project put in this
 * process: Claude Code applies a settings file's `env` to its own environment,
 * so the project's API URL, cloud profile or proxy would follow a new session
 * into another project. The person's own settings (`~/.claude/settings.json`)
 * stay, and the new session applies its own project's. Under another profile
 * (`isOtherProfile`) this profile's settings go as well, and SIGN_IN_VARIABLES.
 */
export async function dropPattern($: EngineInterface, isOtherProfile = false): Promise<string> {
  const names = await projectVariables($).catch((): string[] => [])
  if (isOtherProfile) names.push(...await profileVariables($).catch(() => []), SIGN_IN_VARIABLES)
  return names.length ? SESSION_VARIABLES.slice(0, -2) + '|' + names.join('|') + ')$' : SESSION_VARIABLES
}

/** The names the `env` of the project's shared and local settings files sets. */
async function projectVariables($: EngineInterface): Promise<string[]> {
  const [cwd, where] = await Promise.all([$.session.cwd(), claudeHome($)])
  if (!where) return []
  const folder = cwd.replace(/[\\/]+$/, '') + where.separator + '.claude'
  // In the home folder that folder holds the person's own settings, which stay.
  if (pathKey(folder, where.isWindows) === pathKey(where.config, where.isWindows)) return []
  return variablesIn($, ['settings.json', 'settings.local.json'].map(file => folder + where.separator + file))
}

/** The names the `env` of this profile's own settings file sets. */
async function profileVariables($: EngineInterface): Promise<string[]> {
  const where = await claudeHome($)
  return where ? variablesIn($, [where.config + where.separator + 'settings.json']) : []
}

async function variablesIn($: EngineInterface, files: readonly string[]): Promise<string[]> {
  const names = new Set<string>()
  for (const file of files) {
    const text = await $.fs.read(file).catch(() => '')
    for (const name of Object.keys(settingsEnv(text))) if (VARIABLE.test(name) && names.size < SETTINGS_MOST) names.add(name)
  }
  return [...names]
}

/** A settings file's `env` object, or none when the file is not one. */
function settingsEnv(text: string): Record<string, unknown> {
  try {
    const env: unknown = (JSON.parse(text) as { env?: unknown } | null)?.env
    return env && typeof env === 'object' && !Array.isArray(env) ? env as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/**
 * The Claude Code profile a new session starts under: its folder, or none
 * for the default (`~/.claude`), and the
 * plugins folder every profile Afar opens shares, so Afar loads there with
 * its own data and the same phones (accounts/roots.ts). `isCurrent` when it is
 * this session's own: only then may this process's sign-in variables follow.
 */
export type LaunchProfile = { configDir?: string; pluginDir: string; isCurrent?: boolean }

/**
 * How the new session starts: `resume` names an earlier conversation to go on
 * with. Resumed under its own id it keeps it; under another (`sessionId`) it is
 * forked to that id, so two running sessions never share one. `prompt` is its
 * first prompt (firstPrompt), run as soon as Claude Code starts. `settings`:
 * the model, effort and mode the phone picked (launch/settings.ts). `afar`:
 * Afar's id, turned on for this session where the folder leaves it off (launch/afar-here.ts).
 */
export type LaunchOptions = { resume?: string; profile?: LaunchProfile; prompt?: string; requirePrompt?: boolean; settings?: LaunchSettings; afar?: string }

/** The most characters a first prompt may hold: quoted for Windows' command line, it stays under the 32,767 one takes. */
export const PROMPT_MOST = 10_000

/**
 * Text Claude Code would run as a slash command: "/" and a name of the
 * characters its command names use (`/model`, `/plugin:skill`, `/x.y`), then
 * a space or the end. A path such as "/tmp/x fails" names no command.
 */
export function isSlashCommand(text: string): boolean {
  return /^\s*\/[A-Za-z0-9.:_-]+(\s|$)/.test(text)
}

/**
 * The first prompt as Claude Code is given it: none for none or blank, or past
 * PROMPT_MOST (the session starts without it, and the phone sends it once the
 * session is listed); false (refused) for a slash command, which a phone runs
 * only through its allowlist (command.run). One that starts with "-" gets a
 * space in front, so no option parser reads it as a flag. It travels as a
 * value (a variable, a private file), never as code.
 */
export function firstPrompt(text: string | undefined): string | undefined | false {
  if (text === undefined) return undefined
  // No command line or environment can hold a NUL.
  const prompt = text.replace(/\u0000/g, '').trim()
  if (!prompt) return undefined
  if (isSlashCommand(prompt)) return false
  if (prompt.length > PROMPT_MOST) return undefined
  return prompt.startsWith('-') ? ' ' + prompt : prompt
}

/** Claude Code's arguments for the new session, then its settings' flags, then the flag that turns Afar on there. */
export function claudeArguments(sessionId: string, resume?: string, settings?: LaunchSettings, afar?: string): string[] {
  const start = resume === undefined ? ['--session-id', sessionId]
    : resume === sessionId ? ['--resume', sessionId] : ['--resume', resume, '--fork-session', '--session-id', sessionId]
  return [...start, ...launchFlags(settings, afar)]
}

/** The flags after the session's id: plain words, and Afar's `--settings`, whose JSON holds no space. */
function launchFlags(settings: LaunchSettings | undefined, afar: string | undefined): string[] {
  return [...settingArguments(settings), ...turnOnArguments(afar)]
}

/**
 * Start-Process joins its arguments with spaces as they are: each is quoted
 * here the way a Windows program splits its command line (backslashes before
 * a quote doubled and the quote escaped, trailing backslashes doubled), so a
 * prompt with quotes, spaces or line breaks arrives as one argument, whole.
 */
export const WINDOWS_ARGUMENTS = String.raw`$line = ($arguments | ForEach-Object { if ($_ -match '^[^\s"]+\z') { $_ } else { '"' + (($_ -replace '(\\*)"', '$1$1\"') -replace '(\\+)\z', '$1$1') + '"' } }) -join ' '`

/** Windows: values travel in variables, so no path or prompt is ever parsed as code. */
const WINDOWS_LAUNCH = [
  "$ErrorActionPreference = 'Stop'",
  '$claude = $env:AFAR_LAUNCH_CLAUDE; $folder = $env:AFAR_LAUNCH_FOLDER; $session = $env:AFAR_LAUNCH_SESSION',
  '$drop = $env:AFAR_LAUNCH_DROP; $resume = $env:AFAR_LAUNCH_RESUME; $prompt = $env:AFAR_LAUNCH_PROMPT',
  '$config = $env:AFAR_LAUNCH_CONFIG; $default = $env:AFAR_LAUNCH_DEFAULT; $plugins = $env:AFAR_LAUNCH_PLUGINS',
  '$flags = $env:AFAR_LAUNCH_FLAGS',
  "foreach ($name in @(Get-ChildItem Env: | ForEach-Object Name)) { if ($name -match $drop) { Remove-Item -LiteralPath ('Env:' + $name) } }",
  "if ($default) { Remove-Item -LiteralPath 'Env:CLAUDE_CONFIG_DIR' -ErrorAction SilentlyContinue } elseif ($config) { $env:CLAUDE_CONFIG_DIR = $config }",
  'if ($plugins) { $env:CLAUDE_CODE_PLUGIN_CACHE_DIR = $plugins }',
  "$arguments = if (-not $resume) { @('--session-id', $session) } elseif ($resume -eq $session) { @('--resume', $session) }" +
    " else { @('--resume', $resume, '--fork-session', '--session-id', $session) }",
  // The settings' flags, plain words with a space between (launch/settings.ts), before the prompt.
  "if ($flags) { $arguments += @($flags -split ' ') }",
  'if ($prompt) { $arguments += $prompt }',
  WINDOWS_ARGUMENTS,
  'Start-Process -FilePath $claude -ArgumentList $line -WorkingDirectory $folder',
].join('\n')

/** Unsets every variable whose name the pattern in `$drop` matches, whatever its case. */
export const POSIX_UNSET = 'for v in $(env | sed -n "s/^\\([A-Za-z_][A-Za-z0-9_]*\\)=.*/\\1/p" | grep -iE "$drop"); do unset "$v"; done'

/** POSIX: drops the session's variables, then runs the rest of its arguments. */
export const POSIX_CLEAN = 'drop="$1"; shift; ' + POSIX_UNSET + '; exec "$@"'

/**
 * A detached tmux session that starts from this environment: written by a new
 * file only (`set -C`, so no link or other user's file is followed), readable
 * by this user only, without what describes this window rather than the person.
 */
const POSIX_TMUX = 'set -C; umask 077; ' +
  'export -p | grep -Ev "^(export|declare -x) (TMUX|TMUX_PANE|PWD|OLDPWD|SHLVL|_)=" > "$1" || exit 1; ' +
  'exec tmux new-session -d -s "$2" "$3"'

/** A desktop terminal is started in the background: its window outlives this call. Runs the command after the terminal. */
const POSIX_WINDOW = 'cd "$1" || exit 1; t=$2; shift 2; command -v setsid >/dev/null && s=setsid || s=; ' +
  'nohup $s "$t" -e "$@" >/dev/null 2>&1 & exit 0'

/**
 * The first prompt goes to the new terminal in a file of its own, never in a
 * command line a shell reads: made new by this user alone (`set -C`, so no
 * link or other user's file is followed) and readable by them only, from "$2".
 */
export const POSIX_PROMPT_FILE = 'rm -f -- "$1"; umask 077; set -C; printf "%s" "$2" > "$1"'

/** Reads the prompt file in "$1" and removes it, then runs the rest of its arguments with the prompt as the last. */
export const POSIX_PROMPTED = 'p=$(cat -- "$1"); rm -f -- "$1"; shift; exec "$@" "$p"'

/** Kept once found; a miss is asked again, as the person may install it meanwhile. */
let found: string | undefined

/** The `claude` command's full path, found on PATH from the temp folder (never the project's). */
export async function claudeCommand($: EngineInterface): Promise<string | undefined> {
  if (found) return found
  const { temp, isWindows } = await host($)
  let claude: string | undefined
  try {
    if (isWindows) {
      const root = await $.env.get('SystemRoot')
      const ran = await $.process.run([(root || 'C:\\Windows') + '\\System32\\where.exe', 'claude'], { cwd: temp, timeoutMs: 10_000 })
      claude = ran.stdout.split(/\r?\n/).map(l => l.trim())
        .find(l => /^([A-Za-z]:\\|\\\\)/.test(l) && /\.(exe|cmd|bat)$/i.test(l))
    } else {
      const ran = await $.process.run(shell('command -v claude'), { cwd: temp, timeoutMs: 10_000 })
      claude = ran.stdout.split('\n').map(l => l.trim()).find(l => l.startsWith('/'))
    }
  } catch { /* No process access, or no such command. */ }
  found = claude
  return claude
}

/** Runtimes an npm install's Claude Code runs on: a path to one names no Claude Code. */
const RUNTIMES = /^(node|nodejs|bun|deno)(\.exe)?$/i

/**
 * The executable of the Claude Code running this session (Claude Code names
 * it in CLAUDE_CODE_EXECPATH), by its full path; none for a bare name or a runtime.
 */
export async function runningEngine($: EngineInterface): Promise<string | undefined> {
  const path = await $.env.get('CLAUDE_CODE_EXECPATH').catch(() => undefined)
  if (!path) return undefined
  const { isWindows } = await host($)
  if (!(isWindows ? /^([A-Za-z]:\\|\\\\)[^\r\n]*\.exe$/i : /^\/[^\r\n]*$/).test(path)) return undefined
  return RUNTIMES.test(path.split(/[\\/]/).pop() ?? '') ? undefined : path
}

/** `claude --version` by path, kept: a few hundred milliseconds each start otherwise. */
const versions = new Map<string, string | undefined>()

/** The version `claude` says it is (`2.1.332 (Claude Code)`); undefined when it would not say. */
async function versionOf($: EngineInterface, claude: string, isWindows: boolean): Promise<string | undefined> {
  if (versions.has(claude)) return versions.get(claude)
  // A .cmd wrapper cannot run without cmd.exe: its executable answers instead, where there is one.
  const program = isWindows ? await windowsProgram($, claude, true) : claude
  let version: string | undefined
  if (program) {
    try {
      const ran = await $.process.run([program, '--version'], { timeoutMs: 10_000 })
      version = ran.exitCode === 0 ? /\b(\d+\.\d+\.\d+)\b/.exec(ran.stdout)?.[1] : undefined
    } catch { /* Not run: unknown. */ }
  }
  versions.set(claude, version)
  return version
}

/**
 * The Claude Code a start on a CLI host runs (launch/route.ts): the one
 * running this session, so a new session gets the same build and sign-in as
 * the one that asked; else `claude` on PATH, refused when it says it is older
 * than Afar runs on. Never used where Claude Desktop hosts this session.
 */
export async function launchEngine($: EngineInterface): Promise<string | 'no-claude' | 'claude-old'> {
  const running = await runningEngine($)
  if (running) return running
  const claude = await claudeCommand($)
  if (!claude) return 'no-claude'
  const version = await versionOf($, claude, (await host($)).isWindows)
  return version !== undefined && !isAtLeast(version, MIN_ENGINE) ? 'claude-old' : claude
}

/** A session id Claude Code takes, and nothing a shell could read as more. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * `configDir` is this session's profile folder, which a macOS window has to be
 * told; `options.profile` starts the session under another profile instead.
 */
export async function openTerminal($: EngineInterface, folder: string, sessionId: string, configDir?: string,
  options: LaunchOptions = {}): Promise<Launched> {
  if (!SESSION_ID.test(sessionId) || (options.resume !== undefined && !SESSION_ID.test(options.resume))) return 'failed'
  const claude = await launchEngine($)
  if (claude === 'no-claude' || claude === 'claude-old') return claude
  const isOtherProfile = options.profile !== undefined && options.profile.isCurrent !== true
  const [{ isWindows, temp }, drop] = await Promise.all([host($), dropPattern($, isOtherProfile)])
  const start = { sessionId, configDir, ...options }
  try {
    if (isWindows) return await openOnWindows($, claude, folder, start, drop)
    return await openOnPosix($, claude, folder, start, temp, drop)
  } catch {
    return 'failed'
  }
}

type Start = LaunchOptions & { sessionId: string; configDir?: string | undefined }

/**
 * The program a session with a first prompt starts as: Claude Code's own
 * executable. An npm install puts a `.cmd` wrapper on PATH, and cmd.exe reads
 * `%`, `"`, `&` and line breaks in its arguments as its own, so no prompt
 * passes through one safely: the executable it wraps starts instead, and with
 * none found the prompt is refused (undefined).
 */
export async function windowsProgram($: EngineInterface, claude: string, hasPrompt: boolean): Promise<string | undefined> {
  if (!hasPrompt || !/\.(cmd|bat)$/i.test(claude)) return claude
  const program = claude.replace(/[\\/][^\\/]*$/, '') + '\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe'
  return (await $.fs.stat(program).catch(() => undefined))?.kind === 'file' ? program : undefined
}

async function openOnWindows($: EngineInterface, claude: string, folder: string, start: Start, drop: string): Promise<Launched> {
  const root = (await $.env.get('SystemRoot')) || 'C:\\Windows'
  const { profile, prompt } = start
  const program = await windowsProgram($, claude, prompt !== undefined)
  if (!program) return 'failed'
  const ran = await $.process.run(
    [root + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_LAUNCH],
    {
      env: {
        AFAR_LAUNCH_CLAUDE: program, AFAR_LAUNCH_FOLDER: folder, AFAR_LAUNCH_SESSION: start.sessionId, AFAR_LAUNCH_DROP: drop,
        ...(start.resume !== undefined && { AFAR_LAUNCH_RESUME: start.resume }),
        ...(prompt !== undefined && { AFAR_LAUNCH_PROMPT: prompt }),
        ...(launchFlags(start.settings, start.afar).length && { AFAR_LAUNCH_FLAGS: launchFlags(start.settings, start.afar).join(' ') }),
        ...(profile && (profile.configDir ? { AFAR_LAUNCH_CONFIG: profile.configDir } : { AFAR_LAUNCH_DEFAULT: '1' })),
        ...(profile && { AFAR_LAUNCH_PLUGINS: profile.pluginDir }),
      },
      timeoutMs: 30_000,
    }).catch(() => undefined)
  return opened(ran?.exitCode)
}

/** `env` words that put the session under another profile, before the command they run. */
function profileWords(profile: LaunchProfile | undefined): string[] {
  if (!profile) return []
  const config = profile.configDir ? ['CLAUDE_CONFIG_DIR=' + profile.configDir] : ['-u', 'CLAUDE_CONFIG_DIR']
  return ['env', ...config, 'CLAUDE_CODE_PLUGIN_CACHE_DIR=' + profile.pluginDir]
}

async function openOnPosix($: EngineInterface, claude: string, folder: string, start: Start, temp: string,
  drop: string): Promise<Launched> {
  let file: string | undefined
  if (start.prompt !== undefined) {
    file = temp + '/afar-prompt-' + start.sessionId
    if ((await run($, shell(POSIX_PROMPT_FILE, file, start.prompt))) !== 0) return 'failed'
  }
  const launched = await startOnPosix($, claude, folder, start, temp, drop, file)
  // A terminal that never opened leaves no prompt behind.
  if (launched !== 'opened' && launched !== 'no-answer' && file) await removeFile($, file)
  return launched
}

/** Shell words that read the prompt file into `afar_prompt` and remove it; none without one. */
function promptRead(file: string | undefined): string {
  return file ? 'afar_prompt=$(cat -- ' + quote(file) + '); rm -f -- ' + quote(file) + '; ' : ''
}

async function startOnPosix($: EngineInterface, claude: string, folder: string, start: Start, temp: string,
  drop: string, file: string | undefined): Promise<Launched> {
  const { sessionId } = start
  const [uname, tmux, display, wayland] = await Promise.all([
    $.process.run(['uname', '-s'], { timeoutMs: 5000 }).then(r => r.stdout.trim()).catch(() => ''),
    $.env.get('TMUX'), $.env.get('DISPLAY'), $.env.get('WAYLAND_DISPLAY'),
  ])
  if (uname === 'Darwin') return openOnMac($, claude, folder, start, temp, drop, file)
  const args = claudeArguments(sessionId, start.resume, start.settings, start.afar)
  const words = profileWords(start.profile)
  // Inside tmux, or with no desktop at all (SSH), a detached tmux session; else a desktop terminal window.
  const hasTmux = (await run($, shell('command -v tmux >/dev/null'))) === 0
  if (hasTmux && (tmux || (!display && !wayland))) {
    const name = 'afar-' + sessionId.slice(0, 8)
    // tmux starts a window with its server's environment, not ours: the person's settings made in
    // this shell (an API URL, a profile folder) travel in a file only they can read, gone once read,
    // and what this process dropped is dropped from the server's too.
    const env = temp + '/afar-env-' + sessionId
    // The folder goes in the command, never in -c: tmux expands formats there, and a folder named
    // "#(cmd)" would run cmd. The command string itself is not expanded.
    // The prompt is read from its file into a variable, never written into the command.
    const command = promptRead(file) + 'cd -- ' + quote(folder) + ' || exit 1; . ' + quote(env) + '; rm -f ' + quote(env) +
      '; drop=' + quote(drop) + '; ' + POSIX_UNSET + '; exec ' + [...words.map(quote), quote(claude), ...args.map(word)].join(' ') +
      (file ? ' "$afar_prompt"' : '')
    return opened(await run($, shell(POSIX_CLEAN, drop, 'sh', '-c', POSIX_TMUX, 'sh', env, name, command)))
  }
  if (!display && !wayland) return 'no-terminal'
  for (const terminal of ['x-terminal-emulator', 'gnome-terminal', 'konsole', 'xterm']) {
    if ((await run($, shell('command -v "$1" >/dev/null', terminal))) !== 0) continue
    // gnome-terminal takes the command after `--`; the others after `-e`.
    const window = terminal === 'gnome-terminal' ? POSIX_WINDOW.replace('-e "$@"', '-- "$@"') : POSIX_WINDOW
    const prompted = file ? ['sh', '-c', POSIX_PROMPTED, 'sh', file] : []
    return opened(await run($, shell(POSIX_CLEAN, drop, 'sh', '-c', window, 'sh', folder, terminal, ...prompted, ...words, claude, ...args)))
  }
  return 'no-terminal'
}

/**
 * macOS: a one-use `.command` file that Terminal opens in a new window, with the
 * person's own environment; under another profile without what `drop` names.
 */
async function openOnMac($: EngineInterface, claude: string, folder: string, start: Start, temp: string,
  drop: string, promptFile: string | undefined): Promise<Launched> {
  const { profile, configDir } = start
  const file = temp + '/afar-' + start.sessionId + '.command'
  const settings = profile
    ? [...(profile.isCurrent ? [] : ['drop=' + quote(drop) + '; ' + POSIX_UNSET]),
        profile.configDir ? 'export CLAUDE_CONFIG_DIR=' + quote(profile.configDir) : 'unset CLAUDE_CONFIG_DIR',
        'export CLAUDE_CODE_PLUGIN_CACHE_DIR=' + quote(profile.pluginDir)]
    : configDir ? ['export CLAUDE_CONFIG_DIR=' + quote(configDir)] : []
  const script = [
    '#!/bin/sh',
    'rm -f -- "$0"',
    ...(promptFile ? [promptRead(promptFile).trimEnd()] : []),
    'cd -- ' + quote(folder) + ' || exit 1',
    ...settings,
    'exec ' + [quote(claude), ...claudeArguments(start.sessionId, start.resume, start.settings, start.afar).map(word)].join(' ') +
      (promptFile ? ' "$afar_prompt"' : ''),
    '',
  ].join('\n')
  await $.fs.write(file, script)
  if ((await run($, ['chmod', '700', file])) !== 0) return 'failed'
  return opened(await run($, ['open', '-a', 'Terminal', file]))
}

async function run($: EngineInterface, argv: string[]): Promise<number | undefined> {
  try {
    return (await $.process.run(argv, { timeoutMs: 15_000 })).exitCode
  } catch {
    return undefined
  }
}

function opened(code: number | undefined): Launched {
  if (code === undefined) return 'no-answer'
  return code === 0 ? 'opened' : 'failed'
}

/** One shell word, whatever the text holds. */
export function quote(text: string): string {
  return "'" + text.replace(/'/g, "'\\''") + "'"
}

/** A flag or session id as it is, and anything a shell could read as more quoted (a model such as `opus[1m]` globs). */
function word(text: string): string {
  return /^[A-Za-z0-9._:=/-]+$/.test(text) ? text : quote(text)
}
