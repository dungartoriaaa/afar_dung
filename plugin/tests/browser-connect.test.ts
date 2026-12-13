import { expect, test } from 'claude-code/testing'
import { connectChrome } from '../src/browser/commands'
import { coreTarget, MAX_HELPER_BYTES, NO_HELPER } from '../src/browser/core-download'
import { CORE_RELEASE, type CorePin, type CoreTarget } from '../src/browser/core-release'
import { DEV_EXTENSION_ID, installSteps, WARNING_NOTE } from '../src/browser/extension'
import { ACCEPTED_KEY, DECLINED_KEY, helperQuestion, USE_IT } from '../src/browser/helper-trust'
import { asidePattern, besideFiles, DATA, fakeComputer, partPattern, sha256Hex, type FakeOptions } from './browser-fakes'

// /afar chrome connect on a computer with nothing built, on 2.1.335: the
// pinned helper is downloaded, checked against its SHA-256 and only then run.
// 2.1.328 is in browser-connect-mac.test.ts (one engine version per file).

const BIN = DATA + '\\bin\\afar-core.exe'
/** This attempt's own part beside the helper. */
const PART = expect.stringMatching(partPattern(BIN))
const HELPER = btoa('MZ a pretend helper, several bytes long')
const OTHER = btoa('MZ some other program')
const WINDOWS = { sysname: 'Windows_NT', machine: 'x86_64' }
const BASE = 'https://github.com/nk-batman21/afar/releases/download/core-v0.2.0/'
const FOLDER = 'C:\\Users\\someone\\AppData\\Local\\Afar\\extension'
const SUMMARY = JSON.stringify({ action: 'register', extension: { bundled: true, folder: FOLDER, written: 11 } })
const REGISTER = [BIN, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]
/** Windows' own curl by its full path, never a curl.exe in the session's folder. */
const CURL = 'C:\\Windows\\System32\\curl.exe'

async function pin(extra: Partial<CorePin> = {}): Promise<CorePin> {
  const sha = await sha256Hex(HELPER)
  return { version: '0.2.0', baseUrl: BASE, sha256: { 'x86_64-pc-windows-msvc': sha, 'aarch64-apple-darwin': sha }, ...extra }
}

function windows(options: FakeOptions = {}) {
  return fakeComputer({ version: '2.1.335', machine: WINDOWS, helperSummary: SUMMARY, ...options })
}

test('a missing helper is downloaded over https, checked, put in place and run; the message names the extension folder', async () => {
  const computer = windows({ download: { base64: HELPER } })
  const text = await connectChrome(computer.$, await pin())
  expect(computer.ran).toEqual([
    [CURL, '--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https',
      '--max-filesize', String(MAX_HELPER_BYTES), '--max-time', '120', '--create-dirs', '--output', PART,
      BASE + 'afar-core-x86_64-pc-windows-msvc.exe'],
    REGISTER,
  ])
  expect(computer.files.get(BIN)).toEqual({ base64: HELPER })
  expect(besideFiles(computer.files, BIN)).toEqual([])
  expect(text).toBe([
    "Downloaded Afar's Chrome helper 0.2.0 and checked it against its pinned SHA-256.",
    "Afar's Chrome helper is registered for this user's Chromium browsers.",
    'To add the Afar Browser Link extension to the Chrome profile Claude should use:',
    '1. Open chrome://extensions in that profile.',
    '2. Turn on Developer mode.',
    '3. Choose Load unpacked and pick this folder:',
    '   ' + FOLDER,
    WARNING_NOTE,
  ].join('\n'))
})

test('a download whose SHA-256 differs from the pin is removed and never run', async () => {
  const computer = windows({ download: { base64: OTHER } })
  const text = await connectChrome(computer.$, await pin())
  expect(text).toBe("Afar couldn't download its Chrome helper: the file did not match its pinned SHA-256, so Afar removed it and ran nothing.")
  expect(computer.ran.map(argv => argv[0])).toEqual([CURL])
  expect(besideFiles(computer.files, BIN)).toEqual([])
  expect(computer.files.has(BIN)).toBe(false)
})

