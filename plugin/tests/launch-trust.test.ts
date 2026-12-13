import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { ClaudeHome } from '../src/launch/projects'
import { recordTrust } from '../src/launch/trust'

// In a file of its own: the engine's version is read once per process.

test('before 2.1.335, which has no rename, the yes is written in place and checked by reading it again', async () => {
  const file = 'C:\\Users\\me\\.claude.json'
  let text = JSON.stringify({ theme: 'dark', projects: {} })
  const writes: string[] = []
  const $ = {
    session: { version: async () => ({ version: '2.1.287' }) },
    fs: {
      read: async (path: string) => {
        if (path !== file) throw Error('ENOENT')
        return text
      },
      write: async (path: string, data: string) => {
        writes.push(path)
        if (path === file) text = data
      },
    },
  } as unknown as EngineInterface
  const where: ClaudeHome = {
    config: 'C:\\Users\\me\\.claude', settingsFile: file, home: 'C:\\Users\\me', temp: 'C:\\Temp', separator: '\\', isWindows: true,
  }
  expect(await recordTrust($, where, 'D:\\Work\\shop')).toBe(true)
  expect(writes).toEqual([file])
  expect(JSON.parse(text)).toEqual({ theme: 'dark', projects: {
    'D:\\Work\\shop': { hasTrustDialogAccepted: true }, 'D:/Work/shop': { hasTrustDialogAccepted: true } } })
})
