import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { cliCommand, outcomeText, UPDATE_LEASE_KEY, updateAfar } from '../src/update/apply'
import {
  afarLine, knownOffer, offerNow, refreshOffer, SWITCH_TOLD_KEY, tellOnce, TOLD_KEY, updateFromPhone, versionCheck, type UpdatingMessage,
} from '../src/update/index'
import { cacheParts, installKind, isGitHubSource, SWITCH_LINE } from '../src/update/install'
import { CHECK_EVERY_MS, isNewer, latestRelease, MANIFEST_URL, RELEASE_KEY } from '../src/update/release'
import { isJustUpdated, lastReload, markReload, needsReload, RELOAD_BY_HAND, RELOAD_BY_RESTART, RELOAD_KEY, reloadIfAsked } from '../src/update/reload'
import { localStore } from './mirror-store'

// Afar's own update path (docs/updating.md): the newest release read
// from GitHub at most once a day, an install from the GitHub marketplace
// updated by Claude Code's own CLI, every session reloading when idle, and
// what keeps phones paired (the store, the data folder) never touched.

const PLUGINS = '/home/me/.claude/plugins'
const ROOT = PLUGINS + '/cache/afar/afar/0.1.0'
const ENGINE = '/home/me/.local/bin/claude'
const GITHUB = { afar: { source: { source: 'github', repo: 'nk-batman21/afar' }, installLocation: PLUGINS + '/marketplaces/afar' } }
const manifest = (version: string) => JSON.stringify({ name: 'afar', version })
const installed = (...versions: string[]) =>
  JSON.stringify({ version: 2, plugins: { 'afar@afar': versions.map(version => ({ scope: 'user', version, installPath: PLUGINS + '/cache/afar/afar/' + version })) } })

type Options = {
  root?: string
  store?: ReturnType<typeof localStore>
  files?: Record<string, string>
  env?: Record<string, string>
  /** What GitHub serves for plugin.json: a version, a status, or a thrown error (offline). */
  github?: () => string | number | Promise<string | number>
  /** Each CLI run's answer; by default 0, and `plugin update` installs 0.1.1. */
  cli?: (argv: string[]) => CliResult | Promise<CliResult>
  commands?: (name: string) => Promise<{ text: string }>
  /** The version `plugin update` leaves installed. */
  installs?: string
}

type CliResult = { exitCode: number; stdout?: string; stderr?: string }

