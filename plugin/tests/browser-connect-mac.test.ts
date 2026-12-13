import { expect, test } from 'claude-code/testing'
import { connectChrome } from '../src/browser/commands'
import { DEV_EXTENSION_ID } from '../src/browser/extension'
import { fakeComputer, partPattern, sha256Hex } from './browser-fakes'

// /afar chrome connect on 2.1.328, the first build that downloads the helper:
// it has no `$.fs.rename` or `$.fs.remove`, so the OS's own tools move and
// remove files. In a file of its own: the engine's version is read once per process.

const HELPER = btoa('a pretend Mach-O helper')
const BASE = 'https://github.com/nk-batman21/afar/releases/download/core-v0.2.0/'
const DATA = '/Users/someone/.claude/plugins/data/afar'
const BIN = DATA + '/bin/afar-core'

test('on a Mac the checked file is made executable before it takes its name, with no .exe, and a helper without the extension says so', async () => {
  const mac = fakeComputer({
    version: '2.1.328', machine: { sysname: 'Darwin', machine: 'arm64' }, data: DATA, env: { TEMP: '', TMPDIR: '/var/folders/x' },
    download: { base64: HELPER }, helperSummary: '{"action":"register","extension":{"bundled":false}}',
  })
  // curl by its full path where macOS keeps it, never one found through PATH.
  mac.files.set('/usr/bin/curl', '')
  const pin = { version: '0.2.0', baseUrl: BASE, sha256: { 'aarch64-apple-darwin': await sha256Hex(HELPER) } }
  const text = await connectChrome(mac.$, pin)
  const commands = mac.ran.map(argv => argv[0] === '/usr/bin/curl' ? '/usr/bin/curl ' + argv.at(-1) : argv.join(' '))
  const part = mac.ran[0]!.at(-2)!
  expect(part).toMatch(partPattern(BIN))
  expect(commands).toEqual([
    '/usr/bin/curl ' + BASE + 'afar-core-aarch64-apple-darwin',
    `chmod 755 ${part}`,
    `mv -f ${part} ${BIN}`,
    `rm -f ${part}`,
    `${BIN} register-native-host --extension-id ${DEV_EXTENSION_ID}`,
  ])
  expect(mac.files.get(BIN)).toEqual({ base64: HELPER })
  expect(text).toContain("Downloaded Afar's Chrome helper 0.2.0")
  expect(text).toContain('This helper has no extension bundled.')
})
