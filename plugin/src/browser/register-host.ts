import type { EngineInterface } from 'claude-code'
import { removeFile } from '../compat/files'
import { host, powershell } from '../compat/host'
import { matchesPin, MAX_NAMED_BYTES } from './core-download'
import { DEV_EXTENSION_ID } from './extension'
import { pluginDataFolder } from './folders'

// Running `afar-core register-native-host` (docs/chrome-link.md, "Claude
// Desktop on Windows"). Claude Desktop on Windows is an MSIX app: every
// process it starts, this mod's included, runs in its package container,
// where new files under %LOCALAPPDATA% and writes to HKCU land in the
// package's private store, which Chrome never sees. There the helper runs
// from a one-shot scheduled task instead, outside the container, and hands
// its summary back through a file in the plugin's data folder, under the user
// profile, which is not redirected. Everywhere else it runs directly.

/** The helper's JSON summary as it printed it, or why there is none. */
export type Registered = { summary: string } | { problem: string }

/** How long the task may take to leave its summary. */
export const TASK_WAIT_MS = 30_000
/** How often the summary file is looked for meanwhile. */
export const TASK_POLL_MS = 500

export const NO_TASK = "Afar couldn't register its Chrome helper: in Claude Desktop it registers through a one-time " +
  'scheduled task, and Windows would not create or start it.'
export const TASK_TIMED_OUT = "Afar couldn't register its Chrome helper: the one-time scheduled task it uses in Claude Desktop " +
  `did not finish within ${TASK_WAIT_MS / 1000} seconds. Afar removed the task; run /afar chrome connect to try again.`
export const NO_TASK_FOLDER = "Afar couldn't register its Chrome helper: in Claude Desktop it needs Claude Code's plugin data folder " +
  '(2.1.328 or later) to get the result back. Update Claude Desktop, or run /afar chrome connect in Claude Code in a terminal.'

/** Said for a path the task's argument line cannot carry as it is (taskArguments). */
export function taskPathRefused(path: string): string {
  return "Afar couldn't register its Chrome helper: in Claude Desktop it registers through a one-time scheduled task, " +
    `which cannot be given a path with " or % in it: ${path}. Run /afar chrome connect in Claude Code in a terminal instead.`
}

/** What the task's argument line cannot carry: a quote mark ends a quoted path, and %NAME% is expanded when the task runs. */
const UNSAFE_IN_TASK = /["%]/

/**
 * The task's argument line for conhost, each path quoted whole (spaces are
 * fine), or undefined when a path holds " or %: Task Scheduler keeps the line
 * as one string, so either would change the command. Such a path is refused
 * rather than escaped.
 */
export function taskArguments(helper: string, summaryFile: string): string | undefined {
  if (UNSAFE_IN_TASK.test(helper) || UNSAFE_IN_TASK.test(summaryFile)) return undefined
  return `--headless "${helper}" register-native-host --extension-id ${DEV_EXTENSION_ID} --summary-file "${summaryFile}"`
}

/**
 * Registers the task for this user alone (no administrator; nothing is kept
 * to log on with, so it runs only while they are logged on), hidden, with no
 * trigger, and starts it. The helper runs under `conhost --headless`, so no
 * console window opens. Values arrive as AFAR_REGISTER_* variables, the
 * argument line among them (taskArguments), never as script text.
 */
export const TASK_START = [
  "$ErrorActionPreference = 'Stop'",
  '$name = $env:AFAR_REGISTER_TASK',
  '[System.IO.Directory]::CreateDirectory((Split-Path -Parent $env:AFAR_REGISTER_SUMMARY)) | Out-Null',
  "$conhost = $env:SystemRoot + '\\System32\\conhost.exe'",
  '$action = New-ScheduledTaskAction -Execute $conhost -Argument $env:AFAR_REGISTER_ARGUMENTS',
  '$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name',
  '$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited',
  '$options = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Hidden ' +
    '-MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)',
  'Register-ScheduledTask -TaskName $name -Action $action -Principal $principal -Settings $options | Out-Null',
  'Start-ScheduledTask -TaskName $name',
].join('\n')

/** Stops the task if it still runs and removes it; nothing to do when it was never made. */
export const TASK_REMOVE = [
  '$name = $env:AFAR_REGISTER_TASK',
  'if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {',
  '  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue',
  '  Unregister-ScheduledTask -TaskName $name -Confirm:$false',
  '}',
].join('\n')

/** Registers the native host for this user's browsers with the helper at `binary`. */
export async function registerHost($: EngineInterface, binary: string, acceptedSha256?: string): Promise<Registered> {
  const throughTask = await isInDesktopOnWindows($)
  if (acceptedSha256 && !(await matchesPin($, binary, acceptedSha256, MAX_NAMED_BYTES).catch(() => false))) {
    return { problem: `Afar could not verify the accepted Chrome helper at ${binary}. Run /afar chrome connect again.` }
  }
  if (throughTask) return registerThroughTask($, binary)
  const run = await $.process.run([binary, 'register-native-host', '--extension-id', DEV_EXTENSION_ID], { timeoutMs: 30_000 })
    .catch(() => undefined)
  if (!run || run.exitCode !== 0) return { problem: couldNot(run?.stderr.trim().split(/\r?\n/, 1)[0]) }
  return { summary: run.stdout }
}

function couldNot(why: string | undefined): string {
  return `Afar couldn't register its Chrome helper${why ? `: ${why}` : '.'}`
}

/** Claude Code started by Claude Desktop on Windows, so inside its package container. */
export async function isInDesktopOnWindows($: EngineInterface): Promise<boolean> {
  if (!(await host($)).isWindows) return false
  return (await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)) === 'claude-desktop'
}

/** Runs the helper from a one-shot task and reads its summary file; the task and the file are gone afterwards, whatever happened. */
async function registerThroughTask($: EngineInterface, binary: string): Promise<Registered> {
  const data = await pluginDataFolder($)
  if (!data) return { problem: NO_TASK_FOLDER }
  const id = crypto.randomUUID()
  const summaryFile = data + '\\register-' + id + '.json'
  const task = 'Afar register ' + id
  const line = taskArguments(binary, summaryFile)
  if (!line) return { problem: taskPathRefused(UNSAFE_IN_TASK.test(binary) ? binary : data) }
  try {
    const started = await powershell($, TASK_START, {
      AFAR_REGISTER_TASK: task, AFAR_REGISTER_ARGUMENTS: line, AFAR_REGISTER_SUMMARY: summaryFile,
    }, 30_000)
    if (started !== 0) return { problem: NO_TASK }
    const found = await waitForSummary($, summaryFile)
    if (!found) return { problem: TASK_TIMED_OUT }
    const error = found.value.error
    if (error !== undefined) return { problem: couldNot(typeof error === 'string' ? error : undefined) }
    return { summary: found.text }
  } finally {
    await powershell($, TASK_REMOVE, { AFAR_REGISTER_TASK: task }, 30_000)
    await removeFile($, summaryFile)
  }
}

/** The summary once the task has written it (whole: the helper renames it into place), or undefined after TASK_WAIT_MS. */
async function waitForSummary($: EngineInterface, file: string): Promise<{ text: string; value: Record<string, unknown> } | undefined> {
  for (let waited = 0; ; waited += TASK_POLL_MS) {
    const text = await $.fs.read(file).catch(() => undefined)
    const value = text === undefined ? undefined : objectOf(text)
    if (text !== undefined && value) return { text, value }
    if (waited >= TASK_WAIT_MS) return undefined
    await $.clock.sleep(TASK_POLL_MS)
  }
}

function objectOf(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}
