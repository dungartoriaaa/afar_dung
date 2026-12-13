import { expect, test } from 'claude-code/testing'
import { hubHelper } from '../src/bridge/socket'
import { connectChrome } from '../src/browser/commands'
import { installBundled, MAX_HELPER_BYTES, NO_HELPER, obtainHelper, pinnedHelper } from '../src/browser/core-download'
import type { CorePin } from '../src/browser/core-release'
import { DEV_EXTENSION_ID } from '../src/browser/extension'
import { obtainNet } from '../src/own-relay/net-download'
import { asidePattern, besideFiles, DATA, fakeComputer, partPattern, ROOT, sha256Hex, type FakeOptions } from './browser-fakes'

// A test build of Afar carries its helpers in the plugin folder (`bin/`, named
// as a release names them) and pins them with no download address: the one
// for this computer is set up from there when it matches the pin, never run
// from there, and nothing is downloaded. On 2.1.335 (one engine version per
// file); the OS's own copy before 2.1.335 is in helper-bundle-old.test.ts.

const HELPER = btoa('MZ a pretend helper, several bytes long')
const NODE = btoa('MZ a pretend Tailscale node')
const OTHER = btoa('MZ some other program')
const BASE = 'https://github.com/nk-batman21/afar/releases/download/core-v0.2.0/'
const CURL = 'C:\\Windows\\System32\\curl.exe'

const WIN_BUNDLE = ROOT + '\\bin\\afar-core-x86_64-pc-windows-msvc.exe'
const WIN_NET_BUNDLE = ROOT + '\\bin\\afar-net-x86_64-pc-windows-msvc.exe'
const WIN_BIN = DATA + '\\bin\\afar-core.exe'
const WIN_NET = DATA + '\\bin\\afar-net.exe'

const MAC_ROOT = '/Users/someone/.claude/plugins/cache/afar/afar/0.1.0'
const MAC_DATA = '/Users/someone/.claude/plugins/data/afar'
const MAC_BUNDLE = MAC_ROOT + '/bin/afar-core-aarch64-apple-darwin'
const MAC_BIN = MAC_DATA + '/bin/afar-core'
const XATTR = '/usr/bin/xattr'

/** A test build's pin: every target of the bundle, no download address. */
async function testPin(extra: Partial<CorePin> = {}): Promise<CorePin> {
  const core = await sha256Hex(HELPER)
  const net = await sha256Hex(NODE)
  return {
    version: '0.1.0-test', baseUrl: '',
    sha256: { 'x86_64-pc-windows-msvc': core, 'aarch64-apple-darwin': core, 'x86_64-unknown-linux-musl': core },
    netSha256: { 'x86_64-pc-windows-msvc': net, 'aarch64-apple-darwin': net, 'x86_64-unknown-linux-musl': net },
    ...extra,
  }
}

function windows(options: FakeOptions = {}) {
  return fakeComputer({ version: '2.1.335', machine: { sysname: 'Windows_NT', machine: 'x86_64' }, helperSummary: '{}', ...options })
}

function mac(options: FakeOptions = {}) {
  return fakeComputer({ version: '2.1.335', machine: { sysname: 'Darwin', machine: 'arm64' }, env: { TEMP: '/private/tmp' },
    data: MAC_DATA, root: MAC_ROOT, ...options })
}

test('a bundled helper that matches the pin is set up in the data folder and run from there, with nothing downloaded', async () => {
  const c = windows({ download: { base64: OTHER } })
  c.files.set(WIN_BUNDLE, { base64: HELPER })
  const text = await connectChrome(c.$, await testPin())
  expect(c.ran).toEqual([[WIN_BIN, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]])
  expect(c.files.get(WIN_BIN)).toEqual({ base64: HELPER })
  expect(besideFiles(c.files, WIN_BIN)).toEqual([])
  // The plugin folder's copy stays as it came.
  expect(c.files.get(WIN_BUNDLE)).toEqual({ base64: HELPER })
  expect(text).toContain('Set up the Chrome helper 0.1.0-test that came with Afar and checked it against its pinned SHA-256.')
  expect(text).not.toContain('Downloaded')
  // Once in place it is used as it is.
  expect(await obtainHelper(c.$, await testPin())).toEqual({ binary: WIN_BIN })
})

