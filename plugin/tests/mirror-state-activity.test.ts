import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { lastActivity, transcriptActivity } from '../src/mirror/activity'
import { registry } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import { localStore } from './mirror-store'

const at = (iso: string) => Date.parse(iso)
const line = (row: object) => JSON.stringify(row)
/** A conversation that ended at 10:55, then rows Claude Code wrote when Claude Desktop restarted it at 16:01. */
const TRANSCRIPT = [
  line({ type: 'user', timestamp: '2026-12-09T10:50:00.000Z', message: { role: 'user', content: 'fix the totals' } }),
  line({ type: 'assistant', timestamp: '2026-12-09T10:55:04.295Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Fixed.' }] } }),
  line({ type: 'system', subtype: 'stop_hook_summary', timestamp: '2026-12-09T10:55:05.000Z' }),
  line({ type: 'last-prompt', lastPrompt: 'fix the totals' }),
  line({ type: 'user', isMeta: true, timestamp: '2026-12-09T16:01:00.000Z', message: { role: 'user', content: 'caveat' } }),
  line({ type: 'user', isSidechain: true, timestamp: '2026-12-09T16:01:01.000Z', message: { role: 'user', content: 'agent' } }),
  line({ type: 'custom-title', customTitle: 'Totals' }),
  line({ type: 'cost-state', timestamp: '2026-12-09T16:01:06.127Z' }),
  '',
].join('\n')

test('a transcript\'s time is its newest prompt or answer, never the rows a restart writes', () => {
  expect(lastActivity(TRANSCRIPT)).toBe(at('2026-12-09T10:55:04.295Z'))
  // Read from a range's middle, the cut first line is skipped.
  expect(lastActivity('ser","timestamp":"2026-12-09T09:00:00.000Z"}\n' + TRANSCRIPT.slice(TRANSCRIPT.indexOf('\n') + 1)))
    .toBe(at('2026-12-09T10:55:04.295Z'))
  expect([lastActivity(''), lastActivity(line({ type: 'last-prompt' })), lastActivity(line({ type: 'user', timestamp: 'soon' }))])
    .toEqual([undefined, undefined, undefined])
})

test('a session restarted with no new rows keeps its old time on the phones, its row written later all the same', async () => {
  const reads: { offset: number; length: number }[] = []
  const host = {
    store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) },
    session: { info: async () => ({ transcriptPath: '/claude/projects/shop/s.jsonl' }) },
    fs: {
      stat: async () => ({ kind: 'file', size: TRANSCRIPT.length, mtimeMs: at('2026-12-09T16:01:06.127Z') }),
      read: async (_path: string, range: { offset: number; length: number }) => {
        reads.push(range)
        return TRANSCRIPT.slice(range.offset, range.offset + range.length)
      },
    },
  } as unknown as EngineInterface
  const activeAt = await transcriptActivity(host, 's', '/home/me/shop')
  expect([activeAt, reads]).toEqual([at('2026-12-09T10:55:04.295Z'), [{ offset: 0, length: TRANSCRIPT.length }]])
  const identity = { devices: async () => [] } as unknown as Identity
  const mirror = mirrorSession(host, identity, 'https://restart.example', { sessionId: 's', title: 'Totals', status: 'idle', activeAt: activeAt! })
  await mirror.start()
  const [member] = await registry(host).read()
  expect([member!.summary.activeAt, member!.seen > activeAt!]).toEqual([activeAt, true])
  await mirror.close()
})

test('a session with no transcript on this computer has no time of its own', async () => {
  const host = { session: { info: async () => ({ transcriptPath: '' }) } } as unknown as EngineInterface
  expect(await transcriptActivity(host, 's', '/home/me/shop')).toBe(undefined)
})

// Last in this file: the engine's version is read once per process.
test('an older Claude Code finds the transcript where it keeps it and reads it whole', async () => {
  const file = '/home/me/.claude/projects/-home-me-shop/s.jsonl'
  const env: Record<string, string> = { HOME: '/home/me', TMPDIR: '/tmp' }
  const host = {
    session: { version: async () => ({ version: '2.1.287' }) },
    env: { get: async (name: string) => env[name] ?? '' },
    fs: {
      stat: async (path: string) => { if (path !== file) throw new Error('missing'); return { kind: 'file', size: TRANSCRIPT.length } },
      read: async (path: string, range?: object) => { if (path !== file || range) throw new Error('unexpected'); return TRANSCRIPT },
    },
  } as unknown as EngineInterface
  expect(await transcriptActivity(host, 's', '/home/me/shop')).toBe(at('2026-12-09T10:55:04.295Z'))
})