test('every failed download leaves no .part behind and says why', async () => {
  const notFound = windows({ download: { base64: HELPER.slice(0, 8), exitCode: 22, stderr: 'curl: (22) The requested URL returned error: 404\nmore' } })
  expect(await connectChrome(notFound.$, await pin()))
    .toBe("Afar couldn't download its Chrome helper: the download failed (curl: (22) The requested URL returned error: 404).")
  const offline = windows()
  expect(await connectChrome(offline.$, await pin())).toContain('Could not resolve host: github.com')
  const huge = windows({ download: { base64: HELPER, size: MAX_HELPER_BYTES + 1 } })
  expect(await connectChrome(huge.$, await pin())).toContain('the file is over 25 MB')
  const empty = windows({ download: { base64: '' } })
  expect(await connectChrome(empty.$, await pin())).toContain('the download came back empty')
  for (const computer of [notFound, offline, huge, empty]) {
    expect(besideFiles(computer.files, BIN)).toEqual([])
    expect(computer.files.has(BIN)).toBe(false)
    expect(computer.ran.some(argv => argv[0] === BIN)).toBe(false)
  }
})

test('only an https address from the pin is fetched, and only a well formed SHA-256 is trusted', async () => {
  const plain = windows({ download: { base64: HELPER } })
  expect(await connectChrome(plain.$, await pin({ baseUrl: 'http://github.com/nk-batman21/afar/releases/download/core-v0.2.0/' })))
    .toContain('not an https URL, so Afar did not fetch it')
  expect(plain.ran).toEqual([])
  const short = windows({ download: { base64: HELPER } })
  expect(await connectChrome(short.$, await pin({ sha256: { 'x86_64-pc-windows-msvc': 'abc123' } }))).toContain('is not a SHA-256')
  expect(short.ran).toEqual([])
})

test('with no pin, or none for this computer, connect keeps the honest message and runs nothing', async () => {
  const computer = windows({ download: { base64: HELPER } })
  expect(await connectChrome(computer.$, { version: '', baseUrl: '', sha256: {} })).toBe(NO_HELPER)
  const linux = windows({ machine: { sysname: 'Linux', machine: 'aarch64' }, download: { base64: HELPER } })
  expect(await connectChrome(linux.$, await pin())).toBe(NO_HELPER)
  expect([...computer.ran, ...linux.ran]).toEqual([])
})

test('an OS or CPU no release is built for is named, and nothing is fetched', async () => {
  const bsd = windows({ machine: { sysname: 'FreeBSD', machine: 'amd64' }, download: { base64: HELPER } })
  expect(await connectChrome(bsd.$, await pin()))
    .toBe('Afar has no Chrome helper built for FreeBSD on amd64. Set AFAR_CORE_BIN to the full path of an afar-core built for it.')
  const x86 = windows({ machine: { sysname: 'Windows_NT', machine: 'i686' }, download: { base64: HELPER } })
  expect(await connectChrome(x86.$, await pin())).toContain('built for Windows_NT on i686')
  expect([...bsd.ran, ...x86.ran]).toEqual([])
  expect([
    coreTarget('Windows_NT', 'x86_64'), coreTarget('Windows_NT', 'arm64'), coreTarget('Darwin', 'x86_64'),
    coreTarget('Darwin', 'arm64'), coreTarget('Linux', 'x86_64'), coreTarget('Linux', 'aarch64'), coreTarget('Linux', 'riscv64'),
  ]).toEqual(['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc', 'x86_64-apple-darwin', 'aarch64-apple-darwin',
    'x86_64-unknown-linux-musl', 'aarch64-unknown-linux-musl', undefined])
})

test('a helper in the data folder that matches the pin runs with nothing downloaded', async () => {
  const computer = windows({ download: { base64: OTHER } })
  computer.files.set(BIN, { base64: HELPER })
  const text = await connectChrome(computer.$, await pin())
  expect(computer.ran).toEqual([REGISTER])
  expect(text).not.toContain('Downloaded')
  expect(text).toContain('   ' + FOLDER)
})

