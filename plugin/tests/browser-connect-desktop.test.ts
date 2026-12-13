import { expect, test } from 'claude-code/testing'
import { connectChrome } from '../src/browser/commands'
import { DEV_EXTENSION_ID } from '../src/browser/extension'
import { USE_IT } from '../src/browser/helper-trust'
import {
  NO_TASK, NO_TASK_FOLDER, TASK_POLL_MS, TASK_REMOVE, TASK_START, TASK_TIMED_OUT, TASK_WAIT_MS, taskArguments, taskPathRefused,
} from '../src/browser/register-host'
import { DATA, fakeComputer, type FakeOptions } from './browser-fakes'

// /afar chrome connect from Claude Desktop on Windows, on 2.1.335: Desktop is
// an MSIX app whose container keeps a child's %LOCALAPPDATA% and HKCU writes
// to itself, so the helper runs from a one-shot scheduled task and its summary
// comes back through a file in the plugin data folder. Everywhere else the
// helper still runs directly.

const BIN = DATA + '\\bin\\afar-core.exe'
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const FOLDER = 'C:\\Users\\someone\\AppData\\Local\\Afar\\extension'
const SUMMARY = JSON.stringify({ action: 'register', extension: { bundled: true, folder: FOLDER, written: 11 } })
const DESKTOP = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }

/**
 * Desktop on Windows with the helper named by AFAR_CORE_BIN, accepted when asked: how it runs is under test
 * here, not how it is downloaded or accepted (browser-refresh.test.ts, browser-connect.test.ts).
 */
function computer(options: FakeOptions = {}) {
  const env = { ...DESKTOP, AFAR_CORE_BIN: BIN, ...options.env }
  return named(fakeComputer({ version: '2.1.335', helperSummary: SUMMARY, scheduler: {}, answers: [USE_IT], ...options, env }), env.AFAR_CORE_BIN)
}

/** A helper's bytes at `path`. */
function named<T extends ReturnType<typeof fakeComputer>>(made: T, path: string): T {
  made.files.set(path, { base64: btoa('MZ a developer build of afar-core') })
  return made
}

/**
 * What the task runs from its argument line: Task Scheduler expands %NAME%
 * when it starts the task, then the line is split into arguments by the
 * Windows rules (spaces outside double quotes split; backslashes before a
 * quote escape it in pairs).
 */
function taskRuns(line: string): string[] {
  const expanded = line.replace(/%([^%]+)%/g, (whole, name: string) => ({ TEMP: 'C:\\Temp', USERNAME: 'someone' } as Record<string, string>)[name] ?? whole)
  const args: string[] = []
  let current = ''
  let isQuoted = false
  let hasArgument = false
  let slashes = 0
  for (const c of expanded) {
    if (c === '\\') { slashes++; continue }
    if (c === '"') {
      current += '\\'.repeat(slashes >> 1)
      if (slashes % 2) current += '"'
      else isQuoted = !isQuoted
      slashes = 0
      hasArgument = true
      continue
    }
    current += '\\'.repeat(slashes)
    slashes = 0
    if (c === ' ' && !isQuoted) {
      if (hasArgument || current) args.push(current)
      current = ''
      hasArgument = false
      continue
    }
    current += c
  }
  current += '\\'.repeat(slashes)
  if (hasArgument || current) args.push(current)
  return args
}

/** The two scripts a Desktop connect runs: the task made and started, then removed. */
function taskScripts(made: ReturnType<typeof computer>) {
  expect(made.ran).toEqual([
    [POWERSHELL, '-NoProfile', '-NonInteractive', '-Command', TASK_START],
    [POWERSHELL, '-NoProfile', '-NonInteractive', '-Command', TASK_REMOVE],
  ])
  const [start, remove] = made.scripts
  const id = /^Afar register ([0-9a-f-]{36})$/.exec(start!.env.AFAR_REGISTER_TASK!)![1]!
  const summaryFile = DATA + '\\register-' + id + '.json'
  expect(start!.env).toEqual({
    AFAR_REGISTER_TASK: 'Afar register ' + id, AFAR_REGISTER_ARGUMENTS: taskArguments(BIN, summaryFile),
    AFAR_REGISTER_SUMMARY: summaryFile,
  })
  expect(taskRuns(start!.env.AFAR_REGISTER_ARGUMENTS!))
    .toEqual(['--headless', BIN, 'register-native-host', '--extension-id', DEV_EXTENSION_ID, '--summary-file', summaryFile])
  expect(remove!.env).toEqual({ AFAR_REGISTER_TASK: 'Afar register ' + id })
  // Never the task left behind, nor the file it wrote.
  expect([...made.tasks]).toEqual([])
  expect(made.files.has(summaryFile)).toBe(false)
  return { task: 'Afar register ' + id, summaryFile }
}

test('in Claude Desktop on Windows the helper runs from a one-shot task; the message names the folder from its summary', async () => {
  const desktop = computer({ scheduler: { afterSleeps: 3 } })
  const text = await connectChrome(desktop.$)
  const { task } = taskScripts(desktop)
  expect(desktop.removedTasks).toEqual([task])
  expect(desktop.slept).toEqual([TASK_POLL_MS, TASK_POLL_MS, TASK_POLL_MS])
  expect(text.split('\n').slice(0, 1)).toEqual(["Afar's Chrome helper is registered for this user's Chromium browsers."])
  expect(text).toContain('3. Choose Load unpacked and pick this folder:\n   ' + FOLDER)
})

