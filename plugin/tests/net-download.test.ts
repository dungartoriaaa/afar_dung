import { expect, test } from 'claude-code/testing'
import type { CorePin } from '../src/browser/core-release'
import { helperBinary, isLocalAbsolute, namedHelper } from '../src/browser/folders'
import { MAX_NET_BYTES, namedNet, NO_NET, netIsAvailable, obtainNet } from '../src/own-relay/net-download'
import { besideFiles, DATA, fakeComputer, partPattern, sha256Hex, type FakeOptions } from './browser-fakes'

// afar-net comes from the same pinned release as afar-core, checked against
// its own SHA-256 before it ever runs, only when the person picks the relay
// with no server; on 2.1.335 (one engine version per file).

const BIN = DATA + '\\bin\\afar-net.exe'
const NODE = btoa('MZ a pretend Tailscale node')
const OTHER = btoa('MZ something else')
const BASE = 'https://github.com/nk-batman21/afar/releases/download/core-v0.2.0/'
const CURL = 'C:\\Windows\\System32\\curl.exe'

async function pin(extra: Partial<CorePin> = {}): Promise<CorePin> {
  return { version: '0.2.0', baseUrl: BASE, sha256: {}, netSha256: { 'x86_64-pc-windows-msvc': await sha256Hex(NODE) }, ...extra }
}

function windows(options: FakeOptions = {}) {
  return fakeComputer({ version: '2.1.335', machine: { sysname: 'Windows_NT', machine: 'x86_64' }, ...options })
}

test('afar-net is fetched over https from the pinned release, checked, and put beside afar-core', async () => {
  const c = windows({ download: { base64: NODE } })
  expect(await obtainNet(c.$, await pin())).toEqual({ binary: BIN, downloaded: '0.2.0' })
  expect(c.ran).toEqual([[CURL, '--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https',
    '--max-filesize', String(MAX_NET_BYTES), '--max-time', '120', '--create-dirs', '--output', expect.stringMatching(partPattern(BIN)),
    BASE + 'afar-net-x86_64-pc-windows-msvc.exe']])
  expect(c.files.get(BIN)).toEqual({ base64: NODE })
  // A copy that still matches the pin is used as it is.
  c.ran.length = 0
  expect(await obtainNet(c.$, await pin())).toEqual({ binary: BIN })
  expect(c.ran).toEqual([])
})

test('a download that does not match its pin is removed and never run', async () => {
  const c = windows({ download: { base64: OTHER } })
  expect(await obtainNet(c.$, await pin())).toEqual({ problem: "Afar couldn't download its built-in Tailscale node: the file did not " +
    'match its pinned SHA-256, so Afar removed it and ran nothing.' })
  expect(c.files.has(BIN)).toBe(false)
  expect(besideFiles(c.files, BIN)).toEqual([])
})

test('with no afar-net in the release, or none for this computer, nothing is fetched and the app is the way', async () => {
  const c = windows({ download: { base64: NODE } })
  expect(await obtainNet(c.$, { version: '', baseUrl: '', sha256: {} })).toEqual({ problem: NO_NET })
  expect(await obtainNet(c.$, await pin({ netSha256: undefined }))).toEqual({ problem: NO_NET })
  expect(await netIsAvailable(c.$, await pin({ netSha256: undefined }))).toBe(false)
  expect(await netIsAvailable(c.$, await pin())).toBe(true)
  const arm = windows({ machine: { sysname: 'Windows_NT', machine: 'arm64' }, download: { base64: NODE } })
  expect(await netIsAvailable(arm.$, await pin())).toBe(false)
  expect(await obtainNet(arm.$, await pin())).toEqual({ problem: NO_NET })
  expect([...c.ran, ...arm.ran]).toEqual([])
})

test('AFAR_NET_BIN by full path is run as it is; a bare name never is', async () => {
  const named = windows({ env: { AFAR_NET_BIN: 'D:\\builds\\afar-net.exe' } })
  expect(await obtainNet(named.$, { version: '', baseUrl: '', sha256: {} })).toEqual({ binary: 'D:\\builds\\afar-net.exe' })
  expect(await netIsAvailable(named.$, { version: '', baseUrl: '', sha256: {} })).toBe(true)
  const bare = windows({ env: { AFAR_NET_BIN: 'afar-net.exe' } })
  expect(await netIsAvailable(bare.$, { version: '', baseUrl: '', sha256: {} })).toBe(false)
})

test('AFAR_NET_BIN and AFAR_CORE_BIN are run only by a full path on this computer, never from a network share', async () => {
  for (const share of ['//host/share/afar-net.exe', String.raw`\\host\share\afar-net.exe`, String.raw`\/host/share/afar-net.exe`]) {
    expect(isLocalAbsolute(share)).toBe(false)
    const c = windows({ env: { AFAR_NET_BIN: share, AFAR_CORE_BIN: share.replace('afar-net', 'afar-core') } })
    expect([await namedNet(c.$), await namedHelper(c.$), await helperBinary(c.$)]).toEqual([undefined, undefined, undefined])
    expect(await obtainNet(c.$, { version: '', baseUrl: '', sha256: {} })).toEqual({ problem: NO_NET })
  }
  for (const local of [String.raw`C:\tools\afar-net.exe`, 'C:/tools/afar-net.exe', '/opt/afar/afar-net']) expect(isLocalAbsolute(local)).toBe(true)
  const named = windows({ env: { AFAR_NET_BIN: String.raw`C:\tools\afar-net.exe` } })
  expect(await obtainNet(named.$, await pin())).toEqual({ binary: String.raw`C:\tools\afar-net.exe` })
})