test('a helper that does not match the pin (an older release, a changed file) is downloaded again before anything runs', async () => {
  const older = windows({ download: { base64: HELPER } })
  older.files.set(BIN, { base64: OTHER })
  const text = await connectChrome(older.$, await pin())
  expect(older.ran.map(argv => argv[0])).toEqual([CURL, BIN])
  expect(older.files.get(BIN)).toEqual({ base64: HELPER })
  expect(text).toContain("Downloaded Afar's Chrome helper 0.2.0 and checked it against its pinned SHA-256.")

  // Offline: the unmatched helper stays where it is and is never run.
  const offline = windows()
  offline.files.set(BIN, { base64: OTHER })
  expect(await connectChrome(offline.$, await pin())).toContain('Could not resolve host')
  expect(offline.ran.map(argv => argv[0])).toEqual([CURL])
  expect(offline.files.get(BIN)).toEqual({ base64: OTHER })

  // With no pin to check it against, a file there is not run either.
  const unpinned = windows()
  unpinned.files.set(BIN, { base64: HELPER })
  expect(await connectChrome(unpinned.$, { version: '', baseUrl: '', sha256: {} })).toBe(NO_HELPER)
  expect(unpinned.ran).toEqual([])
})

test('a helper Chrome is running is moved aside for the new download, which then registers under the same path', async () => {
  const running = windows({ download: { base64: HELPER } })
  running.files.set(BIN, { base64: OTHER })
  running.inUse.add(BIN)
  expect(await connectChrome(running.$, await pin())).toContain("Downloaded Afar's Chrome helper 0.2.0")
  expect(running.ran.map(argv => argv[0])).toEqual([CURL, BIN])
  expect(running.files.get(BIN)).toEqual({ base64: HELPER })
  expect(besideFiles(running.files, BIN)).toEqual([expect.stringMatching(asidePattern(BIN))])
})

test('a helper Chrome is still running that cannot even be moved aside is named with what to do', async () => {
  const busy = windows({ download: { base64: HELPER } })
  busy.files.set(BIN, { base64: OTHER })
  ;(busy.$.fs as unknown as { rename: () => Promise<void> }).rename = async () => { throw new Error('EBUSY') }
  expect(await connectChrome(busy.$, await pin())).toBe(`Afar couldn't download its Chrome helper: it could not be moved to ${BIN} ` +
    '(the older helper there may be in use: close Chrome, then try again).')
  expect(busy.ran.map(argv => argv[0])).toEqual([CURL])
  expect(besideFiles(busy.files, BIN)).toEqual([])
})

test('AFAR_CORE_BIN runs once its path and bytes are accepted; a bare name is never run', async () => {
  const own = 'C:\\Tools\\afar-core.exe'
  const named = windows({ env: { AFAR_CORE_BIN: own }, download: { base64: HELPER }, answers: [USE_IT] })
  named.files.set(own, { base64: OTHER })
  await connectChrome(named.$, await pin())
  expect(named.asked).toEqual([{ question: helperQuestion(own), options: ['No', USE_IT] }])
  expect(named.ran).toEqual([[own, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]])
  const bare = windows({ env: { AFAR_CORE_BIN: 'afar-core.exe' }, download: { base64: HELPER } })
  await connectChrome(bare.$, await pin())
  expect(bare.ran.map(argv => argv[0])).toEqual([CURL, BIN])
})

test('connect requires fresh approval for changed bytes and old path-only approvals', async () => {
  const path = 'C:\\Tools\\afar-core.exe'
  for (const previous of [{ path, sha256: await sha256Hex(OTHER) }, { path }]) {
    const computer = windows({ env: { AFAR_CORE_BIN: path }, answers: ['No', USE_IT] })
    computer.files.set(path, { base64: HELPER })
    await computer.$.store.set(ACCEPTED_KEY, previous)
    expect(await connectChrome(computer.$)).toContain('declined')
    expect(computer.ran).toEqual([])
    expect(await connectChrome(computer.$)).toContain('helper is registered')
    expect(await computer.$.store.get(ACCEPTED_KEY)).toEqual({ path, sha256: await sha256Hex(HELPER) })
    expect(await connectChrome(computer.$)).toContain('helper is registered')
    expect(computer.asked).toHaveLength(2)
    expect(computer.ran).toHaveLength(2)
  }
})

