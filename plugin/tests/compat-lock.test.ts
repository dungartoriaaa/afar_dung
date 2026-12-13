import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { withLock } from '../src/compat/lock'
import { lockCommands } from './compat-lock'

type Run = (argv: string[]) => { exitCode: number; stdout: string; stderr: string } | undefined

function lockHost(temp: string | undefined, run: Run, fs: object, sleep = async (_ms: number) => {}) {
  return {
    env: { get: async (name: string) => (name === 'TMPDIR' ? temp : undefined) },
    process: { run: async (argv: string[]) => run(argv) ?? { exitCode: 127, stdout: '', stderr: '' } },
    fs,
    clock: { sleep },
  } as unknown as EngineInterface
}

test('on POSIX the locks sit in a folder named for this user and made theirs alone, checked once per process', async () => {
  const lock = lockCommands()
  const ran: string[][] = []
  const $ = lockHost('/tmp', argv => { ran.push(argv); return lock.run(argv) }, lock.fs)
  expect(await withLock($, 'store-1', async () => 'done')).toEqual({ value: 'done' })
  expect(ran[0]).toEqual(['id', '-u'])
  expect(ran[1]!.slice(0, 2)).toEqual(['sh', '-c'])
  expect(ran[1]![2]).toContain('[ -O "$1" ]')
  expect(ran[1]!.at(-1)).toBe('/tmp/afar-locks-1000')
  expect(ran.slice(2)).toEqual([['mkdir', '/tmp/afar-locks-1000/store-1'], ['rmdir', '/tmp/afar-locks-1000/store-1']])

  ran.length = 0
  await withLock($, 'store-2', async () => 'again')
  expect(ran).toEqual([['mkdir', '/tmp/afar-locks-1000/store-2'], ['rmdir', '/tmp/afar-locks-1000/store-2']])
})

test('a lock folder cleared away by a temp cleaner is made private again before the lock is taken', async () => {
  const lock = lockCommands()
  const ran: string[][] = []
  let cleared = true
  const $ = lockHost('/srv/tmp', argv => {
    ran.push(argv)
    if (argv[0] === 'sh') cleared = false
    // Its folder gone, the lock's mkdir fails, though the lock is not there either.
    if (argv[0] === 'mkdir' && cleared) return { exitCode: 1, stdout: '', stderr: 'no such folder' }
    return lock.run(argv)
  }, lock.fs)
  expect(await withLock($, 'store-1', async () => 'done')).toEqual({ value: 'done' })
  cleared = true
  expect(await withLock($, 'store-1', async () => 'again')).toEqual({ value: 'again' })
  expect(ran.filter(argv => argv[0] === 'sh').length).toBe(2)
  expect(ran.filter(argv => argv[0] === 'mkdir').length).toBe(3)
})

test('a folder of that name that is not this user\'s is never used: the work runs unguarded', async () => {
  const lock = lockCommands()
  const ran: string[][] = []
  const $ = lockHost('/var/tmp', argv => {
    ran.push(argv)
    return argv[0] === 'sh' ? { exitCode: 1, stdout: '', stderr: '' } : lock.run(argv)
  }, lock.fs)
  expect(await withLock($, 'store-1', async () => 'done')).toEqual({ value: 'done' })
  expect(ran.some(argv => argv[0] === 'mkdir' || argv[0] === 'rmdir')).toBe(false)
})

test('on Windows the locks stay in the user\'s own TEMP, with nothing to check', async () => {
  const lock = lockCommands()
  const ran: string[][] = []
  const $ = lockHost('C:\\Temp', argv => { ran.push(argv); return lock.run(argv) }, lock.fs)
  await withLock($, 'store-1', async () => 'done')
  const path = 'C:\\Temp\\afar-locks\\store-1'
  // Windows' own cmd.exe by its full path, never one in the session's folder.
  const cmd = 'C:\\Windows\\System32\\cmd.exe'
  expect(ran).toEqual([[cmd, '/c', 'mkdir', path], [cmd, '/c', 'rmdir', path]])
})

test('a stale lock that cannot be removed is waited out to the deadline, with a pause between tries', { timeoutMs: 10_000 }, async () => {
  const counts = { mkdir: 0, rmdir: 0, pauses: 0 }
  const fs = { exists: async () => true, stat: async () => ({ kind: 'dir', size: 0, mtimeMs: 0, isLink: false }) }
  const lock = lockCommands()
  const $ = lockHost('/tmp', argv => {
    if (argv[0] === 'mkdir' || argv[0] === 'rmdir') {
      counts[argv[0]]++
      return { exitCode: 1, stdout: '', stderr: argv[0] === 'mkdir' ? 'exists' : 'not permitted' }
    }
    return lock.run(argv)
  }, fs, async (ms: number) => {
    counts.pauses++
    // Date.now cannot be stubbed in the test runtime, so each pause takes its real time: 5 s in all.
    const until = Date.now() + ms
    while (Date.now() < until) { /* pausing */ }
  })
  expect(await withLock($, 'store-1', async () => 'done')).toBe(undefined)
  // Tried again after each pause until the deadline, never without one.
  expect(counts.mkdir > 1 && counts.mkdir <= 5_000 / 20 + 2).toBe(true)
  expect([counts.rmdir, counts.pauses]).toEqual([counts.mkdir - 1, counts.mkdir - 1])
})