test('the task runs hidden for this user with no stored password and no window, and its values are never script text', () => {
  for (const part of ['-LogonType Interactive', '-RunLevel Limited', '-Hidden', "'\\System32\\conhost.exe'",
    '-Argument $env:AFAR_REGISTER_ARGUMENTS', 'Start-ScheduledTask', '-ExecutionTimeLimit']) expect(TASK_START).toContain(part)
  expect(TASK_START).not.toMatch(/-Password|-LogonType (?:Password|S4U)|-RunLevel Highest|-Trigger/)
  expect(TASK_REMOVE).toContain('Unregister-ScheduledTask -TaskName $name -Confirm:$false')
})

test('a helper and data folder whose paths have spaces reach the task whole', async () => {
  const data = 'C:\\Users\\Some One\\.claude\\plugins\\data\\afar'
  const helper = 'C:\\Users\\Some One\\Afar Tools\\afar-core.exe'
  const spaced = computer({ data, env: { AFAR_CORE_BIN: helper } })
  expect(await connectChrome(spaced.$)).toContain('   ' + FOLDER)
  const env = spaced.scripts[0]!.env
  const summaryFile = env.AFAR_REGISTER_SUMMARY!
  expect(summaryFile.startsWith(data + '\\register-')).toBe(true)
  expect(taskRuns(env.AFAR_REGISTER_ARGUMENTS!))
    .toEqual(['--headless', helper, 'register-native-host', '--extension-id', DEV_EXTENSION_ID, '--summary-file', summaryFile])
})

test('a path with " or %, which the task would split or expand, is refused before any task is made', async () => {
  for (const helper of ['C:\\Tools\\a"b\\afar-core.exe', 'C:\\Tools\\%TEMP%\\afar-core.exe']) {
    // Quoted as the line would quote it, the task would run something else.
    expect(taskRuns(`"${helper}" register-native-host`)[0]).not.toBe(helper)
    expect(taskArguments(helper, DATA + '\\register-1.json')).toBeUndefined()
    const refused = computer({ env: { AFAR_CORE_BIN: helper } })
    expect(await connectChrome(refused.$)).toBe(taskPathRefused(helper))
    expect(refused.ran).toEqual([])
    expect(refused.tasks.size).toBe(0)
  }
  const data = 'C:\\Users\\100%\\.claude\\plugins\\data\\afar'
  const percent = computer({ data })
  expect(await connectChrome(percent.$)).toBe(taskPathRefused(data))
  expect(percent.ran).toEqual([])
  expect(taskPathRefused(data)).toContain('Run /afar chrome connect in Claude Code in a terminal instead.')
})

test('a task Windows will not make is said plainly, and removing it is still tried', async () => {
  const refused = computer({ scheduler: { refuses: true } })
  expect(await connectChrome(refused.$)).toBe(NO_TASK)
  taskScripts(refused)
  expect(refused.slept).toEqual([])
})

test('a task that leaves no summary within about 30 s times out, and the task is removed', async () => {
  const silent = computer({ scheduler: { never: true } })
  expect(await connectChrome(silent.$)).toBe(TASK_TIMED_OUT)
  const { task } = taskScripts(silent)
  expect(silent.removedTasks).toEqual([task])
  expect(silent.slept).toHaveLength(TASK_WAIT_MS / TASK_POLL_MS)
  expect(TASK_TIMED_OUT).toContain('within 30 seconds')
})

test('a helper that fails inside the task says why through its summary file; the task and file are removed', async () => {
  const failed = computer({ scheduler: { summary: JSON.stringify({ error: 'reg.exe could not write a key' }) } })
  expect(await connectChrome(failed.$)).toBe("Afar couldn't register its Chrome helper: reg.exe could not write a key")
  const { task } = taskScripts(failed)
  expect(failed.removedTasks).toEqual([task])
})

test('Desktop on an engine with no plugin data folder says what to do and runs nothing', async () => {
  const old = named(fakeComputer({ version: '2.1.335', data: '', env: { ...DESKTOP, AFAR_CORE_BIN: 'C:\\Tools\\afar-core.exe' }, scheduler: {},
    answers: [USE_IT] }), 'C:\\Tools\\afar-core.exe')
  expect(await connectChrome(old.$)).toBe(NO_TASK_FOLDER)
  expect(old.ran).toEqual([])
})

test('the CLI on Windows and Claude Desktop on a Mac still run the helper directly', async () => {
  const cli = computer({ env: { CLAUDE_CODE_ENTRYPOINT: 'cli' } })
  const text = await connectChrome(cli.$)
  expect(cli.ran).toEqual([[BIN, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]])
  expect(cli.scripts).toEqual([])
  expect(text).toContain('   ' + FOLDER)

  const helper = '/Applications/Afar/afar-core'
  const mac = named(fakeComputer({
    version: '2.1.335', helperSummary: SUMMARY, scheduler: {}, answers: [USE_IT],
    env: { ...DESKTOP, TEMP: '', TMPDIR: '/var/folders/x', AFAR_CORE_BIN: helper },
  }), helper)
  await connectChrome(mac.$)
  expect(mac.ran).toEqual([[helper, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]])
  expect(mac.scripts).toEqual([])
})
