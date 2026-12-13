// scripts/afar-server.sh (docs/server.md) against the mod: the run script and
// systemd unit it writes must be the ones /afar keep-on writes, so keep-on and
// keep-off manage both; pair-link asks the host through its private folder; and
// setup runs its steps in order with stub commands (Linux only). Every run uses
// a temporary HOME and stubs, never the real Claude Code or service manager.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const SCRIPT = fileURLToPath(new URL('../../scripts/afar-server.sh', import.meta.url))
const LOGIN_ITEM = fileURLToPath(new URL('../src/launch/login-item.ts', import.meta.url))
const isLinux = process.platform === 'linux'
// A developer's own helper paths are no input of these runs: setup checks and keeps whatever these name.
delete process.env.AFAR_CORE_BIN
delete process.env.AFAR_NET_BIN

/** login-item.ts bundled for node, or undefined where esbuild cannot run (another OS's install). */
async function loginItem() {
  try {
    const { build } = await import('esbuild')
    const outfile = join(mkdtempSync(join(tmpdir(), 'afar-login-item-')), 'login-item.mjs')
    await build({ entryPoints: [LOGIN_ITEM], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'silent' })
    return await import('file://' + outfile.replace(/\\/g, '/'))
  } catch {
    return undefined
  }
}

// Windows names cannot hold a double quote.
function sandbox(name = 'afar srv %$' + (isLinux ? '"' : '') + 'x') {
  const root = mkdtempSync(join(tmpdir(), 'afar-srv-'))
  const home = join(root, name)
  const bin = join(home, '.local', 'bin')
  mkdirSync(bin, { recursive: true })
  return { root, home, bin, log: join(root, 'calls.log') }
}

function stub(folder, name, body) {
  const file = join(folder, name)
  writeFileSync(file, '#!/bin/sh\n' + body + '\n')
  chmodSync(file, 0o755)
  return file
}

function posix(path) {
  return path.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => '/' + d.toLowerCase())
}

test('the run script is word for word the one /afar keep-on writes', async t => {
  const mod = await loginItem()
  if (!mod) return t.skip('esbuild cannot run here')
  const script = readFileSync(SCRIPT, 'utf8')
  const body = /<<'AFAR_RUN'\n([\s\S]*?\n)AFAR_RUN\n/.exec(script)?.[1]
  assert.equal(body, mod.POSIX_RUN)
})