test('the bundled build comes first even where the pin can download, and is set up where nothing may be downloaded', async () => {
  const c = windows({ download: { base64: HELPER } })
  c.files.set(WIN_BUNDLE, { base64: HELPER })
  expect(await obtainHelper(c.$, await testPin({ baseUrl: BASE }))).toEqual({ binary: WIN_BIN, fromBundle: '0.1.0-test' })
  expect(c.ran).toEqual([])
  // A hub with an unaccepted AFAR_CORE_BIN may not download, yet the build Afar came with is already on this computer.
  const held = windows({ env: { AFAR_CORE_BIN: 'C:\\Tools\\afar-core.exe' } })
  held.files.set(WIN_BUNDLE, { base64: HELPER })
  expect(await pinnedHelper(held.$, await testPin(), false)).toEqual({ binary: WIN_BIN, fromBundle: '0.1.0-test' })
  expect(await hubHelper(held.$, await testPin())).toEqual({ binary: WIN_BIN })
  expect(held.ran).toEqual([])
})

test('a bundled file that does not match the pin is ignored: downloaded when the pin can, else a clear problem and nothing run', async () => {
  const fetched = windows({ download: { base64: HELPER } })
  fetched.files.set(WIN_BUNDLE, { base64: OTHER })
  expect(await obtainHelper(fetched.$, await testPin({ baseUrl: BASE }))).toEqual({ binary: WIN_BIN, downloaded: '0.1.0-test' })
  expect(fetched.ran.map(argv => argv[0])).toEqual([CURL])

  const offline = windows()
  offline.files.set(WIN_BUNDLE, { base64: OTHER })
  expect(await obtainHelper(offline.$, await testPin())).toEqual({ problem: `Afar's Chrome helper in the plugin folder (${WIN_BUNDLE}) ` +
    'does not match the SHA-256 this Afar pins, so Afar ran nothing, and this build of Afar downloads none. Install this Afar build again from its zip.' })
  expect(offline.ran).toEqual([])
  expect(offline.files.has(WIN_BIN)).toBe(false)

  const none = windows()
  expect(await obtainHelper(none.$, await testPin())).toEqual({ problem: "Afar's Chrome helper for this computer is not in the plugin folder, " +
    'and this build of Afar downloads none. Install the Afar build made for this computer, or set AFAR_CORE_BIN to the full path of afar-core.' })
  expect(none.ran).toEqual([])
})

test('on macOS the checked copy is made executable and freed from quarantine; the plugin folder keeps its file as it came', async () => {
  const c = mac()
  c.files.set(MAC_BUNDLE, { base64: HELPER })
  c.quarantined.add(MAC_BUNDLE)
  expect(await obtainHelper(c.$, await testPin())).toEqual({ binary: MAC_BIN, fromBundle: '0.1.0-test' })
  const part = c.ran[0]![2]!
  expect(part).toMatch(partPattern(MAC_BIN))
  expect(c.ran).toEqual([['chmod', '755', part], [XATTR, '-p', 'com.apple.quarantine', part], [XATTR, '-d', 'com.apple.quarantine', part]])
  expect(c.quarantined.has(MAC_BIN)).toBe(false)
  expect(c.quarantined.has(MAC_BUNDLE)).toBe(true)

  // A copy with no flag is left alone.
  const clean = mac()
  clean.files.set(MAC_BUNDLE, { base64: HELPER })
  await obtainHelper(clean.$, await testPin())
  expect(clean.ran.filter(argv => argv[0] === XATTR)).toEqual([[XATTR, '-p', 'com.apple.quarantine', expect.stringMatching(partPattern(MAC_BIN))]])

  // A flag that cannot be lifted leaves nothing in place, and nothing runs.
  const stuck = mac({ quarantineStays: true })
  stuck.files.set(MAC_BUNDLE, { base64: HELPER })
  stuck.quarantined.add(MAC_BUNDLE)
  expect(await obtainHelper(stuck.$, await testPin())).toEqual({ problem: "Afar couldn't set up the Chrome helper it came with: " +
    "macOS's quarantine flag could not be lifted from it." })
  expect(stuck.files.has(MAC_BIN)).toBe(false)
  expect(besideFiles(stuck.files, MAC_BIN)).toEqual([])
})

