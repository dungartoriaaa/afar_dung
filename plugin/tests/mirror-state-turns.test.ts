import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { registry } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import { localStore } from './mirror-store'

function session(initial: { activeAt?: number; status?: string } = {}) {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const mirror = mirrorSession(host, identity, 'https://turns.example', { sessionId: 's', title: 'Agents', status: initial.status ?? 'idle',
    ...(initial.activeAt !== undefined && { activeAt: initial.activeAt }) })
  const book = registry(host)
  const row = async () => {
    for (let i = 0; i < 500; i++) await Promise.resolve()
    const member = (await book.read())[0]!
    return { status: member.summary.status, isTurn: member.isTurn, activeAt: member.summary.activeAt }
  }
  return { mirror, row }
}

test('a turn over reads idle while its background agents work, whatever the engine says of them, and working again at the next turn', async () => {
  const { mirror, row } = session()
  mirror.setTurn('t1', 'computer')
  mirror.setStatus('working')
  expect(await row()).toMatchObject({ status: 'working', isTurn: true })
  mirror.setAgents(1)
  mirror.setTurn(undefined)
  mirror.setStatus('idle')
  // 2.1.335 says busy while a background agent runs.
  mirror.setStatus('working')
  expect(await row()).toMatchObject({ status: 'idle', isTurn: false })
  mirror.setTurn('t2', 'phone')
  mirror.setStatus('working')
  expect(await row()).toMatchObject({ status: 'working', isTurn: true })
  // With no agent left, busy before a turn's start still reads working, as a turn on its way.
  mirror.setTurn(undefined)
  mirror.setStatus('idle')
  mirror.setAgents(0)
  mirror.setStatus('working')
  expect(await row()).toMatchObject({ status: 'working', isTurn: false })
})

test('a session\'s time is its turn\'s start and end, sent with the end even when the engine said idle first', async () => {
  const { mirror, row } = session({ activeAt: 1000 })
  mirror.title('Renamed')
  mirror.chrome({ profile: 'Work', isConnected: true })
  // A summary sent for anything but a turn keeps the time the transcript gave.
  expect(await row()).toMatchObject({ activeAt: 1000 })
  const before = Date.now()
  mirror.setTurn('t1', 'computer')
  mirror.setStatus('working')
  const started = (await row()).activeAt!
  expect(started >= before).toBe(true)
  // 2.1.335's idle can come before turn.complete: the end's time still goes out.
  mirror.setStatus('idle')
  while (Date.now() <= started) { /* The end comes a millisecond later at least. */ }
  mirror.setTurn(undefined)
  mirror.setStatus('idle')
  const ended = await row()
  expect([ended.status, ended.activeAt! > started]).toEqual(['idle', true])
})
