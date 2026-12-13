import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { writeFromBase64Files } from '../src/compat/files'

test('before 2.1.335 on Windows, the parts are joined with each "+" a word of its own, so a path with a space stays whole', async () => {
  const ran: string[][] = []
  const temp = 'C:\\Users\\Some One\\AppData\\Local\\Temp'
  const $ = {
    session: { version: async () => ({ version: '2.1.300' }) },
    env: { get: async (name: string) => ({ TEMP: temp, SystemRoot: 'D:\\Windows' } as Record<string, string>)[name] },
    process: { run: async (argv: string[]) => { ran.push(argv); return { exitCode: 0, stdout: '', stderr: '' } } },
  } as unknown as EngineInterface
  const parts = ['a.0', 'a.1', 'a.2'].map(name => `${temp}\\afar-x\\parts\\${name}`)
  const path = `${temp}\\afar-x\\photo.jpg`
  // Windows' own tools by full path from SystemRoot, never a cmd.exe or certutil.exe in the session's folder.
  const cmd = 'D:\\Windows\\System32\\cmd.exe'
  expect(await writeFromBase64Files($, parts, path)).toBe(true)
  expect(ran[0]).toEqual([cmd, '/c', 'copy', '/b', '/y', parts[0], '+', parts[1], '+', parts[2], path + '.b64'])
  expect(ran[1]).toEqual(['D:\\Windows\\System32\\certutil.exe', '-f', '-decode', path + '.b64', path])
  expect(ran[2]).toEqual([cmd, '/c', 'del', '/f', '/q', path + '.b64'])

  // A photo of one part has nothing to join.
  ran.length = 0
  expect(await writeFromBase64Files($, parts.slice(0, 1), path)).toBe(true)
  expect(ran[0]).toEqual([cmd, '/c', 'copy', '/b', '/y', parts[0], path + '.b64'])
})