test('quarantine is never touched for a file that does not match the pin, nor anywhere but macOS', async () => {
  const wrong = mac()
  wrong.files.set(MAC_BUNDLE, { base64: OTHER })
  wrong.quarantined.add(MAC_BUNDLE)
  expect('problem' in await obtainHelper(wrong.$, await testPin())).toBe(true)
  expect(wrong.ran).toEqual([])
  expect(wrong.quarantined.has(MAC_BUNDLE)).toBe(true)

  const linux = fakeComputer({ version: '2.1.335', machine: { sysname: 'Linux', machine: 'x86_64' }, env: { TEMP: '/tmp' },
    data: '/home/someone/.claude/plugins/data/afar', root: '/home/someone/.claude/plugins/cache/afar/afar/0.1.0' })
  const linuxBundle = '/home/someone/.claude/plugins/cache/afar/afar/0.1.0/bin/afar-core-x86_64-unknown-linux-musl'
  linux.files.set(linuxBundle, { base64: HELPER })
  linux.quarantined.add(linuxBundle)
  expect(await obtainHelper(linux.$, await testPin())).toEqual({ binary: '/home/someone/.claude/plugins/data/afar/bin/afar-core', fromBundle: '0.1.0-test' })
  expect(linux.ran).toEqual([['chmod', '755', expect.stringMatching(partPattern('/home/someone/.claude/plugins/data/afar/bin/afar-core'))]])

  const win = windows()
  win.files.set(WIN_BUNDLE, { base64: HELPER })
  win.quarantined.add(WIN_BUNDLE)
  await obtainHelper(win.$, await testPin())
  expect(win.ran).toEqual([])
})

test('with no build for this computer nothing in the plugin folder is read, as before', async () => {
  const bsd = windows({ machine: { sysname: 'FreeBSD', machine: 'amd64' } })
  bsd.files.set(ROOT + '\\bin\\afar-core-x86_64-unknown-freebsd', { base64: HELPER })
  expect(await obtainHelper(bsd.$, await testPin()))
    .toEqual({ problem: 'Afar has no Chrome helper built for FreeBSD on amd64. Set AFAR_CORE_BIN to the full path of an afar-core built for it.' })
  const arm = windows({ machine: { sysname: 'Windows_NT', machine: 'arm64' } })
  arm.files.set(ROOT + '\\bin\\afar-core-aarch64-pc-windows-msvc.exe', { base64: HELPER })
  expect(await obtainHelper(arm.$, await testPin())).toEqual({ problem: NO_HELPER })
  expect([...bsd.ran, ...arm.ran]).toEqual([])
})

test('afar-net is set up from the plugin folder the same way, and a mismatch is named', async () => {
  const c = windows()
  c.files.set(WIN_NET_BUNDLE, { base64: NODE })
  expect(await obtainNet(c.$, await testPin())).toEqual({ binary: WIN_NET, fromBundle: '0.1.0-test' })
  expect(c.files.get(WIN_NET)).toEqual({ base64: NODE })
  expect(c.ran).toEqual([])
  const wrong = windows()
  wrong.files.set(WIN_NET_BUNDLE, { base64: OTHER })
  expect(await obtainNet(wrong.$, await testPin())).toEqual({ problem: `Afar's built-in Tailscale node in the plugin folder (${WIN_NET_BUNDLE}) ` +
    'does not match the SHA-256 this Afar pins, so Afar ran nothing, and this build of Afar downloads none. Install this Afar build again from its zip.' })
  expect(wrong.files.has(WIN_NET)).toBe(false)
})