function computer(options: Options = {}) {
  const files = new Map(Object.entries({
    [ROOT + '/.claude-plugin/plugin.json']: manifest('0.1.0'),
    [PLUGINS + '/known_marketplaces.json']: JSON.stringify(GITHUB),
    [PLUGINS + '/installed_plugins.json']: installed('0.1.0'),
    ...options.files,
  }))
  const ran: string[][] = []
  const commandEnv: Record<string, string>[] = []
  const fetched: string[] = []
  const ranCommands: string[] = []
  const notes: string[] = []
  const written: string[] = []
  const timers: (() => void)[] = []
  const state = new Map<string, { value: unknown; version: number }>()
  const $ = {
    plugin: { name: 'afar', root: options.root ?? ROOT },
    store: options.store ?? localStore(),
    // The session's `$.state`, which a reload keeps.
    state: {
      get: async (ref: { key: string }) => state.get(ref.key) ?? { value: undefined, version: 0 },
      set: async (ref: { key: string }, value: unknown) => {
        const version = (state.get(ref.key)?.version ?? 0) + 1
        state.set(ref.key, { value, version })
        return { isSet: true, version }
      },
    },
    env: { get: async (name: string) => ({ HOME: '/home/me', CLAUDE_CODE_EXECPATH: ENGINE, ...options.env })[name] },
    fs: {
      read: async (path: string) => {
        const text = files.get(path)
        if (text === undefined) throw new Error('ENOENT ' + path)
        return text
      },
      write: async (path: string, text: string) => { written.push(path); files.set(path, text) },
      exists: async (path: string) => files.has(path),
      stat: async (path: string) => (files.has(path) ? { kind: 'file', size: 1, mtimeMs: 0 } : Promise.reject(new Error('ENOENT'))),
    },
    process: {
      run: async (argv: readonly string[], opts: { env?: Record<string, string> }) => {
        ran.push([...argv])
        commandEnv.push(opts.env ?? {})
        const answer = await options.cli?.([...argv]) ?? { exitCode: 0 }
        if (answer.exitCode === 0 && argv.includes('update') && argv.includes('afar@afar')) {
          files.set(PLUGINS + '/installed_plugins.json', installed(options.installs ?? '0.1.1'))
        }
        return { stdout: '', stderr: '', ...answer }
      },
    },
    http: {
      fetch: async (url: string) => {
        fetched.push(url)
        const served = options.github ? await options.github() : '0.1.1'
        if (typeof served === 'number') return { ok: false, status: served, text: 'Not Found', headers: {} }
        return { ok: true, status: 200, text: manifest(served), headers: {} }
      },
    },
    command: {
      run: async ({ command }: { command: string }) => {
        ranCommands.push(command)
        return options.commands ? options.commands(command) : { text: '' }
      },
    },
    session: { append: async (row: { message: { content: { text: string }[] } }) => { notes.push(row.message.content[0]!.text) } },
    ui: { log: (text: string) => { notes.push(text) } },
    clock: {
      after: (_ms: number, fn: () => void) => { timers.push(fn); return { cancel() {} } },
      every: () => ({ cancel() {} }),
      now: async () => Date.now(),
      sleep: async () => {},
    },
  } as unknown as EngineInterface
  return { $, files, ran, commandEnv, fetched, ranCommands, notes, written, timers }
}

/** What pairs the phones and runs the relay, as a computer that paired one holds it in `$.store`. */
async function paired($: EngineInterface) {
  const kept = {
    'identity.machine': { publicKey: 'machine-public', privateKey: { kty: 'EC', d: 'secret' } },
    'identity.devices': [{ deviceId: 'phone-1', label: 'iPhone · Safari', pairKey: 'k1', relay: 'https://box.tail1.ts.net' }],
    'relay.here': { base: 'https://box.tail1.ts.net', port: 8790 },
    'relay.choice': 'https://box.tail1.ts.net',
    'accounts.list': [{ id: 'work', label: 'Work' }],
  }
  for (const [key, value] of Object.entries(kept)) await $.store.set(key, value)
  return kept
}

test('versions compare as numbers, a pre-release before its release, and anything else is never newer', () => {
  expect(isNewer('0.1.1', '0.1.0')).toBe(true)
  expect(isNewer('0.10.0', '0.9.9')).toBe(true)
  expect(isNewer('1.0.0', '1.0.0')).toBe(false)
  expect(isNewer('0.1.0', '0.1.1')).toBe(false)
  expect(isNewer('0.2.0', '0.2.0-beta.1')).toBe(true)
  expect(isNewer('0.2.0-beta.1', '0.2.0')).toBe(false)
  expect(isNewer('latest', '0.1.0')).toBe(false)
  expect(isNewer('0.1.1', undefined)).toBe(false)
})

test('an install from the GitHub marketplace is told from a folder, a zip or --plugin-dir by Claude Code\'s own records', async () => {
  expect(cacheParts(ROOT)).toEqual({ plugins: PLUGINS, marketplace: 'afar', plugin: 'afar', separator: '/' })
  expect(cacheParts('C:\\Users\\me\\.claude\\plugins\\cache\\afar\\afar\\0.1.0')?.plugins).toBe('C:\\Users\\me\\.claude\\plugins')
  expect(cacheParts('/work/afar/plugin')).toBeUndefined()
  expect(isGitHubSource({ source: 'github', repo: 'NK-Batman21/afar' })).toBe(true)
  expect(isGitHubSource({ source: 'git', url: 'https://github.com/nk-batman21/afar.git' })).toBe(true)
  expect(isGitHubSource({ source: 'git', url: 'https://github.com/someone/afar.git' })).toBe(false)
  expect(isGitHubSource({ source: 'directory' })).toBe(false)
  expect((await installKind(computer().$)).kind).toBe('github')
  const folder = computer({ files: { [PLUGINS + '/known_marketplaces.json']: JSON.stringify({ afar: { source: { source: 'directory', path: '/work/afar' } } }) } })
  expect((await installKind(folder.$)).kind).toBe('folder')
  expect((await installKind(computer({ root: '/work/afar/plugin' }).$)).kind).toBe('folder')
  const unreadable = computer({ files: { [PLUGINS + '/known_marketplaces.json']: '{' } })
  expect((await installKind(unreadable.$)).kind).toBe('unknown')
})