test('an unreadable helper or one replaced while the question was open gets no approval', async () => {
  const path = 'C:\\Tools\\afar-core.exe'
  const computer = windows({ env: { AFAR_CORE_BIN: path } })
  computer.files.set(path, { base64: '' })
  expect(await connectChrome(computer.$)).toContain('could not check the SHA-256')
  expect(computer.asked).toEqual([])

  computer.files.set(path, { base64: HELPER })
  Object.assign(computer.$.ui, { ask: async () => {
    computer.files.set(path, { base64: OTHER })
    return USE_IT
  } })
  expect(await connectChrome(computer.$)).toContain('could not confirm the same Chrome helper')
  expect(await computer.$.store.get(ACCEPTED_KEY)).toBeUndefined()
  expect(computer.ran).toEqual([])
})

test('connect asks about a named helper even after a no; a no or a dismissed question runs nothing and says why', async () => {
  const own = 'C:\\Tools\\afar-core.exe'
  const declined = windows({ env: { AFAR_CORE_BIN: own }, answers: ['No', USE_IT] })
  declined.files.set(own, { base64: OTHER })
  const held = `Afar did not run the Chrome helper at ${own}, which AFAR_CORE_BIN names`
  expect(await connectChrome(declined.$)).toBe(`${held}: it was declined on this computer.`)
  expect(declined.ran).toEqual([])
  expect(await declined.$.store.get(DECLINED_KEY)).toEqual({ path: own })
  // Typed again, the person asked for it: the path is asked about again, and a yes runs it.
  expect(await connectChrome(declined.$)).toContain('helper is registered')
  expect(declined.asked).toHaveLength(2)
  expect(await declined.$.store.get(ACCEPTED_KEY)).toEqual({ path: own, sha256: await sha256Hex(OTHER) })

  const dismissed = windows({ env: { AFAR_CORE_BIN: own } })
  dismissed.files.set(own, { base64: OTHER })
  expect(await connectChrome(dismissed.$)).toBe(`${held}: nobody accepted it on this computer.`)
  expect(dismissed.ran).toEqual([])
  // A path with nothing there is never asked about or run.
  const missing = windows({ env: { AFAR_CORE_BIN: own }, answers: [USE_IT] })
  expect(await connectChrome(missing.$)).toBe(`There is no Chrome helper at ${own}, which AFAR_CORE_BIN names, so Afar ran nothing.`)
  expect([missing.asked, missing.ran]).toEqual([[], []])
})

test('the install steps lead with the store once it is listed, and fall back to a development build', () => {
  const store = 'https://chromewebstore.google.com/detail/afar'
  expect(installSteps(FOLDER, store).split('\n').slice(0, 2))
    .toEqual([`Open ${store} in the Chrome profile Claude should use and choose Add to Chrome.`, 'Or load it unpacked in that profile:'])
  expect(installSteps(undefined, store)).toBe([`Open ${store} in the Chrome profile Claude should use and choose Add to Chrome.`, WARNING_NOTE].join('\n'))
  expect(installSteps()).toContain('pick the built extension folder (extension/dist)')
  expect(installSteps().endsWith(WARNING_NOTE)).toBe(true)
})

test('the shipped pin is empty, a test build bundling its helpers, or names its https release with a SHA-256 for every build', () => {
  if (!CORE_RELEASE.version) return expect(CORE_RELEASE).toEqual({ version: '', baseUrl: '', sha256: {} })
  // A test build (scripts/pin-bundle.mjs) downloads nothing: its helpers are in the plugin folder.
  if (!CORE_RELEASE.baseUrl) {
    expect(CORE_RELEASE.version.endsWith('-test')).toBe(true)
    return expect([...Object.values(CORE_RELEASE.sha256), ...Object.values(CORE_RELEASE.netSha256 ?? {})]
      .every(sum => /^[0-9a-f]{64}$/.test(sum))).toBe(true)
  }
  expect(CORE_RELEASE.baseUrl).toBe(`https://github.com/nk-batman21/afar/releases/download/core-v${CORE_RELEASE.version}/`)
  const targets: CoreTarget[] = ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc', 'x86_64-apple-darwin', 'aarch64-apple-darwin',
    'x86_64-unknown-linux-musl', 'aarch64-unknown-linux-musl']
  expect(Object.keys(CORE_RELEASE.sha256).sort()).toEqual([...targets].sort())
  expect(Object.values(CORE_RELEASE.sha256).every(sum => /^[0-9a-f]{64}$/.test(sum))).toBe(true)
})