test('two setups at once each use a part of their own, and both end with the pinned build in place', async () => {
  const c = windows()
  c.files.set(WIN_BUNDLE, { base64: HELPER })
  c.files.set(WIN_NET_BUNDLE, { base64: NODE })
  const pin = await testPin()
  // A hub, the dashboard and /afar chrome connect may each ask for the helper while it is being set up.
  const [first, second] = await Promise.all([obtainHelper(c.$, pin), obtainHelper(c.$, pin)])
  expect(first).toEqual({ binary: WIN_BIN, fromBundle: '0.1.0-test' })
  expect(second).toEqual({ binary: WIN_BIN, fromBundle: '0.1.0-test' })
  expect(c.files.get(WIN_BIN)).toEqual({ base64: HELPER })
  const nets = await Promise.all([obtainNet(c.$, pin), obtainNet(c.$, pin)])
  expect(nets).toEqual([{ binary: WIN_NET, fromBundle: '0.1.0-test' }, { binary: WIN_NET, fromBundle: '0.1.0-test' }])
  expect([...besideFiles(c.files, WIN_BIN), ...besideFiles(c.files, WIN_NET)]).toEqual([])
})

test('an attempt that fails while another put the pinned build in place answers with that build', async () => {
  const c = windows()
  c.files.set(WIN_BIN, { base64: HELPER })
  // Another session's hub runs the build it just set up, so this attempt's move fails.
  c.inUse.add(WIN_BIN)
  const failure = await installBundled(c.$, WIN_BUNDLE, await sha256Hex(HELPER), WIN_BIN, MAX_HELPER_BYTES, false)
  expect(failure).toBeUndefined()
  c.files.set(WIN_BUNDLE, { base64: HELPER })
  expect(await installBundled(c.$, WIN_BUNDLE, await sha256Hex(HELPER), WIN_BIN, MAX_HELPER_BYTES, false)).toBeUndefined()
  // Nothing was moved aside for a build that is already the pinned one.
  expect(besideFiles(c.files, WIN_BIN)).toEqual([])
  expect(c.files.get(WIN_BIN)).toEqual({ base64: HELPER })
})

test('on Windows a new pin replaces the helper while it runs: the running one moves aside and goes on a later start', async () => {
  const c = windows()
  c.files.set(WIN_BIN, { base64: OTHER })
  c.inUse.add(WIN_BIN)
  c.files.set(WIN_BUNDLE, { base64: HELPER })
  expect(await obtainHelper(c.$, await testPin())).toEqual({ binary: WIN_BIN, fromBundle: '0.1.0-test' })
  expect(c.files.get(WIN_BIN)).toEqual({ base64: HELPER })
  // The running one keeps its bytes under a name of its own, beside the new one.
  const aside = besideFiles(c.files, WIN_BIN)
  expect(aside).toEqual([expect.stringMatching(asidePattern(WIN_BIN))])
  expect(aside[0]).toMatch(/\\afar-core\.[0-9a-z]+-[0-9a-z]+\.old\.exe$/)
  expect(c.files.get(aside[0]!)).toEqual({ base64: OTHER })
  expect(c.inUse.has(aside[0]!)).toBe(true)
  // While it still runs a later start leaves it; once it has stopped, the next start removes it.
  expect(await obtainHelper(c.$, await testPin())).toEqual({ binary: WIN_BIN })
  expect(c.files.has(aside[0]!)).toBe(true)
  c.inUse.clear()
  expect(await obtainHelper(c.$, await testPin())).toEqual({ binary: WIN_BIN })
  expect(besideFiles(c.files, WIN_BIN)).toEqual([])
  expect(c.ran).toEqual([])
})

test('a part an attempt that stopped half way left is removed once it is older than any attempt, never a fresh one', async () => {
  const c = windows()
  c.files.set(WIN_BIN, { base64: HELPER })
  const stale = `${WIN_BIN}.${(Date.now() - 2 * 60 * 60 * 1000).toString(36)}-0a1b2c3d.part`
  const fresh = `${WIN_BIN}.${Date.now().toString(36)}-0a1b2c3d.part`
  const someoneElse = DATA + '\\bin\\notes.0a-0a1b2c3d.part'
  for (const name of [stale, fresh, someoneElse]) c.files.set(name, { base64: OTHER })
  expect(await obtainHelper(c.$, await testPin())).toEqual({ binary: WIN_BIN })
  expect(c.files.has(stale)).toBe(false)
  expect(c.files.has(fresh)).toBe(true)
  expect(c.files.has(someoneElse)).toBe(true)
})