test('the newest release is read from GitHub without a sign-in at most once a day, and a failed look says nothing', async () => {
  let served: string | number = '0.1.1'
  const c = computer({ github: () => served })
  const now = Date.parse('2026-12-10T10:00:00Z')
  expect(await latestRelease(c.$, CHECK_EVERY_MS, now)).toBe('0.1.1')
  expect(c.fetched).toEqual([MANIFEST_URL])
  // Another session the same day reads what the first learned.
  expect(await latestRelease(c.$, CHECK_EVERY_MS, now + 60_000)).toBe('0.1.1')
  expect(c.fetched).toHaveLength(1)
  // A day later, a private repository (404) or a rate limit keeps the last answer, quietly.
  served = 404
  expect(await latestRelease(c.$, CHECK_EVERY_MS, now + CHECK_EVERY_MS)).toBe('0.1.1')
  expect(c.fetched).toHaveLength(2)
  expect(await c.$.store.get(RELEASE_KEY)).toEqual({ at: now + CHECK_EVERY_MS, latest: '0.1.1' })
  expect(c.notes).toEqual([])
  // Never anything but a plain version.
  const odd = computer({ github: () => '<html>' })
  expect(await latestRelease(odd.$, CHECK_EVERY_MS, now)).toBeUndefined()
})

test('a newer release is said once on the computer and offered to the phones, only for an install that updates itself', async () => {
  const c = computer()
  await tellOnce(c.$)
  await tellOnce(c.$)
  expect(c.notes).toHaveLength(1)
  expect(c.notes[0]).toContain('Afar 0.1.1 is out; this session runs 0.1.0. Type /afar update')
  expect(await c.$.store.get(TOLD_KEY)).toBe('0.1.1')
  expect(offerNow()).toEqual({ running: '0.1.0', latest: '0.1.1' })
  // Up to date: no line, no offer.
  const current = computer({ github: () => '0.1.0' })
  await tellOnce(current.$)
  expect(current.notes).toEqual([])
  expect(offerNow()).toBeUndefined()
  // A folder install offers nothing to the phones; /afar says once how to move to GitHub's marketplace.
  const folder = computer({ root: '/work/afar/plugin', files: { '/work/afar/plugin/.claude-plugin/plugin.json': manifest('0.1.0') } })
  expect(await refreshOffer(folder.$)).toBeUndefined()
  const switchLines = await Promise.all([afarLine(folder.$), afarLine(folder.$)])
  expect(switchLines.filter(Boolean)).toEqual([SWITCH_LINE])
  expect(await afarLine(folder.$)).toBeUndefined()
  expect(await folder.$.store.get(SWITCH_TOLD_KEY)).toBe(true)
  expect(SWITCH_LINE).toContain('claude plugin uninstall afar@afar --keep-data')
  // While the repository is private GitHub serves nothing, and a folder install hears nothing either.
  const hidden = computer({ root: '/work/afar/plugin', github: () => 404, files: { '/work/afar/plugin/.claude-plugin/plugin.json': manifest('0.1.0') } })
  expect(await afarLine(hidden.$)).toBeUndefined()
  expect(await hidden.$.store.get(SWITCH_TOLD_KEY)).toBeUndefined()
})

