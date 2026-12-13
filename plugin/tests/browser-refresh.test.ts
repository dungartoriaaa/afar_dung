import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { OLDER_TEXT } from '../src/browser/careful'
import { ACCEPTED_KEY, answerHelper, DECLINED_KEY, USE_IT } from '../src/browser/helper-trust'
import { installBrowser } from '../src/browser/index'
import { OLDER_CONNECT_TEXT, recordSetUp, refreshChrome } from '../src/browser/refresh'
import { mirroredQuestion, type PhoneMay } from '../src/mirror/asks'
import { browserHooks, fakeComputer, fakeHost, LOCAL, sha256Hex, type FakeHost, type FakeOptions } from './browser-fakes'

// Chrome's side catching up with Afar at a session's start (docs/chrome-link.md,
// "Keeping Chrome up to date"): once the person said yes to the setup, a
// helper carrying another extension build registers again without asking, and
// each connected extension of another build is told to reload; one that
// cannot gets the person one line, once per build. A helper AFAR_CORE_BIN
// names runs only from the path the person accepted, and the start never asks
// about it: the pane's row and one line do.

const V = '2.1.335'
const HELPER = 'C:\\Tools\\afar-core.exe'
const BYTES = btoa('MZ a developer build of afar-core')
const REBUILT = btoa('MZ the same path, rebuilt')
const BUILD_JSON = LOCAL + '\\Afar\\extension\\build.json'
const MANIFEST_JSON = LOCAL + '\\Afar\\extension\\manifest.json'
const TOLD = 'Afar: Afar Browser Link was updated on this computer. Reload Afar Browser Link in chrome://extensions (Chrome profile Work).'
const bundle = (buildId: string) => JSON.stringify({ extension: { bundled: true, buildId } })
let nextPort = 7600

/** The helper AFAR_CORE_BIN names on disk with `bytes`, its path accepted as a yes leaves it. */
async function accepted(computer: ReturnType<typeof fakeComputer>, bytes = BYTES) {
  computer.files.set(HELPER, { base64: bytes })
  await computer.$.store.set(ACCEPTED_KEY, { path: HELPER, sha256: await sha256Hex(bytes) })
}

