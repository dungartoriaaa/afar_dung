import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { fetchCompat } from '../src/compat/http'

// Bytes posted before 2.1.335 go through curl, named by its full path: Windows'
// own, else /usr/bin/curl when it is there, so no curl in the session's folder
// (or found through a relative PATH entry) ever runs. In a file of its own:
// the engine's version is read once per process.

function computer(env: Record<string, string>, hasUsrBinCurl: boolean) {
  const ran: string[][] = []
  const $ = {
    session: { version: async () => ({ version: '2.1.300' }) },
    env: { get: async (name: string) => env[name] },
    fs: {
      write: async () => {},
      exists: async (path: string) => hasUsrBinCurl && path === '/usr/bin/curl',
    },
    process: {
      run: async (argv: string[]) => {
        ran.push(argv)
        return { exitCode: 0, stdout: /curl(\.exe)?$/.test(argv[0]!) ? 'HTTP/1.1 201 Created\r\n\r\n\n201' : '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
  return { $, ran, curl: () => ran.find(argv => /curl(\.exe)?$/.test(argv[0]!))![0] }
}

test('an encrypted push before 2.1.335 runs curl by its full path on Windows, macOS and Linux', async () => {
  const post = { method: 'POST', headers: { ttl: '60' }, body: { base64: 'AAEC' } }
  const windows = computer({ TEMP: 'C:\\Users\\someone\\AppData\\Local\\Temp', SystemRoot: 'C:\\Windows' }, false)
  expect((await fetchCompat(windows.$, 'https://push.example/1', post)).status).toBe(201)
  expect(windows.curl()).toBe('C:\\Windows\\System32\\curl.exe')

  const mac = computer({ TMPDIR: '/var/folders/x' }, true)
  expect((await fetchCompat(mac.$, 'https://push.example/1', post)).status).toBe(201)
  expect(mac.curl()).toBe('/usr/bin/curl')

  // A Linux with no /usr/bin/curl falls back to the one on PATH.
  const other = computer({ TMPDIR: '/tmp' }, false)
  await fetchCompat(other.$, 'https://push.example/1', post)
  expect(other.curl()).toBe('curl')
})