test('a phone ping only reads the release cache, and sessions starting together fetch one manifest', async () => {
  const store = localStore()
  const a = computer({ store })
  const b = computer({ store })
  expect(await knownOffer(a.$)).toBeUndefined()
  expect(a.fetched).toEqual([])
  await Promise.all([latestRelease(a.$), latestRelease(b.$)])
  expect([...a.fetched, ...b.fetched]).toEqual([MANIFEST_URL])
  expect(await knownOffer(b.$)).toEqual({ running: '0.1.0', latest: '0.1.1' })
  expect([...a.fetched, ...b.fetched]).toEqual([MANIFEST_URL])
})

test('sessions that both see a cached release only announce it once on the computer', async () => {
  const store = localStore()
  const a = computer({ store })
  const b = computer({ store })
  await store.set(RELEASE_KEY, { at: Date.now(), latest: '0.1.1' })
  await Promise.all([tellOnce(a.$), tellOnce(b.$)])
  expect([...a.notes, ...b.notes]).toHaveLength(1)
  expect(await store.get(TOLD_KEY)).toBe('0.1.1')
})

test('a delayed manifest response cannot replace a more recent release check', async () => {
  const store = localStore()
  let started!: () => void
  const fetching = new Promise<void>(resolve => { started = resolve })
  let finish!: (version: string) => void
  const waiting = new Promise<string>(resolve => { finish = resolve })
  const slow = computer({ store, github: () => { started(); return waiting } })
  const recent = computer({ store, github: () => '0.1.2' })
  const now = Date.now()
  const first = latestRelease(slow.$, CHECK_EVERY_MS, now)
  await fetching
  try {
    expect(await latestRelease(recent.$, CHECK_EVERY_MS, now + CHECK_EVERY_MS)).toBe('0.1.2')
  } finally {
    finish('0.1.1')
  }
  expect(await first).toBe('0.1.2')
  expect(await store.get(RELEASE_KEY)).toEqual({ at: now + CHECK_EVERY_MS, latest: '0.1.2' })
})