/** A computer with the person's yes to the setup on record and AFAR_CORE_BIN naming HELPER; what a phone could do with each question. */
async function setUp(options: FakeOptions = {}) {
  const computer = fakeComputer({ version: V, hosts: [profile('old1')], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2'), ...options })
  const phones: (PhoneMay | undefined)[] = []
  const ask = computer.$.ui.ask
  ;(computer.$.ui as { ask: EngineInterface['ui']['ask'] }).ask = async (asked: string, dialog?: unknown) => {
    phones.push(mirroredQuestion({ questions: [{ question: asked, options: [] }] })?.phone)
    return ask(asked, dialog as never)
  }
  await recordSetUp(computer.$)
  return { computer, phones }
}

function profile(buildId?: string): FakeHost & { reloads: unknown[] } {
  const reloads: unknown[] = []
  const host = fakeHost(nextPort++, 'Work', { ...(buildId && { buildId }) })
  host.methods = { 'extension.reload': params => { reloads.push(params); return { reloading: true } } }
  return Object.assign(host, { reloads })
}

test('without the person\'s yes on record nothing runs', async () => {
  const computer = fakeComputer({ version: V, hosts: [profile('old1')], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2') })
  expect(await refreshChrome(computer.$)).toBeUndefined()
  expect(computer.ran).toEqual([])
})

test('a helper carrying a newer build registers again without asking, and the extension is told to reload', async () => {
  const host = profile('old1')
  const computer = fakeComputer({ version: V, hosts: [host], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2') })
  await accepted(computer)
  computer.files.set(BUILD_JSON, JSON.stringify({ buildId: 'old1' }))
  await recordSetUp(computer.$)
  expect(await refreshChrome(computer.$)).toEqual({ registered: true, reloaded: ['Work'], older: [] })
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info', 'register-native-host'])
  expect(host.reloads).toEqual([{ buildId: 'new2' }])
  expect(computer.asked).toEqual([])
})

test('the same build everywhere changes nothing; an extension that did not reload yet is told again', async () => {
  const current = profile('new2')
  const behind = profile('old1')
  const computer = fakeComputer({ version: V, hosts: [current, behind], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2') })
  await accepted(computer)
  computer.files.set(BUILD_JSON, JSON.stringify({ buildId: 'new2' }))
  await recordSetUp(computer.$)
  expect(await refreshChrome(computer.$)).toEqual({ registered: false, reloaded: ['Work'], older: [] })
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info'])
  expect([current.reloads, behind.reloads]).toEqual([[], [{ buildId: 'new2' }]])
})

test('an extension too old to reload itself gets one line saying to reload it, once per build, not at every session start', async () => {
  const host = fakeHost(nextPort++, 'Work')
  host.methods = { 'extension.reload': () => { throw { code: 'unknown-method', message: 'no method extension.reload' } } }
  const options = { version: V, hosts: [host], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2') }
  const computer = fakeComputer(options)
  await accepted(computer)
  await recordSetUp(computer.$)
  expect(await refreshChrome(computer.$)).toEqual({ registered: true, reloaded: [], older: ['Work'] })
  expect(computer.logs).toEqual([TOLD])
  // The next sessions start with the folder current and the extension still behind: nothing more is said.
  computer.files.set(BUILD_JSON, JSON.stringify({ buildId: 'new2' }))
  for (let i = 0; i < 2; i++) expect(await refreshChrome(computer.$)).toEqual({ registered: false, reloaded: [], older: ['Work'] })
  expect(computer.logs).toEqual([TOLD])
  // A newer build is told once more.
  options.bundleInfo = bundle('new3')
  expect(await refreshChrome(computer.$)).toEqual({ registered: true, reloaded: [], older: ['Work'] })
  expect(computer.logs).toEqual([TOLD, TOLD])
})

test('a setup from before the yes was kept counts as the yes: a stale extension folder is rewritten without asking, a current one is left alone', async () => {
  const host = profile('old1')
  const computer = fakeComputer({ version: V, hosts: [host], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2') })
  await accepted(computer)
  computer.files.set(MANIFEST_JSON, '{}')
  computer.files.set(BUILD_JSON, JSON.stringify({ buildId: 'old1' }))
  expect(await refreshChrome(computer.$)).toEqual({ registered: true, reloaded: ['Work'], older: [] })
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info', 'register-native-host'])
  expect(host.reloads).toEqual([{ buildId: 'new2' }])
  // The helper wrote its build and the extension reloaded to it: the next start changes nothing and says nothing.
  computer.files.set(BUILD_JSON, JSON.stringify({ buildId: 'new2' }))
  host.buildId = 'new2'
  expect(await refreshChrome(computer.$)).toEqual({ registered: false, reloaded: [], older: [] })
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info', 'register-native-host', 'bundle-info'])
  expect([computer.asked, computer.logs]).toEqual([[], []])
})

/** A Work profile with the person's tab 5 open, whose extension is too old for Careful mode and for extension.reload. */
function olderHost(): FakeHost {
  const host = fakeHost(nextPort++, 'Work', { tabs: [{ tabId: 5, url: 'https://example.com/', title: 'Example' }] })
  const missing = (method: string) => () => { throw { code: 'unknown-method', message: `no method ${method}` } }
  host.methods = { 'extension.reload': missing('extension.reload'), 'careful.get': missing('careful.get') }
  return host
}

test('a step that meets an older extension waits until Afar rewrote the folder, then says to press reload; the person is told once', async () => {
  const host = olderHost()
  const computer = fakeComputer({ version: V, hosts: [host], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2'), answers: [] })
  await accepted(computer)
  await recordSetUp(computer.$)
  computer.files.set(BUILD_JSON, JSON.stringify({ buildId: 'old1' }))
  // The helper's registration ends when the test says, and the step says when it met the older extension.
  let register!: () => void
  const registering = new Promise<void>(resolve => { register = resolve })
  const process = computer.$.process as unknown as { run: (argv: string[], options?: unknown) => Promise<unknown> }
  const run = process.run
  process.run = async (argv, options) => {
    if (argv[1] === 'register-native-host') await registering
    return run(argv, options)
  }
  let met!: () => void
  const meeting = new Promise<void>(resolve => { met = resolve })
  const missing = host.methods!['careful.get']!
  host.methods!['careful.get'] = params => { met(); return missing(params) }
  const hooks = browserHooks(installBrowser)
  await hooks.start(computer.$)
  let answer: { deny?: string } | undefined
  const step = hooks.tool(computer.$, 'browser_text', { tabId: 5 }).then(got => { answer = got })
  await meeting
  for (let i = 0; i < 500; i++) await Promise.resolve()
  expect(answer).toBeUndefined()
  register()
  await step
  expect(answer?.deny).toBe(OLDER_TEXT)
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info', 'register-native-host'])
  expect(computer.logs.filter(line => line.includes('chrome://extensions'))).toEqual([TOLD])
  // The next step neither checks again nor tells the person again.
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 5 })).deny).toBe(OLDER_TEXT)
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info', 'register-native-host'])
  expect(computer.logs.filter(line => line.includes('chrome://extensions'))).toEqual([TOLD])
})

test('with no setup Afar can update, a step that meets an older extension sends the person to /afar chrome connect first', async () => {
  const computer = fakeComputer({ version: V, hosts: [olderHost()], env: { AFAR_CORE_BIN: HELPER }, bundleInfo: bundle('new2'), answers: [] })
  const hooks = browserHooks(installBrowser)
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_text', { tabId: 5 })).deny).toBe(OLDER_CONNECT_TEXT)
  expect(computer.ran).toEqual([])
})

test('a helper too old to say its build changes nothing', async () => {
  const computer = fakeComputer({ version: V, hosts: [profile('old1')], env: { AFAR_CORE_BIN: HELPER } })
  await accepted(computer)
  await recordSetUp(computer.$)
  expect(await refreshChrome(computer.$)).toBeUndefined()
  expect(computer.ran.map(argv => argv[1])).toEqual(['bundle-info'])
})

/** What the start drew in the pane (the row's atom), as the engine was told. */
function paneRows(computer: ReturnType<typeof fakeComputer>): string[] {
  const rows: string[] = []
  ;(computer.$ as unknown as { state: { set: (...args: unknown[]) => Promise<unknown> } }).state.set = async (...args: unknown[]) => {
    rows.push(JSON.stringify(args))
    return { isSet: true, version: rows.length }
  }
  return rows
}

test('a session start never asks about or runs a helper at a path not accepted: the pane row and one line say so, and Use it there runs it next time', async () => {
  const { computer, phones } = await setUp()
  computer.files.set(HELPER, { base64: BYTES })
  const rows = paneRows(computer)
  expect(await refreshChrome(computer.$)).toBeUndefined()
  expect([computer.asked, computer.ran, phones]).toEqual([[], [], []])
  expect(rows.some(row => row.includes('helperAsk') && row.includes(JSON.stringify(HELPER).slice(1, -1)))).toBe(true)
  const lines = () => computer.logs.filter(line => line.includes('not accepted on this computer'))
  expect(lines()).toEqual([`Afar: AFAR_CORE_BIN names a helper at ${HELPER} that is not accepted on this computer, so Afar does not run it; ` +
    'phones use the pinned helper or the relay meanwhile. Press Use it in the Afar pane (/afar), or run /afar chrome connect.'])
  await refreshChrome(computer.$)
  expect([computer.asked.length, lines().length]).toEqual([0, 1])
  // Use it approves only the path and bytes for which this row was drawn.
  await answerHelper(computer.$, USE_IT, { path: HELPER, sha256: await sha256Hex(BYTES) })
  expect(await computer.$.store.get(ACCEPTED_KEY)).toEqual({ path: HELPER, sha256: await sha256Hex(BYTES) })
  expect(await refreshChrome(computer.$)).toEqual({ registered: true, reloaded: ['Work'], older: [] })
  expect(computer.asked).toEqual([])
})

test('a rebuilt helper waits for its own approval; a stale pane answer never approves the replacement', async () => {
  const { computer } = await setUp()
  await accepted(computer)
  computer.files.set(HELPER, { base64: REBUILT })
  expect(await refreshChrome(computer.$)).toBeUndefined()
  await answerHelper(computer.$, USE_IT, { path: HELPER, sha256: await sha256Hex(BYTES) })
  expect(await refreshChrome(computer.$)).toBeUndefined()
  expect([computer.ran, computer.asked]).toEqual([[], []])
  await answerHelper(computer.$, USE_IT, { path: HELPER, sha256: await sha256Hex(REBUILT) })
  expect(await refreshChrome(computer.$)).toEqual({ registered: true, reloaded: ['Work'], older: [] })
  expect(computer.asked).toEqual([])

  const declined = await setUp()
  declined.computer.files.set(HELPER, { base64: BYTES })
  await answerHelper(declined.computer.$, 'No', { path: HELPER })
  expect(await declined.computer.$.store.get(DECLINED_KEY)).toEqual({ path: HELPER })
  const rows = paneRows(declined.computer)
  expect(await refreshChrome(declined.computer.$)).toBeUndefined()
  expect([declined.computer.asked, declined.computer.ran, rows]).toEqual([[], [], []])
  expect(declined.computer.logs.at(-1)).toContain('It was declined; /afar chrome connect asks again.')
})

