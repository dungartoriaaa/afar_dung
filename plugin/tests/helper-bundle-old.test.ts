import { expect, test } from 'claude-code/testing'
import { obtainHelper } from '../src/browser/core-download'
import type { CorePin } from '../src/browser/core-release'
import { asidePattern, besideFiles, DATA, fakeComputer, partPattern, ROOT, sha256Hex } from './browser-fakes'

// The helper a test build of Afar carries in its plugin folder, set up on
// 2.1.328, the first build that knows the computer's OS and CPU: it has no
// `$.fs.copy`, `$.fs.rename` or `$.fs.remove`, so the OS's own tools copy,
// move and remove it. A Mac's `cp -p` keeps the quarantine flag, which is
// lifted from the checked copy alone. In a file of its own: the engine's
// version is read once per process.

const HELPER = btoa('a pretend helper')

async function testPin(): Promise<CorePin> {
  const sha = await sha256Hex(HELPER)
  return { version: '0.1.0-test', baseUrl: '', sha256: { 'aarch64-apple-darwin': sha, 'x86_64-pc-windows-msvc': sha } }
}

test('on a Mac the bundled helper is copied, checked, made executable, freed from quarantine and moved in place', async () => {
  const root = '/Users/someone/.claude/plugins/cache/afar/afar/0.1.0'
  const data = '/Users/someone/.claude/plugins/data/afar'
  const bundle = root + '/bin/afar-core-aarch64-apple-darwin'
  const bin = data + '/bin/afar-core'
  const mac = fakeComputer({ version: '2.1.328', machine: { sysname: 'Darwin', machine: 'arm64' }, data, root,
    env: { TEMP: '', TMPDIR: '/var/folders/x' } })
  mac.files.set(bundle, { base64: HELPER })
  mac.quarantined.add(bundle)
  expect(await obtainHelper(mac.$, await testPin())).toEqual({ binary: bin, fromBundle: '0.1.0-test' })
  // A part of this attempt's own: no other setup's part is removed first.
  const part = mac.ran[0]!.at(-1)!
  expect(part).toMatch(partPattern(bin))
  expect(mac.ran.map(argv => argv[0] === 'sh' ? `sh ${argv.at(-2)} ${argv.at(-1)}` : argv.join(' '))).toEqual([
    `sh ${bundle} ${part}`,
    `chmod 755 ${part}`,
    `/usr/bin/xattr -p com.apple.quarantine ${part}`,
    `/usr/bin/xattr -d com.apple.quarantine ${part}`,
    `mv -f ${part} ${bin}`,
    `rm -f ${part}`,
  ])
  expect(mac.files.get(bin)).toEqual({ base64: HELPER })
  expect(mac.quarantined.has(bin)).toBe(false)
  expect(mac.quarantined.has(bundle)).toBe(true)
})

test('on Windows the bundled helper is copied by PowerShell and moved in place, with nothing downloaded', async () => {
  const bundle = ROOT + '\\bin\\afar-core-x86_64-pc-windows-msvc.exe'
  const bin = DATA + '\\bin\\afar-core.exe'
  const win = fakeComputer({ version: '2.1.328', machine: { sysname: 'Windows_NT', machine: 'AMD64' } })
  win.files.set(bundle, { base64: HELPER })
  expect(await obtainHelper(win.$, await testPin())).toEqual({ binary: bin, fromBundle: '0.1.0-test' })
  expect(win.scripts.map(s => [s.env.AFAR_FROM, s.env.AFAR_TO])).toEqual([[bundle, expect.stringMatching(partPattern(bin))]])
  expect(win.ran.some(argv => /curl/i.test(argv[0]!) || argv[0] === '/usr/bin/xattr')).toBe(false)
  expect(win.files.get(bin)).toEqual({ base64: HELPER })
  expect(besideFiles(win.files, bin)).toEqual([])
})

test('on Windows before 2.1.335 a running helper is moved aside by the OS, and the new one takes its name', async () => {
  const bundle = ROOT + '\\bin\\afar-core-x86_64-pc-windows-msvc.exe'
  const bin = DATA + '\\bin\\afar-core.exe'
  const win = fakeComputer({ version: '2.1.328', machine: { sysname: 'Windows_NT', machine: 'AMD64' } })
  win.files.set(bundle, { base64: HELPER })
  win.files.set(bin, { base64: btoa('an older helper') })
  win.inUse.add(bin)
  expect(await obtainHelper(win.$, await testPin())).toEqual({ binary: bin, fromBundle: '0.1.0-test' })
  expect(win.files.get(bin)).toEqual({ base64: HELPER })
  const moves = win.ran.filter(argv => argv[2] === 'move').map(argv => argv.slice(-2))
  const [aside] = besideFiles(win.files, bin)
  expect(aside).toMatch(asidePattern(bin))
  expect(moves).toEqual([[expect.stringMatching(partPattern(bin)), bin], [bin, aside], [expect.stringMatching(partPattern(bin)), bin]])
  expect(win.inUse.has(aside!)).toBe(true)
})
