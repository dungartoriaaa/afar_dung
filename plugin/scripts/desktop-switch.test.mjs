// helpers/desktop-switch.ps1 (Windows) and helpers/desktop-switch.sh (macOS and
// Linux), run for real against folders made for each test, on whichever system
// runs the tests (CI runs this file on all three). A sleeping Node process
// stands in for Claude Desktop, small scripts for opening it again and for
// Claude Code's `--desktop --resume`; the real Desktop and Claude Code are never
// touched.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const isWindows = process.platform === 'win32'
const SCRIPT = fileURLToPath(new URL(`../helpers/desktop-switch.${isWindows ? 'ps1' : 'sh'}`, import.meta.url))
const ID = '0f0e0d0c-0000-4000-8000-000000000001'
const WORK_ID = '0f0e0d0c-0000-4000-8000-000000000002'

const quote = text => "'" + String(text).replace(/'/g, "'\\''") + "'"

/** The params as Afar writes them (accounts/desktop/switch.ts): JSON for PowerShell, quoted assignments for sh. */
function writeParams(file, p) {
  if (isWindows) return writeFileSync(file, JSON.stringify(p))
  const line = (name, value) => `${name}=${quote(value === undefined || value === false ? '' : value === true ? '1' : value)}`
  writeFileSync(file, [
    line('label', p.label), line('data', p.data), line('park', p.park), line('target', p.target), line('undo_park', p.undoPark),
    line('desktop_pid', p.desktopPid), line('desktop_exe', p.desktopExe), line('same_exe', p.sameExe), line('quit_hint', p.quitHint),
    line('log', p.log), line('wait_seconds', p.waitSeconds), line('auto_close', p.autoClose),
    line('launch_n', p.launch.length), ...p.launch.map((w, i) => line(`launch_${i + 1}`, w)),
    line('resume_id', p.resume?.sessionId), line('resume_cwd', p.resume?.cwd), line('resume_title', p.resume?.title),
    line('claude_n', p.claudes.length), ...p.claudes.flatMap((c, i) => [line(`claude_${i + 1}_path`, c.path), line(`claude_${i + 1}_config`, c.configDir)]),
    '',
  ].join('\n'))
}

/** A program that writes its arguments to `out` and exits with `code`. */
function recorder(folder, name, out, code = 0) {
  if (isWindows) {
    const file = join(folder, name + '.cmd')
    writeFileSync(file, `@echo off\r\necho %* >> "${out}"\r\nexit /b ${code}\r\n`)
    return file
  }
  const file = join(folder, name)
  writeFileSync(file, `#!/bin/sh\necho "$@" >> ${quote(out)}\nexit ${code}\n`)
  chmodSync(file, 0o755)
  return file
}

/** Desktop's folder, an account set aside beside it, and the stand-ins, in a folder of its own. */
function computer(lifetimeMs = 1500) {
  const root = mkdtempSync(join(tmpdir(), 'afar-desktop-switch-'))
  const parent = join(root, 'Claude-Data')
  const tools = join(root, 'tools')
  mkdirSync(tools, { recursive: true })
  const account = (name, who) => {
    const folder = join(parent, name)
    mkdirSync(folder, { recursive: true })
    for (const file of ['config.json', 'Local State']) writeFileSync(join(folder, file), '{}')
    writeFileSync(join(folder, 'who.txt'), who)
    return folder
  }
  const data = account('claude_x', 'home')
  const target = account('saved-work', 'work')
  const desktop = spawn(process.execPath, ['-e', 'setTimeout(() => {}, ' + lifetimeMs + ')'], { stdio: 'ignore' })
  const opened = join(root, 'opened.txt')
  const resumed = join(root, 'resumed.txt')
  const params = {
    label: 'Work', data, park: join(parent, 'saved-home'), target, undoPark: target,
    desktopPid: desktop.pid, desktopExe: process.execPath, sameExe: false,
    launch: [recorder(tools, 'open-desktop', opened)],
    resume: { sessionId: ID, cwd: root, title: 'Fix the cart' },
    claudes: [{ path: recorder(tools, 'claude', resumed) }],
    quitHint: 'Quit the stand-in now.', log: join(root, 'switch.log'), waitSeconds: 30, autoClose: true,
  }
  const launches = () => existsSync(opened) ? readFileSync(opened, 'utf8').split('\n').length - 1 : 0
  return { root, parent, data, target, desktop, opened, launches, resumed, params, tools,
    who: folder => (existsSync(join(folder, 'who.txt')) ? readFileSync(join(folder, 'who.txt'), 'utf8') : undefined),
    done: () => { rmSync(root, { recursive: true, force: true, maxRetries: 5 }) } }
}

/** Runs the helper on `params`; `input` is typed at it. */
function runHelper(pc, params, { input = '', expectedLaunches = 1 } = {}) {
  const file = join(pc.root, 'params-' + Math.random().toString(36).slice(2))
  writeParams(file, params)
  const argv = isWindows
    ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Params', file]]
    : ['/bin/sh', [SCRIPT, file]]
  return new Promise(resolve => {
    const child = spawn(argv[0], argv[1], { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { out += d })
    child.stdin.end(input)
    child.on('close', async code => {
      // The detached opener can finish after the helper. Let it write before cleanup.
      if (code === 0) {
        for (let i = 0; i < 50 && pc.launches() < expectedLaunches; i++) await new Promise(r => setTimeout(r, 100))
      }
      resolve({ code, out, paramsLeft: existsSync(file) })
    })
  })
}

test('the switch waits for Desktop to quit, swaps the two folders, opens Desktop again and reopens the conversation', { timeout: 150_000 }, async () => {
  // Still running when the helper starts, even on a busy machine, so the helper has to ask for a quit.
  const pc = computer(5000)
  try {
    const ran = await runHelper(pc, pc.params)
    assert.equal(ran.code, 0, ran.out)
    assert.match(ran.out, /Quit the stand-in now\./)
    assert.equal(pc.who(pc.data), 'work')
    assert.equal(pc.who(pc.params.park), 'home')
    assert.equal(existsSync(pc.target), false)
    assert.equal(existsSync(pc.opened), true, 'Desktop was opened again')
    assert.match(readFileSync(pc.resumed, 'utf8'), new RegExp(`--desktop --resume ${ID}`))
    assert.match(ran.out, /Reopened the conversation in Claude Desktop\./)
    assert.equal(ran.paramsLeft, false, 'the one-use params file is gone')
    assert.match(readFileSync(pc.params.log, 'utf8'), /moving Claude Desktop to Work/)
  } finally {
    pc.done()
  }
})

for (const [scenario, message] of [
  ['one account and organization', 'copied the entry'],
  ['two accounts', 'could not tell which account folder'],
  ['two accounts, config.json names one', 'copied the entry'],
  ['two organizations', 'expected exactly one organization folder'],
  ['existing file', 'kept the existing entry'],
  ['no match', 'no matching entry'],
]) {
  test('Code sidebar: ' + scenario, { timeout: 150_000 }, async () => {
    const pc = computer()
    try {
      const sessions = (folder, account, org) => join(folder, 'claude-code-sessions', account, org)
      const from = sessions(pc.data, 'home', 'first')
      const named = scenario === 'two accounts, config.json names one'
      const work = named ? WORK_ID : 'work'
      const to = sessions(pc.target, work, 'second')
      mkdirSync(from, { recursive: true })
      mkdirSync(to, { recursive: true })
      const file = 'local_selected.json'
      const entry = JSON.stringify({ title: 'Private title', cliSessionId: scenario === 'no match' ? ID + '0' : ID })
      writeFileSync(join(from, file), entry)
      writeFileSync(join(from, 'local_bad.json'), '{')
      writeFileSync(join(from, 'local_array.json'), JSON.stringify([{ cliSessionId: ID }]))
      writeFileSync(join(from, 'local_null.json'), JSON.stringify({ cliSessionId: ID + '\0' }))
      writeFileSync(join(from, 'local_case.json'), JSON.stringify({ CLISESSIONID: ID }))
      writeFileSync(join(from, 'local_other.json'), JSON.stringify({ nested: { cliSessionId: ID }, cliSessionId: 'other' }))
      if (scenario.startsWith('two accounts')) mkdirSync(sessions(pc.target, 'other', 'third'), { recursive: true })
      if (named) writeFileSync(join(pc.target, 'config.json'), JSON.stringify({ 'oauth:tokenCache': 'Secret token', lastKnownAccountUuid: WORK_ID }))
      if (scenario === 'two organizations') mkdirSync(sessions(pc.target, 'work', 'third'))
      if (scenario === 'existing file') writeFileSync(join(to, file), 'original')

      const ran = await runHelper(pc, pc.params)
      assert.equal(ran.code, 0, ran.out)
      assert.equal(pc.who(pc.data), 'work')
      assert.equal(existsSync(pc.opened), true, 'Desktop was opened again')
      const log = readFileSync(pc.params.log, 'utf8')
      assert.deepEqual(log.match(/Sidebar: .*/g), ['Sidebar: ' + message + '.'])
      assert.ok(log.indexOf('Sidebar:') < log.indexOf('Done. Opening'))
      assert.doesNotMatch(ran.out + log, /Private title|Fix the cart|Secret token/)
      assert.equal(readFileSync(join(sessions(pc.params.park, 'home', 'first'), file), 'utf8'), entry)
      const dest = sessions(pc.data, work, 'second')
      for (const other of ['local_other.json', 'local_array.json', 'local_case.json', 'local_null.json']) {
        assert.equal(existsSync(join(dest, other)), false)
      }
      const actual = join(dest, file)
      if (message === 'copied the entry') assert.equal(readFileSync(actual, 'utf8'), entry)
      else if (scenario === 'existing file') assert.equal(readFileSync(actual, 'utf8'), 'original')
      else assert.equal(existsSync(actual), false)
    } finally {
      pc.done()
    }
  })
}

test('a Claude Code that cannot reopen it leads to the next one, and with none the person is told how', { timeout: 150_000 }, async () => {
  const pc = computer()
  try {
    const refused = join(pc.root, 'refused.txt')
    const ran = await runHelper(pc, { ...pc.params, claudes: [{ path: recorder(pc.tools, 'signed-out', refused, 1) }] })
    assert.equal(ran.code, 0, ran.out)
    assert.equal(existsSync(refused), true)
    assert.match(ran.out, /type \/resume, then pick it/)
    assert.equal(pc.who(pc.data), 'work')
  } finally {
    pc.done()
  }
})

test('nothing moves while Desktop stays open, when the account folder is missing, or when its set-aside name is taken', { timeout: 150_000 }, async () => {
  const pc = computer(6000)
  try {
    const open = await runHelper(pc, { ...pc.params, waitSeconds: 3 })
    assert.equal(open.code, 2, open.out)
    assert.match(open.out, /still open, so nothing changed/)
    if (pc.desktop.exitCode === null) await new Promise(resolve => pc.desktop.once('exit', resolve))
    const missing = await runHelper(pc, { ...pc.params, target: join(pc.parent, 'saved-gone') })
    assert.equal(missing.code, 1, missing.out)
    mkdirSync(pc.params.park)
    const taken = await runHelper(pc, pc.params)
    assert.equal(taken.code, 1, taken.out)
    assert.match(taken.out, /already exists/)
    assert.equal(pc.who(pc.data), 'home')
    assert.equal(pc.who(pc.target), 'work')
    assert.equal(existsSync(pc.opened), false)
  } finally {
    pc.done()
  }
})

test('a new sign-in sets the current account aside with nothing in its place, and Enter takes the person back', { timeout: 150_000 }, async () => {
  const pc = computer()
  try {
    const fresh = join(pc.parent, 'saved-personal')
    const ran = await runHelper(pc, { ...pc.params, label: 'Personal', target: undefined, resume: undefined, claudes: [], undoPark: fresh,
      autoClose: false }, { input: '\n\n', expectedLaunches: 2 })
    assert.equal(ran.code, 0, ran.out)
    assert.match(ran.out, /Sidebar: no session to resume/)
    assert.match(ran.out, /Back where you were/)
    assert.equal(pc.launches(), 2)
    // Desktop's folder is the one it had again; the new sign-in's own (empty here: the stand-in made none) went nowhere.
    assert.equal(pc.who(pc.data), 'home')
    assert.equal(existsSync(pc.params.park), false)
  } finally {
    pc.done()
  }
})

test('a program still running from inside Desktop folder is waited for', { timeout: 150_000 }, async () => {
  const pc = computer(500)
  let inside
  try {
    if (isWindows) {
      const program = join(pc.data, 'ping.exe')
      copyFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'PING.EXE'), program)
      inside = spawn(program, ['-n', '7', '127.0.0.1'], { stdio: 'ignore' })
    } else {
      writeFileSync(join(pc.data, 'busy.sh'), 'sleep 6\n')
      inside = spawn('/bin/sh', [join(pc.data, 'busy.sh')], { stdio: 'ignore' })
    }
    const started = Date.now()
    const ran = await runHelper(pc, pc.params)
    assert.equal(ran.code, 0, ran.out)
    assert.ok(Date.now() - started >= 4_000, 'it waited for the program in the folder')
    assert.equal(pc.who(pc.data), 'work')
  } finally {
    if (inside?.exitCode === null) await new Promise(resolve => inside.once('exit', resolve))
    pc.done()
  }
})