test('/afar update runs the marketplace and plugin updates with the Claude Code this session runs on, and keeps every pairing', async () => {
  const c = computer()
  const kept = await paired(c.$)
  const outcome = await updateAfar(c.$)
  expect(outcome).toEqual({ step: 'reloading', version: '0.1.1' })
  expect(c.ran).toEqual([[ENGINE, 'plugin', 'marketplace', 'update', 'afar'], [ENGINE, 'plugin', 'update', 'afar@afar']])
  // Nothing about signing in, settings or the plugin's data: only those two commands, and no file written by Afar.
  for (const env of c.commandEnv) expect(env).toMatchObject({ GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' })
  expect(c.written).toEqual([])
  // The keys, the paired phones, the relay and its choice, the accounts: as they were.
  for (const [key, value] of Object.entries(kept)) expect(await c.$.store.get(key)).toEqual(value)
  expect(await lastReload(c.$)).toMatchObject({ version: '0.1.1' })
  expect(await c.$.store.get(UPDATE_LEASE_KEY)).toBeUndefined()
  expect(outcomeText(outcome)).toContain('Updated Afar to 0.1.1')
})

test('without a Claude Code of its own, the update looks for `claude` on PATH and explains when none is found', async () => {
  // Nothing found at all: said plainly, with the manual steps, and nothing run.
  const none = computer({ env: { CLAUDE_CODE_EXECPATH: '' }, cli: () => ({ exitCode: 1 }) })
  const outcome = await updateAfar(none.$)
  expect(outcome).toEqual({ step: 'failed', reason: 'no-claude' })
  expect(none.ran.filter(argv => argv.includes('plugin'))).toEqual([])
  expect(outcomeText(outcome)).toContain('claude plugin marketplace update afar, then claude plugin update afar@afar')
  const onPath = computer({
    env: { CLAUDE_CODE_EXECPATH: '' },
    cli: argv => (argv[0] === 'sh' ? { exitCode: 0, stdout: '/usr/local/bin/claude\n' } : { exitCode: 0 }),
  })
  expect(await cliCommand(onPath.$)).toEqual(['/usr/local/bin/claude'])
})

test('an update asked twice in one session only runs once, and can be tried again after the installer fails', async () => {
  let started!: () => void
  const firstCommand = new Promise<void>(resolve => { started = resolve })
  let finish!: () => void
  const paused = new Promise<void>(resolve => { finish = resolve })
  let first = true
  const c = computer({ cli: async argv => {
    if (first && argv.includes('marketplace')) {
      first = false
      started()
      await paused
      return { exitCode: 1 }
    }
    return { exitCode: 0 }
  } })
  const updating = updateAfar(c.$)
  await firstCommand
  try {
    expect(await updateAfar(c.$)).toEqual({ step: 'failed', reason: 'busy' })
    expect(c.ran).toEqual([[ENGINE, 'plugin', 'marketplace', 'update', 'afar']])
  } finally {
    finish()
  }
  expect(await updating).toMatchObject({ step: 'failed', reason: 'failed' })
  expect(await lastReload(c.$)).toBeUndefined()
  expect(await updateAfar(c.$)).toEqual({ step: 'reloading', version: '0.1.1' })
})

test('a failed command changes nothing and says what failed and how to update by hand; a second update waits for the first', async () => {
  const c = computer({ cli: argv => (argv.includes('marketplace') ? { exitCode: 1, stderr: 'Failed to update marketplace: network error' } : { exitCode: 0 }) })
  const kept = await paired(c.$)
  const outcome = await updateAfar(c.$)
  expect(outcome).toMatchObject({ step: 'failed', reason: 'failed' })
  expect(outcomeText(outcome)).toContain('Failed to update marketplace: network error')
  expect(outcomeText(outcome)).toContain('To update by hand')
  expect(c.ran).toHaveLength(1)
  expect(await lastReload(c.$)).toBeUndefined()
  for (const [key, value] of Object.entries(kept)) expect(await c.$.store.get(key)).toEqual(value)
  // Another session or phone holds the update.
  const busy = computer()
  await busy.$.store.set(UPDATE_LEASE_KEY, { owner: 'another', until: Date.now() + 60_000 })
  expect(await updateAfar(busy.$)).toEqual({ step: 'failed', reason: 'busy' })
  expect(busy.ran).toEqual([])
  // A folder install is never updated in place.
  const folder = computer({ root: '/work/afar/plugin' })
  expect(await updateAfar(folder.$)).toEqual({ step: 'failed', reason: 'not-github' })
  expect(folder.ran).toEqual([])
  // Claude Code found nothing newer: up to date, no reload.
  const same = computer({ installs: '0.1.0' })
  expect(await updateAfar(same.$)).toEqual({ step: 'current', version: '0.1.0' })
  expect(await lastReload(same.$)).toBeUndefined()
})

test('after an update each session on older code reloads once, through Claude Code, which runs it when the session is idle', async () => {
  const c = computer()
  expect(await needsReload(c.$)).toBe(false)
  await markReload(c.$, '0.1.1')
  expect(await needsReload(c.$)).toBe(true)
  const results = await Promise.all([reloadIfAsked(c.$), reloadIfAsked(c.$)])
  expect(results.filter(Boolean)).toHaveLength(1)
  expect(await reloadIfAsked(c.$)).toBe(false)
  expect(c.ranCommands).toEqual(['reload-plugins'])
  // Code loaded after the update, or already on that version, does not reload.
  expect(await needsReload(c.$, Date.now() + 1000)).toBe(false)
  const newRoot = PLUGINS + '/cache/afar/afar/0.1.1'
  const fresh = computer({ files: { [newRoot + '/.claude-plugin/plugin.json']: manifest('0.1.1') }, root: newRoot })
  await markReload(fresh.$, '0.1.1')
  expect(await needsReload(fresh.$, 0)).toBe(false)
  expect(await fresh.$.store.get(RELOAD_KEY)).toMatchObject({ version: '0.1.1' })
})

test('newer code put in the plugin folder by hand reloads each session once when idle, with no update noted', async () => {
  // A folder of its own: build.ts holds one look at a folder for 30 seconds.
  const root = '/work/afar-folder/plugin'
  const BUILD = root + '/hooks/build-id.txt'
  const c = computer({ root, files: { [BUILD]: '0123456789ab\n' } })
  expect(await lastReload(c.$)).toBeUndefined()
  const results = await Promise.all([reloadIfAsked(c.$), reloadIfAsked(c.$)])
  expect(results.filter(Boolean)).toHaveLength(1)
  expect(c.ranCommands).toEqual(['reload-plugins'])
  // After that reload the session keeps which build it reloaded for: had the reload not brought that code (a copy
  // still under way), it does not ask again for the same build, only for the next one.
  expect(await c.$.state.get({ plugin: 'afar', key: 'reloadedFor' } as const)).toMatchObject({ value: '0123456789ab' })
  const after = computer({ root, files: { [BUILD]: '0123456789ab' } })
  await after.$.state.set({ plugin: 'afar', key: 'reloadedFor' } as const, '0123456789ab')
  expect(await reloadIfAsked(after.$)).toBe(false)
  const nextRoot = '/work/afar-next/plugin'
  const next = computer({ root: nextRoot, files: { [nextRoot + '/hooks/build-id.txt']: 'ba9876543210' } })
  await next.$.state.set({ plugin: 'afar', key: 'reloadedFor' } as const, '0123456789ab')
  expect(await reloadIfAsked(next.$)).toBe(true)
  expect([after.ranCommands, next.ranCommands]).toEqual([[], ['reload-plugins']])
  // A folder that cannot say which build it holds asks for nothing.
  const unsaid = computer({ root: '/work/unsaid', files: { '/work/unsaid/hooks/build-id.txt': 'not a build' } })
  expect(await reloadIfAsked(unsaid.$)).toBe(false)
})

test('the first session on the new code brings the relay here along at once, and only shortly after the update', async () => {
  const root = PLUGINS + '/cache/afar/afar/0.1.1'
  const c = computer({ root, files: { [root + '/.claude-plugin/plugin.json']: manifest('0.1.1') } })
  const at = Date.now() - 60_000
  await markReload(c.$, '0.1.1', at)
  expect(await isJustUpdated(c.$, Date.now(), Date.now())).toBe(true)
  expect(await isJustUpdated(c.$, at + 16 * 60_000, Date.now())).toBe(false)
  // Code from before the update is not the new code.
  expect(await isJustUpdated(c.$, Date.now(), at - 1)).toBe(false)
})

test("a phone's Update is answered to it: updating at once, then reloading with the version, and the computer says who asked", async () => {
  let reloaded!: () => void
  const commandRan = new Promise<void>(resolve => { reloaded = resolve })
  const c = computer({ commands: async () => { reloaded(); return { text: '' } } })
  await refreshOffer(c.$)
  const sent: UpdatingMessage[] = []
  await updateFromPhone(c.$, 'u1', 'iPhone', m => sent.push(m))
  expect(sent).toEqual([
    { v: 1, type: 'afar.updating', requestId: 'u1', step: 'updating', version: '0.1.1' },
    { v: 1, type: 'afar.updating', requestId: 'u1', step: 'reloading', version: '0.1.1' },
  ])
  expect(c.notes[0]).toContain('updating Afar to 0.1.1, as asked on iPhone')
  // The offer is gone at once, and this session reloads once the answer is out.
  expect(offerNow()).toBeUndefined()
  expect(c.ranCommands).toEqual([])
  expect(c.timers).toHaveLength(1)
  for (const timer of c.timers) timer()
  await commandRan
  expect(c.ranCommands).toEqual(['reload-plugins'])
  // A failure is a reason the phone can say, not a stack.
  const folder = computer({ root: '/work/afar/plugin' })
  const told: UpdatingMessage[] = []
  await updateFromPhone(folder.$, 'u2', 'iPhone', m => told.push(m))
  expect(told.at(-1)).toEqual({ v: 1, type: 'afar.updating', requestId: 'u2', step: 'failed', reason: 'not-github' })
})

test('a host that refuses /reload-plugins gets a line to reload by hand, once', async () => {
  const c = computer({ commands: async () => { throw new Error('unknown command') } })
  await markReload(c.$, '0.1.1')
  expect(await reloadIfAsked(c.$)).toBe(true)
  expect(c.notes).toEqual(['afar: ' + RELOAD_BY_HAND])
})

test('Claude Desktop, which answers /reload-plugins with words that it is not available, gets a line to open a new session, once', async () => {
  const c = computer({ commands: async () => ({ text: "/reload-plugins isn't available over a remote connection in this session." }) })
  await markReload(c.$, '0.1.1')
  expect(await reloadIfAsked(c.$)).toBe(true)
  expect(await reloadIfAsked(c.$)).toBe(false)
  expect(c.notes).toEqual(['afar: ' + RELOAD_BY_RESTART])
  // A reload that went through says what it read and adds no line.
  const done = computer({ commands: async () => ({ text: 'Reloaded: 3 plugins · 22 skills · 7 agents · 0 hooks · 0 plugin LSP servers' }) })
  await markReload(done.$, '0.1.1')
  expect(await reloadIfAsked(done.$)).toBe(true)
  expect(done.notes).toEqual([])
})

test('once Claude Desktop refused the reload, no session there on that Claude Code asks again: the line alone says what to do', async () => {
  const refused = { text: "/reload-plugins isn't available over a remote connection in this session." }
  const store = localStore()
  // Each a session of its own: one process asks once for a build, so each folder holds another.
  const host = (entry: string, version: string, build: string) => {
    const root = '/work/refused-' + build + '/plugin'
    const c = computer({ store, root, env: { CLAUDE_CODE_ENTRYPOINT: entry }, commands: async () => refused,
      files: { [root + '/hooks/build-id.txt']: build } })
    Object.assign(c.$.session, { version: async () => ({ version }) })
    return c
  }
  const ran = async (c: ReturnType<typeof host>) => {
    expect(await reloadIfAsked(c.$)).toBe(true)
    // Claude Code puts "afar: " before a log line itself, where its version is known.
    expect(c.notes).toEqual([RELOAD_BY_RESTART])
    return c.ranCommands
  }
  expect(await ran(host('claude-desktop', '2.1.345', 'aaaaaaaaaaa1'))).toEqual(['reload-plugins'])
  expect(await ran(host('claude-desktop', '2.1.345', 'aaaaaaaaaaa2'))).toEqual([])
  // Another version may take it again, and a terminal on the same one is asked for itself.
  expect(await ran(host('cli', '2.1.345', 'aaaaaaaaaaa3'))).toEqual(['reload-plugins'])
  expect(await ran(host('claude-desktop', '2.1.350', 'aaaaaaaaaaa4'))).toEqual(['reload-plugins'])
})

test("/afar doctor names the version, how it was installed and a newer release as last looked at, with no request", async () => {
  const c = computer()
  expect(await versionCheck(c.$)).toEqual({ name: 'Version', level: 'ok', text: 'Afar 0.1.0 from GitHub.' })
  await c.$.store.set(RELEASE_KEY, { at: Date.now(), latest: '0.1.1' })
  expect(await versionCheck(c.$)).toEqual({ name: 'Version', level: 'note',
    text: 'Afar 0.1.0 from GitHub; 0.1.1 is out. Type /afar update to update it on this computer.' })
  const folder = computer({ root: '/work/afar/plugin', files: { '/work/afar/plugin/.claude-plugin/plugin.json': manifest('0.1.0') } })
  const line = await versionCheck(folder.$)
  expect(line.level).toBe('note')
  expect(line.text).toContain('Afar 0.1.0, installed from a folder or a zip, so it does not update itself. To get updates from GitHub')
  expect(c.fetched.length + folder.fetched.length).toBe(0)
})
