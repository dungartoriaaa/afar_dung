import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { listProfiles } from '../src/accounts/profiles'
import { accountRoots } from '../src/accounts/roots'
import { bringOver, findConversation } from '../src/accounts/transcripts'
import { copyFile, createNew, removeEmptyFolder, sameFiles } from '../src/compat/files'
import { DEFAULT, fakeComputer, HOME, NOW, PROFILES, transcript } from './accounts-fakes'

// Before 2.1.335 the engine copies and removes nothing itself, and before
// 2.1.328 it reads no ranges: the OS copies, compares and removes.
const VERSION = '2.1.300'
const A = '11111111-1111-4111-8111-111111111111'
const PROJECT = '-home-me-code-shop'

test('before 2.1.335 a conversation is moved by the OS commands, compared byte for byte, with a backup', async () => {
  const pc = fakeComputer({
    version: VERSION, env: { CLAUDE_CONFIG_DIR: PROFILES + '/personal' },
    files: {
      [`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`]: transcript({ type: 'user', cwd: HOME + '/code/shop', message: { content: 'Hi' } }),
      [`${DEFAULT}/projects/${PROJECT}/${A}/tool-results/t1.txt`]: 'output',
    },
  })
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  const roots = (await accountRoots(pc.$))!
  const profiles = await listProfiles(pc.$, roots)
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  const moved = await bringOver(pc.$, roots, found, profiles.find(p => p.isCurrent)!, 'move', NOW)
  expect('outcome' in moved && moved.outcome).toBe('moved')
  expect(pc.text(`${PROFILES}/personal/projects/${PROJECT}/${A}/tool-results/t1.txt`)).toBe('output')
  expect(pc.folders.has(`${DEFAULT}/projects/${PROJECT}/${A}`)).toBe(false)
  // The engine's own copy and remove were never called: this build has neither.
  expect(pc.touched.filter(t => t.op === 'copy' || t.op === 'remove')).toEqual([])
  const commands = pc.runs.map(r => (r[0] === 'sh' ? r[2]!.split(' ')[0] : r[0]))
  expect(commands.filter(c => c === 'mkdir' || c === 'rm' || c === 'rmdir').length).toBeGreaterThan(0)
  // The transcript's name was taken by the shell's noclobber, the path a word of its own: this build has no conditional write.
  expect(pc.runs.filter(r => r[2]?.includes('set -C && : >')).map(r => r[4])).toEqual([`${PROFILES}/personal/projects/${PROJECT}/${A}.jsonl`])
  expect(pc.touched.filter(t => t.op === 'write')).toEqual([])
  // A second run finds the name taken.
  pc.put(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`, 'again')
  expect(await bringOver(pc.$, roots, found, profiles.find(p => p.isCurrent)!, 'copy', NOW)).toEqual({ reason: 'exists' })
})

test('a file too large to read whole on an older build is compared by cmp', async () => {
  const big = 'x'.repeat(4_000_001)
  const pc = fakeComputer({ version: VERSION, files: { [HOME + '/a']: big, [HOME + '/b']: big } })
  expect(await sameFiles(pc.$, HOME + '/a', HOME + '/b')).toBe(true)
  expect(pc.runs.at(-1)!.slice(0, 3)).toEqual(['sh', '-c', 'cmp -s -- "$1" "$2"'])
  pc.put(HOME + '/b', 'y'.repeat(4_000_001))
  expect(await sameFiles(pc.$, HOME + '/a', HOME + '/b')).toBe(false)
  // A different size needs no reading at all.
  pc.put(HOME + '/c', 'short')
  expect(await sameFiles(pc.$, HOME + '/a', HOME + '/c')).toBe(false)
})

test('on Windows the copy, compare and folder removal go through PowerShell and fc with paths as variables or words', async () => {
  const ran: { argv: readonly string[]; env?: Record<string, string> }[] = []
  const $ = {
    session: { version: async () => ({ version: VERSION }) },
    env: { get: async (name: string) => ({ TEMP: 'C:\\Users\\Some One\\AppData\\Local\\Temp', SystemRoot: 'C:\\Windows' } as Record<string, string>)[name] },
    fs: { stat: async () => ({ kind: 'file', size: 5_000_000, mtimeMs: 0, isLink: false }) },
    process: { run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
      ran.push({ argv, ...(init?.env && { env: init.env }) })
      return { exitCode: 0, stdout: '', stderr: '' }
    } },
  } as unknown as EngineInterface
  const from = 'C:\\Users\\Some One\\.claude\\projects\\p\\a.jsonl'
  const to = 'C:\\Users\\Some One\\.claude-profiles\\work\\projects\\p\\a.jsonl'
  expect(await copyFile($, from, to)).toBe(true)
  expect(ran[0]!.argv[0]).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  expect(ran[0]!.env).toEqual({ AFAR_FROM: from, AFAR_TO: to })
  // No path is ever part of the script itself.
  expect(ran[0]!.argv[4]!.includes('Some One')).toBe(false)
  expect(await sameFiles($, from, to)).toBe(true)
  expect(ran[1]!.argv).toEqual(['C:\\Windows\\System32\\fc.exe', '/B', from, to])
  await removeEmptyFolder($, 'C:\\Users\\Some One\\.claude\\projects\\p\\a')
  expect([ran[2]!.argv[4], ran[2]!.env]).toEqual(['[System.IO.Directory]::Delete($env:AFAR_FOLDER)',
    { AFAR_FOLDER: 'C:\\Users\\Some One\\.claude\\projects\\p\\a' }])
  // A new file is made by .NET's CreateNew, which fails when the name is taken.
  expect(await createNew($, to)).toBe(true)
  expect(ran[3]!.env).toEqual({ AFAR_PATH: to })
  expect(ran[3]!.argv[4]).toContain("[System.IO.File]::Open($env:AFAR_PATH, 'CreateNew')")
})
