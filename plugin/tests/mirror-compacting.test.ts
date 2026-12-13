import type { EngineInterface, On, SessionCompacted, SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { installCompacting, type CompactingMirror } from '../src/mirror/compacting'
import { registry } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import { localStore } from './mirror-store'

type Compact = (event: object, next: () => Promise<object>) => Promise<object>

/** The compaction hook called as the engine calls it, and what it told the mirror, in order. */
function harness(mirror?: CompactingMirror) {
  const told: boolean[] = []
  const own: CompactingMirror = { setCompacting(isCompacting) { told.push(isCompacting) } }
  let hook: unknown
  installCompacting(((_name: string, _matcher: unknown, registered: unknown) => { hook = registered }) as unknown as On,
    () => mirror ?? own)
  const compact: Compact = (event, next) => (hook as (h: object, e: object, n: () => Promise<object>) => Promise<object>)({}, event, next)
  return { compact, told }
}

const ROW: SessionMessage = { role: 'user', text: 'Fix the totals.', toolUses: [] }
const COMPACTED: SessionCompacted = { messages: [{ role: 'user', text: 'Summary: the totals are fixed.', toolUses: [] }],
  tokensBefore: 180_000, tokensAfter: 9_000 }

test('the main conversation reads compacting while the compaction runs, and its result passes through untouched', async () => {
  const { compact, told } = harness()
  const seen: boolean[][] = []
  const result = await compact({ trigger: 'auto', messages: [ROW] }, async () => {
    seen.push([...told])
    return COMPACTED
  })
  expect([seen, told, result]).toEqual([[[true]], [true, false], COMPACTED])
  // A skip, as a classic PreCompact hook answers, ends it the same.
  const skipped = await compact({ trigger: 'manual', instructions: 'keep the plan', messages: [ROW] }, async () => ({ skip: 'blocked' }))
  expect([told, skipped]).toEqual([[true, false, true, false], { skip: 'blocked' }])
})

test('a subagent\'s own compaction shows nothing on the session', async () => {
  const { compact, told } = harness()
  const result = await compact({ trigger: 'auto', agentId: 'a1', messages: [ROW] }, async () => COMPACTED)
  expect([told, result]).toEqual([[], COMPACTED])
})

test('a compaction that fails stops reading compacting, and the engine still gets its error', async () => {
  const { compact, told } = harness()
  let error: unknown
  await compact({ trigger: 'manual', messages: [ROW] }, async () => { throw new Error('prompt too long') }).catch(e => { error = e })
  expect([told, (error as Error).message]).toEqual([[true, false], 'prompt too long'])
})

// Its first call loads the whole mod, which takes seconds on a busy machine.
test('the engine runs a compaction through the hook and its result back untouched, a precompute past it', { timeoutMs: 20_000 }, async ($, on) => {
  const told: boolean[] = []
  const seen: { trigger: string; told: boolean[] }[] = []
  installCompacting(on, () => ({ setCompacting(isCompacting) { told.push(isCompacting) } }))
  // Beneath every hook, the engine's own compaction, which the kit does not run.
  on('session.compact', async (_$, e) => {
    seen.push({ trigger: e.trigger, told: [...told] })
    return COMPACTED
  })
  // Afar's own hook runs above, with no mirror in a test: it passes each through as well.
  expect(await $.session.compact({ trigger: 'auto', messages: [ROW] })).toEqual(COMPACTED)
  expect(await $.session.compact({ trigger: 'precompute', messages: [ROW] })).toEqual(COMPACTED)
  expect(await $.session.compact({ trigger: 'auto', agentId: 'a1', messages: [ROW] })).toEqual(COMPACTED)
  expect([seen, told]).toEqual([[{ trigger: 'auto', told: [true] }, { trigger: 'precompute', told: [true, false] },
    { trigger: 'auto', told: [true, false] }], [true, false]])
})

test('the session\'s summary says compacting while it runs, and no longer once it is over', async () => {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const mirror = mirrorSession(host, identity, 'https://compacting.example', { sessionId: 's', title: 'Totals', status: 'idle' })
  const book = registry(host)
  const row = async () => {
    for (let i = 0; i < 500; i++) await Promise.resolve()
    const { status, compacting } = (await book.read())[0]!.summary
    return { status, compacting }
  }
  const { compact } = harness(mirror)
  let during: object | undefined
  await compact({ trigger: 'manual', messages: [ROW] }, async () => {
    during = await row()
    return COMPACTED
  })
  expect([during, await row()]).toEqual([{ status: 'idle', compacting: true }, { status: 'idle', compacting: undefined }])
  // Saying it again changes nothing, and a mirror that ended says nothing more.
  mirror.setCompacting(false)
  expect(await row()).toEqual({ status: 'idle', compacting: undefined })
  await mirror.close()
  mirror.setCompacting(true)
  expect((await book.read()).length).toBe(0)
})