test('the unit setup writes is the one /afar keep-on writes, with a home folder needing quotes', async t => {
  const mod = await loginItem()
  if (!mod) return t.skip('esbuild cannot run here')
  const box = sandbox()
  try {
    const claude = stub(box.bin, 'claude', 'exit 0')
    const env = { ...process.env, HOME: posix(box.home), PATH: box.bin + delimiter + process.env.PATH, AFAR_RELAY_URL: 'https://relay.example' }
    delete env.CLAUDE_CONFIG_DIR
    delete env.AFAR_APP_ORIGIN
    const run = spawnSync('sh', [SCRIPT, 'unit'], { env, encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    const home = posix(box.home)
    // The value as systemd reads it: up to the closing quote, past an escaped one (the home holds a quote on Linux).
    const quoted = run.stdout.match(/AFAR_LAUNCH_PATH=((?:\\.|[^"\\])*)"/)[1]
    const path = quoted.replace(/\\(.)/g, '$1').replace(/%%/g, '%')
    const plan = {
      os: 'linux', folder: home + '/.claude/afar-host', separator: '/', home, engine: posix(claude), path,
      env: { AFAR_HOST: '1', AFAR_RELAY_URL: 'https://relay.example' },
    }
    assert.equal(run.stdout, mod.systemdUnit(plan, home + '/.claude/afar-host/run.sh'))
    assert.match(run.stdout, /ExecStart=\/bin\/sh "[^"]*srv %%\$\$/)
    assert.match(run.stdout, /\nKillMode=process\n/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('a run without --relay keeps the relay and key the unit holds, word for word, however often it runs', () => {
  const box = sandbox('home')
  try {
    const units = join(box.home, '.config', 'systemd', 'user')
    mkdirSync(units, { recursive: true })
    const env = { ...process.env, HOME: posix(box.home), AFAR_SERVER_UNIT: 'afar-test-keep.service' }
    for (const name of ['CLAUDE_CONFIG_DIR', 'XDG_CONFIG_HOME', 'AFAR_APP_ORIGIN', 'AFAR_RELAY_URL', 'AFAR_RELAY_KEY']) delete env[name]
    const unit = (/** @type {Record<string, string>} */ extra) => {
      const run = spawnSync('sh', [SCRIPT, 'unit'], { env: { ...env, ...extra }, encoding: 'utf8' })
      assert.equal(run.status, 0, run.stderr)
      writeFileSync(join(units, 'afar-test-keep.service'), run.stdout)
      return run.stdout
    }
    const first = unit({ AFAR_RELAY_URL: 'https://relay.example', AFAR_RELAY_KEY: 'k%1"2\\3$x' })
    assert.match(first, /\nEnvironment="AFAR_RELAY_KEY=k%%1\\"2\\\\3\$x"\n/)
    assert.equal(unit({}), first)
    assert.equal(unit({}), first)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

/** util-linux `script` gives the script a terminal, as a person over `ssh -t` has; none on Windows or macOS here. */
const hasTerminal = isLinux && spawnSync('script', ['-qec', 'true', '/dev/null']).status === 0

/** `sh` running the script with these arguments, in a terminal of its own when `isAtTerminal`; its output with plain line ends. */
function runScript(args, env, isAtTerminal) {
  const quote = (/** @type {string} */ word) => "'" + word.replace(/'/g, "'\\''") + "'"
  const child = isAtTerminal
    ? spawn('script', ['-qec', ['sh', SCRIPT, ...args].map(quote).join(' '), '/dev/null'], { env })
    : spawn('sh', [SCRIPT, ...args], { env })
  let out = ''
  child.stdout.on('data', d => { out += d })
  child.stderr.on('data', d => { out += d })
  return { child, out: () => out.replace(/\r\n/g, '\n') }
}

/** Runs pair-link (in a terminal unless `isAtTerminal` is false) while `answer` plays the host: it sees the ask and writes the answer beside it. */
function pairLink(box, answer, wait = '20', isAtTerminal = true) {
  const links = join(box.home, '.claude', 'afar-host', 'links')
  mkdirSync(links, { recursive: true, mode: 0o700 })
  const env = { ...process.env, HOME: posix(box.home), AFAR_SERVER_LINK_WAIT: wait }
  delete env.CLAUDE_CONFIG_DIR
  const { child, out } = runScript(['pair-link'], env, isAtTerminal)
  const seen = []
  const host = setInterval(() => {
    for (const name of readdirSync(links)) {
      const id = /^([0-9a-f]{32})\.ask$/.exec(name)?.[1]
      if (!id || seen.includes(id)) continue
      seen.push(id)
      if (answer) writeFileSync(join(links, id + '.link'), JSON.stringify(answer) + '\n')
    }
  }, 100)
  return new Promise(resolve => child.on('close', code => {
    clearInterval(host)
    resolve({ code, out: out(), seen, left: readdirSync(links) })
  }))
}

test('pair-link makes no link without a terminal, so no process running as this user mints one unseen', async () => {
  const box = sandbox('home')
  try {
    const answer = { url: 'https://app.example/#by=link', expiresAt: Date.now() + 600_000, computer: 'SRV', fingerprint: 'AAAA' }
    const { code, out, seen } = await pairLink(box, answer, '3', false)
    assert.equal(code, 1)
    assert.match(out, /pair-link makes a link only in a terminal a person types in/)
    assert.equal(seen.length, 0)
    assert.doesNotMatch(out, /app\.example/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('pair-link asks the host once and prints its link, leaving nothing behind', { skip: !hasTerminal }, async () => {
  const box = sandbox('home')
  try {
    const url = 'https://app.example/#v=1&relay=https%3A%2F%2Frelay.example&ticketId=abc&by=link'
    const { code, out, seen, left } = await pairLink(box, { url, expiresAt: Date.now() + 600_000, computer: 'BA-SERVER-1', fingerprint: 'ABCD 0123 4567' })
    assert.equal(code, 0, out)
    assert.equal(seen.length, 1)
    assert.ok(out.includes(url))
    assert.match(out, /BA-SERVER-1 \(key ABCD 0123 4567\)/)
    assert.match(out, /works once, within 10 minutes/)
    assert.deepEqual(left, [])
    // A relay from before links gave a shorter ticket: the line says the link's own time.
    const short = await pairLink(box, { url, expiresAt: Date.now() + 240_000, computer: 'BA-SERVER-1', fingerprint: 'ABCD 0123 4567' })
    assert.equal(short.code, 0, short.out)
    assert.match(short.out, /works once, within 4 minutes/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('pair-link says why when the host refuses or never answers, and takes its ask back', { skip: !hasTerminal }, async () => {
  const box = sandbox('home')
  try {
    const busy = await pairLink(box, { error: 'too-many' })
    assert.equal(busy.code, 1)
    assert.match(busy.out, /two pairing links are already open/)
    const silent = await pairLink(box, undefined, '2')
    assert.equal(silent.code, 1)
    assert.match(silent.out, /did not answer/)
    assert.deepEqual(silent.left, [])
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('setup installs, keeps the host running, guides the sign-in and ends with a link; run again it repairs only', { skip: !hasTerminal }, async () => {
  const box = sandbox('home')
  const stubs = join(box.root, 'stubs')
  mkdirSync(stubs)
  try {
    const log = box.log
    // Claude Code comes from the installer the curl stub serves; plugins are listed once installed.
    const claudeBody = `echo "claude $*" >> '${log}'
case "$*" in
  "plugin list") [ -f '${box.root}/installed' ] && echo "afar@afar";;
  "plugin install afar@afar") : > '${box.root}/installed';;
  "auth status --json") echo '{"loggedIn": false}';;
esac
exit 0`
    writeFileSync(join(box.root, 'claude'), '#!/bin/sh\n' + claudeBody + '\n')
    stub(stubs, 'curl', `echo "curl $*" >> '${log}'; case "$*" in *relay.example.com/v1/info*) echo '{"afar":1}'; exit 0;; *v1/info*) exit 22;; esac; echo "mkdir -p \\"\\$HOME/.local/bin\\" && cp '${box.root}/claude' \\"\\$HOME/.local/bin/claude\\" && chmod 755 \\"\\$HOME/.local/bin/claude\\""`)
    stub(stubs, 'tmux', 'exit 0')
    stub(stubs, 'systemctl', `echo "systemctl $*" >> '${log}'; exit 0`)
    stub(stubs, 'loginctl', `echo "loginctl $*" >> '${log}'; [ "$1" = show-user ] && echo no; exit 0`)
    rmSync(box.bin, { recursive: true })
    const env = {
      HOME: box.home, PATH: stubs + ':/usr/bin:/bin', AFAR_SERVER_UNIT: 'afar-test-setup.service', AFAR_SERVER_ALLOW_ROOT: '1',
      AFAR_SERVER_NO_SIGN_IN: '1', XDG_RUNTIME_DIR: box.root,
    }
    const answer = { url: 'https://app.example/#by=link', expiresAt: Date.now() + 600_000, computer: 'SRV', fingerprint: 'AAAA BBBB CCCC' }
    const run = (/** @type {string[]} */ args) => {
      const { child, out } = runScript(args, env, true)
      const links = join(box.home, '.claude', 'afar-host', 'links')
      const host = setInterval(() => {
        if (!existsSync(links)) return
        for (const name of readdirSync(links)) {
          const id = /^([0-9a-f]{32})\.ask$/.exec(name)?.[1]
          if (id && !existsSync(join(links, id + '.link'))) writeFileSync(join(links, id + '.link'), JSON.stringify(answer) + '\n')
        }
      }, 100)
      return new Promise(resolve => child.on('close', code => { clearInterval(host); resolve({ code, out: out() }) }))
    }

    const bad = await run(['--relay', 'http://relay.example.com'])
    assert.equal(bad.code, 1)
    assert.match(bad.out, /the relay must be an https address/)
    const silent = await run(['--relay', 'https://not-a-relay.example'])
    assert.equal(silent.code, 1)
    assert.match(silent.out, /is not an Afar relay that answers/)
    writeFileSync(log, '')

    const first = await run(['--relay', 'https://relay.example.com/', '--relay-key', 'team-key-123'])
    assert.equal(first.code, 0, first.out)
    const calls = readFileSync(log, 'utf8').trim().split('\n')
    const order = ['curl -fsSL https://claude.ai/install.sh', 'claude plugin marketplace add nk-batman21/afar', 'claude plugin install afar@afar',
      'loginctl enable-linger', 'systemctl --user restart afar-test-setup.service', 'claude auth status --json']
    let at = -1
    for (const call of order) {
      const next = calls.findIndex((line, i) => i > at && line.startsWith(call))
      assert.ok(next > at, `${call} after the steps before it in:\n${calls.join('\n')}`)
      at = next
    }
    const unit = readFileSync(join(box.home, '.config', 'systemd', 'user', 'afar-test-setup.service'), 'utf8')
    assert.match(unit, /Environment="AFAR_LAUNCH_ENGINE=[^"]*\/\.local\/bin\/claude"/)
    // Many servers, one relay: the host uses it from the start.
    assert.match(unit, /\nEnvironment="AFAR_RELAY_URL=https:\/\/relay\.example\.com"\nEnvironment="AFAR_RELAY_KEY=team-key-123"\n/)
    // The relay's key lives only in the service's environment, in a file only this user reads, and is never printed.
    assert.equal(statSync(join(box.home, '.config', 'systemd', 'user', 'afar-test-setup.service')).mode & 0o777, 0o600)
    assert.doesNotMatch(first.out, /team-key-123/)
    assert.ok(existsSync(join(box.home, '.claude', 'afar-host', 'run.sh')))
    for (const folder of ['.claude', '.claude/afar-host', '.claude/afar-host/links']) {
      assert.equal(statSync(join(box.home, folder)).mode & 0o777, 0o700, folder)
    }
    assert.match(first.out, /Run: claude\n/)
    assert.match(first.out, /Afar never sees the code/)
    assert.ok(first.out.includes(answer.url))

    writeFileSync(log, '')
    const again = await run([])
    assert.equal(again.code, 0, again.out)
    const repeat = readFileSync(log, 'utf8')
    assert.doesNotMatch(repeat, /install.sh|plugin install|marketplace add|systemctl --user restart/)
    assert.match(repeat, /claude plugin update afar@afar/)
    assert.match(repeat, /systemctl --user enable --now afar-test-setup.service/)
    // Run again without --relay, it keeps the relay the unit names.
    assert.match(readFileSync(join(box.home, '.config', 'systemd', 'user', 'afar-test-setup.service'), 'utf8'), /AFAR_RELAY_URL=https:\/\/relay\.example\.com"\nEnvironment="AFAR_RELAY_KEY=team-key-123"/)
    assert.doesNotMatch(again.out, /team-key-123/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('without systemd, setup starts the host and adds it to cron, running nothing a setting holds', { skip: !isLinux }, async () => {
  const box = sandbox('home')
  const stubs = join(box.root, 'stubs')
  mkdirSync(stubs)
  const pidFile = join(box.home, '.claude', 'afar-host', 'host.pid')
  try {
    const key = `k%1"2\\3$(touch '${box.root}/ran')`
    writeFileSync(join(box.bin, 'claude'), `#!/bin/sh\ncase "$*" in "plugin list") echo "afar@afar";; "auth status --json") echo '{"loggedIn": true}';; -p*) env > '${box.root}/host-env';; esac\nexit 0\n`)
    chmodSync(join(box.bin, 'claude'), 0o755)
    stub(stubs, 'curl', `echo '{"afar":1}'`)
    stub(stubs, 'tmux', 'exit 0')
    stub(stubs, 'systemctl', 'exit 1')
    stub(stubs, 'crontab', `[ "$1" = -l ] && { cat '${box.root}/crontab' 2>/dev/null; exit 0; }; cat > '${box.root}/crontab'`)
    const env = {
      HOME: box.home, PATH: stubs + ':/usr/bin:/bin', AFAR_SERVER_UNIT: 'afar-test-cron.service', AFAR_SERVER_ALLOW_ROOT: '1',
      AFAR_SERVER_NO_SIGN_IN: '1', XDG_RUNTIME_DIR: box.root, AFAR_RELAY_KEY: key,
    }
    const answer = { url: 'https://app.example/#by=link', expiresAt: Date.now() + 600_000, computer: 'SRV', fingerprint: 'AAAA BBBB CCCC' }
    const child = spawn('sh', [SCRIPT, '--relay', 'https://relay.example.com'], { env })
    let out = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { out += d })
    const links = join(box.home, '.claude', 'afar-host', 'links')
    const host = setInterval(() => {
      if (!existsSync(links)) return
      for (const name of readdirSync(links)) {
        const id = /^([0-9a-f]{32})\.ask$/.exec(name)?.[1]
        if (id && !existsSync(join(links, id + '.link'))) writeFileSync(join(links, id + '.link'), JSON.stringify(answer) + '\n')
      }
    }, 100)
    const code = await new Promise(resolve => child.on('close', resolve))
    clearInterval(host)
    assert.equal(code, 0, out)
    assert.match(out, /No systemd here: started now, and again at each boot from your crontab/)
    // The shell makes the file before env writes into it: wait for the line, not for the file.
    const hostEnv = join(box.root, 'host-env')
    const hasKey = text => text.split('\n').includes('AFAR_RELAY_KEY=' + key)
    let started = ''
    for (let i = 0; i < 50 && !hasKey(started); i++) {
      await new Promise(r => setTimeout(r, 100))
      if (existsSync(hostEnv)) started = readFileSync(hostEnv, 'utf8')
    }
    assert.ok(hasKey(started), started)
    assert.ok(!existsSync(join(box.root, 'ran')), 'a command in the key ran')
    assert.doesNotMatch(out, /touch/)
    // cron reads a bare % as a line break: each one in the line is escaped.
    const cron = readFileSync(join(box.root, 'crontab'), 'utf8')
    assert.match(cron, /^@reboot .*# afar-host\n$/)
    assert.doesNotMatch(cron, /[^\\]%/)
    // The key and PATH wait in a file only this user reads, never in the crontab or on a command line.
    assert.doesNotMatch(cron, /AFAR_RELAY_KEY|k\\?%1|AFAR_LAUNCH_PATH/)
    const saved = join(box.home, '.claude', 'afar-host', 'host.env')
    assert.equal(statSync(saved).mode & 0o777, 0o600)
    assert.ok(readFileSync(saved, 'utf8').split('\n').includes('AFAR_RELAY_KEY=' + key))
  } finally {
    // Only the host loop this test started: its pid file names it, the leader of its own group.
    const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : 0
    if (pid > 0) try { process.kill(-pid, 'SIGTERM') } catch { try { process.kill(pid, 'SIGTERM') } catch { /* Gone already. */ } }
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('a relay is any https address, and plain http only on a private network address', () => {
  const box = sandbox('home')
  try {
    const env = { ...process.env, HOME: posix(box.home) }
    for (const name of ['CLAUDE_CONFIG_DIR', 'AFAR_RELAY_URL', 'AFAR_RELAY_KEY']) delete env[name]
    const allowed = [
      'https://relay.example.com', 'https://8.8.8.8', 'http://127.0.0.1:8787', 'http://127.9.9.9', 'http://localhost:8787', 'http://[::1]:8787',
      'http://10.0.0.5:8787', 'http://172.16.0.1', 'http://172.31.255.255/', 'http://192.168.1.20', 'http://100.64.0.1', 'http://100.127.1.1',
      'http://169.254.10.10', 'http://[fd00::5]:8787', 'http://[FC12:3456::1]', 'http://[fe80::1]', 'http://[febf::1]', 'http://relay:8787',
      'http://RELAY-1', 'http://relay.local', 'http://relay.lan', 'http://a.b.internal', 'http://relay.intranet', 'http://relay.corp',
      'http://nas.home.arpa', 'http://app.localhost:5173',
    ]
    const refused = [
      'http://relay.example.com', 'http://8.8.8.8', 'http://172.15.0.1', 'http://172.32.0.1', 'http://100.63.0.1', 'http://100.128.0.1',
      'http://192.169.0.1', 'http://169.253.0.1', 'http://11.0.0.1', 'http://[2001:db8::1]', 'http://[fc::1]', 'http://[fec0::1]',
      'http://[::ffff:10.0.0.1]', 'http://010.0.0.1', 'http://10.0.0', 'http://1234', 'http://0x7f000001', 'http://10.1.1.1.example.com',
      'http://relay.local.example.com', 'http://user@relay.local', 'http://relay.local:80x', 'http://relay.local?x=1', 'http://-relay',
      'ftp://relay.local', 'relay.local', 'http://[fd00::5', 'http://',
    ]
    for (const url of [...allowed, ...refused]) {
      const run = spawnSync('sh', [SCRIPT, 'unit', '--relay', url], { env, encoding: 'utf8' })
      assert.equal(run.status, allowed.includes(url) ? 0 : 1, `${url}: ${run.stderr}`)
      if (run.status) assert.match(run.stderr, /http:\/\/ on a private network address/)
    }
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('a relay key read from a file, never a command line, a Windows line end dropped', () => {
  const box = sandbox('home')
  try {
    const file = join(box.root, 'relay-key.txt')
    writeFileSync(file, 'team-key-9\r\n')
    const env = { ...process.env, HOME: posix(box.home) }
    for (const name of ['CLAUDE_CONFIG_DIR', 'AFAR_RELAY_URL', 'AFAR_RELAY_KEY']) delete env[name]
    const run = spawnSync('sh', [SCRIPT, 'unit', '--relay', 'https://relay.example', '--relay-key-file', posix(file)], { env, encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    assert.match(run.stdout, /\nEnvironment="AFAR_RELAY_KEY=team-key-9"\n/)
    const missing = spawnSync('sh', [SCRIPT, 'unit', '--relay-key-file', posix(join(box.root, 'none'))], { env, encoding: 'utf8' })
    assert.equal(missing.status, 1)
    assert.match(missing.stderr, /could not read a key from/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('a setting with a line break or another control character is refused before anything is written', () => {
  const box = sandbox('home')
  try {
    const env = { ...process.env, HOME: posix(box.home), AFAR_RELAY_URL: 'https://relay.example', AFAR_RELAY_KEY: 'abc\nEVIL=1' }
    delete env.CLAUDE_CONFIG_DIR
    const run = spawnSync('sh', [SCRIPT, 'unit'], { env, encoding: 'utf8' })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /The relay key holds a line break or another control character/)
    assert.doesNotMatch(run.stdout + run.stderr, /EVIL/)
    const tab = spawnSync('sh', [SCRIPT, 'unit'], { env: { ...env, AFAR_RELAY_KEY: 'abc\tdef' }, encoding: 'utf8' })
    assert.equal(tab.status, 1)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

/** Runs the script while `answer` plays the host: it reads each ask and writes `answer(ask)` beside it. */
function withHost(box, args, answer, isAtTerminal = false) {
  const links = join(box.home, '.claude', 'afar-host', 'links')
  mkdirSync(links, { recursive: true, mode: 0o700 })
  const env = { ...process.env, HOME: posix(box.home), AFAR_SERVER_LINK_WAIT: '20' }
  for (const name of ['CLAUDE_CONFIG_DIR', 'AFAR_RELAY_URL', 'AFAR_RELAY_KEY']) delete env[name]
  const { child, out } = runScript(args, env, isAtTerminal)
  const asks = []
  const host = setInterval(() => {
    for (const name of readdirSync(links)) {
      const id = /^([0-9a-f]{32})\.ask$/.exec(name)?.[1]
      if (!id || existsSync(join(links, id + '.link'))) continue
      const ask = readFileSync(join(links, name), 'utf8')
      if (!ask.trim() || asks.includes(ask)) continue
      asks.push(ask)
      writeFileSync(join(links, id + '.link'), JSON.stringify(answer(JSON.parse(ask))) + '\n')
    }
  }, 50)
  return new Promise(resolve => child.on('close', code => { clearInterval(host); resolve({ code, out: out(), asks, left: readdirSync(links) }) }))
}

test('path add and remove ask the host, with a key from a file in the ask only, and print what it did', async () => {
  const box = sandbox('home')
  try {
    const file = join(box.root, 'key.txt')
    writeFileSync(file, 'k"2\\x\n')
    const added = await withHost(box, ['path', 'add', 'http://10.0.0.5:8788', '--relay-key-file', posix(file)],
      () => ({ text: 'This computer is now also reachable on http://10.0.0.5:8788.' }))
    assert.equal(added.code, 0, added.out)
    assert.deepEqual(added.asks.map(ask => JSON.parse(ask)), [{ path: 'add', url: 'http://10.0.0.5:8788', key: 'k"2\\x' }])
    assert.match(added.out, /now also reachable on http:\/\/10\.0\.0\.5:8788/)
    assert.doesNotMatch(added.out, /k"2/)
    assert.deepEqual(added.left, [])
    const refused = await withHost(box, ['path', 'remove', 'https://relay.example'], () => ({ text: 'not one of its paths', error: 'refused' }))
    assert.equal(refused.code, 1)
    assert.match(refused.out, /not one of its paths/)
    const bad = await withHost(box, ['path', 'add', 'http://relay.example.com'], () => ({ text: 'never asked' }))
    assert.equal(bad.code, 1)
    assert.equal(bad.asks.length, 0)
    assert.match(bad.out, /http:\/\/ on a private network/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('a Tailscale identity is named as its machine name allows, and its sign-in page shows only in a terminal', async () => {
  const box = sandbox('home')
  try {
    const env = { ...process.env, HOME: posix(box.home) }
    for (const name of ['CLAUDE_CONFIG_DIR', 'AFAR_RELAY_URL', 'AFAR_RELAY_KEY']) delete env[name]
    for (const name of ['Work', 'work_1', 'work-', 'a'.repeat(25)]) {
      const run = spawnSync('sh', [SCRIPT, 'unit', '--tailscale', name], { env, encoding: 'utf8' })
      assert.equal(run.status, 1, name)
      assert.match(run.stderr, /Tailscale identity's name/)
    }
    assert.equal(spawnSync('sh', [SCRIPT, 'unit', '--tailscale', 'work', '--tailscale'], { env, encoding: 'utf8' }).status, 0)
    const silent = await withHost(box, ['tailscale', 'work'], () => ({ net: 'work', text: 'Sign in\nhttps://login.tailscale.com/a/x' }))
    assert.equal(silent.code, 1)
    assert.equal(silent.asks.length, 0)
    assert.doesNotMatch(silent.out, /login\.tailscale\.com/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('tailscale and pair-link --via ask the host in a terminal and print its sign-in page and its link through that way in', { skip: !hasTerminal }, async () => {
  const box = sandbox('home')
  try {
    const net = await withHost(box, ['tailscale', 'work'], ask => ({ net: ask.net, text: 'Sign in to "work"\nhttps://login.tailscale.com/a/x' }), true)
    assert.equal(net.code, 0, net.out)
    assert.deepEqual(net.asks.map(ask => JSON.parse(ask)), [{ net: 'work' }])
    assert.match(net.out, /Tailscale identity work:\n {3}Sign in to "work"\n {3}https:\/\/login\.tailscale\.com\/a\/x/)
    const link = { url: 'https://work.tail-b.ts.net/#by=link', expiresAt: Date.now() + 600_000, computer: 'SRV', fingerprint: 'AAAA', relay: 'https://work.tail-b.ts.net' }
    const via = await withHost(box, ['pair-link', '--via', 'work'], () => link, true)
    assert.equal(via.code, 0, via.out)
    assert.deepEqual(via.asks.map(ask => JSON.parse(ask)), [{ via: 'work' }])
    assert.match(via.out, /Pairing link for SRV \(key AAAA\) through https:\/\/work\.tail-b\.ts\.net:/)
    const each = await withHost(box, ['pair-link', '--each'], ask => ask.paths ? { paths: ['http://10.0.0.5:8788', 'https://work.tail-b.ts.net'] }
      : { ...link, relay: ask.via }, true)
    assert.equal(each.code, 0, each.out)
    assert.deepEqual(each.asks.map(ask => JSON.parse(ask)), [{ paths: true }, { via: 'http://10.0.0.5:8788' }, { via: 'https://work.tail-b.ts.net' }])
    assert.equal(each.out.match(/Pairing link for SRV/g)?.length, 2)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

/** A folder of programs as the pilot bundle holds them: afar-core and afar-net, runnable, changed by this user alone. */
function programs(box) {
  const folder = join(box.root, 'pilot')
  mkdirSync(folder, { mode: 0o755 })
  chmodSync(folder, 0o755)
  return { folder, core: stub(folder, 'afar-core', 'exit 0'), net: stub(folder, 'afar-net', 'exit 0') }
}

test('--core-bin and --net-bin go into the unit by full path, a run without them keeps them, and a path that is no program of this user\'s alone is refused', () => {
  const box = sandbox('home')
  try {
    const { folder, core, net } = programs(box)
    const units = join(box.home, '.config', 'systemd', 'user')
    mkdirSync(units, { recursive: true })
    const env = { ...process.env, HOME: posix(box.home), AFAR_SERVER_UNIT: 'afar-test-bins.service' }
    for (const name of ['CLAUDE_CONFIG_DIR', 'XDG_CONFIG_HOME', 'AFAR_APP_ORIGIN', 'AFAR_RELAY_URL', 'AFAR_RELAY_KEY', 'AFAR_CORE_BIN', 'AFAR_NET_BIN']) delete env[name]
    const unit = (/** @type {string[]} */ args, extra = {}) => spawnSync('sh', [SCRIPT, 'unit', ...args], { env: { ...env, ...extra }, encoding: 'utf8' })
    const first = unit(['--core-bin', posix(core), '--net-bin', posix(net)])
    assert.equal(first.status, 0, first.stderr)
    assert.ok(first.stdout.includes(`\nEnvironment="AFAR_CORE_BIN=${posix(core)}"\nEnvironment="AFAR_NET_BIN=${posix(net)}"\nEnvironment="AFAR_LAUNCH_DIR=`), first.stdout)
    writeFileSync(join(units, 'afar-test-bins.service'), first.stdout)
    assert.equal(unit([]).stdout, first.stdout)
    // The environment names them as the flags do.
    assert.equal(unit([], { AFAR_CORE_BIN: posix(core), AFAR_NET_BIN: posix(net) }).stdout, first.stdout)
    for (const [args, said] of [
      [['--core-bin', 'afar-core'], /--core-bin takes a full path/],
      [['--net-bin', '//server/share/afar-net'], /--net-bin takes a full path/],
      [['--core-bin', posix(join(folder, 'missing'))], /is not a program this user can run/],
    ]) {
      const run = unit(args)
      assert.equal(run.status, 1, args.join(' '))
      assert.match(run.stderr, said)
    }
    if (isLinux) {
      chmodSync(core, 0o644)
      assert.match(unit(['--core-bin', core]).stderr, /is not a program this user can run/)
      chmodSync(core, 0o775)
      assert.match(unit(['--core-bin', core]).stderr, /others can change/)
      chmodSync(core, 0o755)
      chmodSync(folder, 0o777)
      assert.match(unit(['--core-bin', core]).stderr, /anyone can replace/)
      chmodSync(folder, 0o755)
    }
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})

test('a pilot from a checkout: the plugin from its folder, the helper accepted for the host and the host started again once; run again it changes nothing', { skip: !hasTerminal }, async () => {
  const box = sandbox('home')
  const stubs = join(box.root, 'stubs')
  mkdirSync(stubs)
  try {
    const log = box.log
    const { core, net } = programs(box)
    const source = join(box.root, 'afar src')
    mkdirSync(join(source, '.claude-plugin'), { recursive: true })
    writeFileSync(join(source, '.claude-plugin', 'marketplace.json'), '{"name":"afar"}\n')
    const added = join(box.root, 'added')
    stub(box.bin, 'claude', `echo "claude $*" >> '${log}'
case "$*" in
  "plugin list") [ -f '${box.root}/installed' ] && echo "afar@afar";;
  "plugin install afar@afar") : > '${box.root}/installed';;
  "plugin marketplace list") [ -f '${added}' ] && printf '  afar\\n    Source: Folder (%s)\\n' "$(cat '${added}')";;
  "plugin marketplace add "*) printf '%s' "$4" > '${added}';;
  "auth status --json") echo '{"loggedIn": true}';;
esac
exit 0`)
    stub(stubs, 'curl', `echo '{"afar":1}'`)
    stub(stubs, 'tmux', 'exit 0')
    stub(stubs, 'systemctl', `echo "systemctl $*" >> '${log}'; exit 0`)
    stub(stubs, 'loginctl', `[ "$1" = show-user ] && echo yes; exit 0`)
    const env = {
      HOME: box.home, PATH: stubs + ':/usr/bin:/bin', AFAR_SERVER_UNIT: 'afar-test-pilot.service', AFAR_SERVER_ALLOW_ROOT: '1',
      AFAR_SERVER_NO_SIGN_IN: '1', XDG_RUNTIME_DIR: box.root,
    }
    const accepted = new Set()
    const link = { url: 'https://app.example/#by=link', expiresAt: Date.now() + 600_000, computer: 'SRV', fingerprint: 'AAAA' }
    const run = (/** @type {string[]} */ args) => {
      const { child, out } = runScript(args, env, true)
      const links = join(box.home, '.claude', 'afar-host', 'links')
      const asks = []
      const host = setInterval(() => {
        if (!existsSync(links)) return
        for (const name of readdirSync(links)) {
          const id = /^([0-9a-f]{32})\.ask$/.exec(name)?.[1]
          if (!id || existsSync(join(links, id + '.link'))) continue
          const ask = JSON.parse(readFileSync(join(links, name), 'utf8') || '{}')
          asks.push(ask)
          // The host as register.tsx answers: the helper recorded once, then said to be in use.
          const answer = ask.helper !== undefined
            ? (accepted.has(ask.helper) ? { text: `Afar runs its helper from ${ask.helper}.` } : (accepted.add(ask.helper), { text: `Afar runs its helper from ${ask.helper} now.`, isNew: true }))
            : ask.net !== undefined ? { net: ask.net, text: 'Sign in at https://login.tailscale.com/a/x' } : link
          writeFileSync(join(links, id + '.link'), JSON.stringify(answer) + '\n')
        }
      }, 50)
      return new Promise(resolve => child.on('close', code => { clearInterval(host); resolve({ code, out: out(), asks }) }))
    }
    const flags = ['--marketplace', source + '/', '--core-bin', core, '--net-bin', net, '--relay', 'http://10.0.0.5:8788', '--tailscale', 'one']

    const nowhere = await run(['--marketplace', join(box.root, 'nowhere')])
    assert.equal(nowhere.code, 1)
    assert.match(nowhere.out, /--marketplace takes a folder holding \.claude-plugin\/marketplace\.json, or owner\/repo/)
    assert.ok(!existsSync(log), 'nothing ran before the marketplace was checked')

    const first = await run(flags)
    assert.equal(first.code, 0, first.out)
    const calls = readFileSync(log, 'utf8').trim().split('\n')
    const order = [`claude plugin marketplace add ${realpathSync(source)}`, 'claude plugin install afar@afar',
      'systemctl --user restart afar-test-pilot.service', 'systemctl --user restart afar-test-pilot.service', 'claude auth status --json']
    let at = -1
    for (const call of order) {
      const next = calls.findIndex((line, i) => i > at && line === call)
      assert.ok(next > at, `${call} after the steps before it in:\n${calls.join('\n')}`)
      at = next
    }
    assert.deepEqual(first.asks, [{ helper: core }, {}, { net: 'one' }])
    assert.match(first.out, new RegExp(`Afar runs its helper from ${core} now\\.`))
    assert.doesNotMatch(first.out, /No --net-bin/)
    const unit = readFileSync(join(box.home, '.config', 'systemd', 'user', 'afar-test-pilot.service'), 'utf8')
    assert.ok(unit.includes(`\nEnvironment="AFAR_CORE_BIN=${core}"\nEnvironment="AFAR_NET_BIN=${net}"\n`), unit)

    writeFileSync(log, '')
    const again = await run(flags)
    assert.equal(again.code, 0, again.out)
    const repeat = readFileSync(log, 'utf8')
    assert.doesNotMatch(repeat, /marketplace add|plugin install|systemctl --user restart/)
    assert.match(repeat, /claude plugin update afar@afar/)
    assert.deepEqual(again.asks, [{ helper: core }, {}, { net: 'one' }])
    assert.equal(readFileSync(join(box.home, '.config', 'systemd', 'user', 'afar-test-pilot.service'), 'utf8'), unit)

    // A path from the environment alone goes to the host, never accepted.
    writeFileSync(log, '')
    const fromEnv = await new Promise(resolve => {
      const { child, out } = runScript([], { ...env, AFAR_CORE_BIN: core, AFAR_SERVER_LINK_WAIT: '2' }, true)
      child.on('close', code => resolve({ code, out: out() }))
    })
    assert.match(fromEnv.out, /AFAR_CORE_BIN came from your environment, so Afar uses that helper only once accepted: run this again with --core-bin/)
  } finally {
    rmSync(box.root, { recursive: true, force: true })
  }
})
