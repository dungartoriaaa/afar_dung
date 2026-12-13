import type { EngineInterface } from 'claude-code'
import type { Identity } from '../src/contracts/identity'
import { registry } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import type { Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

export function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

export const settle = async () => { for (let i = 0; i < 200; i++) await Promise.resolve() }

type Sent = { type: string; to?: string; answeredBy?: string }

/**
 * A mirrored session and a relay that takes every message: what the phones were
 * sent, the session's row as phones list it, and phones that answer through the
 * mailbox, as the hub hands their answers to the session.
 */
export function mirrored(status = 'working') {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const session = mirrorSession(host, identity, 'https://clear.example', { sessionId: 's', title: 'Browse', status })
  const book = registry(host)
  const sent: Sent[] = []
  /** The requests' decision ids, the newest last. */
  const requests: string[] = []
  /** The requests whole, as a phone draws them. */
  const cards: Extract<Message, { type: 'decision.request' }>[] = []
  const mail: { deviceId: string; message: Message }[] = []
  let bell = deferred()
  let sending: Promise<void> = Promise.resolve()
  const sentOf = (m: Message, to?: string): Sent =>
    ({ type: m.type, ...(to && { to }), ...(m.type === 'decision.resolved' && { answeredBy: m.answeredBy }) })
  const dialog = {
    paired: async () => true,
    phones: async () => ['iphone', 'pixel'],
    async send(m: Message) {
      sent.push(sentOf(m))
      if (m.type === 'decision.request') {
        requests.push(m.decisionId)
        cards.push(m)
      }
      await sending
      return []
    },
    sendTo: async (m: Message, to: string) => { sent.push(sentOf(m, to)); return [] },
    now: Date.now,
    pause: async () => false,
    note: async () => {},
    // Claude Code's own permission prompt is up for a request, as every surface shows one.
    native: async () => true,
    read: async () => undefined,
    reader: { claim: async (_sessionId: string, owner: string) => {
      const next = mail.shift()
      return next && { entry: { owner, deviceId: next.deviceId, pairing: 'pair', until: Date.now() + 60_000, message: next.message },
        trusted: true, ours: true }
    } },
    async wake(cursor: number) {
      await bell.promise
      bell = deferred()
      return cursor
    },
  } as unknown as Parameters<typeof session.question>[0]
  /** The session as each phone's list shows it: its status, and whether the hub keeps the fast pace for a decision. */
  async function row() {
    await settle()
    return (await book.read()).map(member => [member.summary.status, member.decisionPending])
  }
  /** A phone's answer to the newest request as the hub hands it over, read at the decision's next wake. */
  function phoneAnswers(deviceId: string, label: string, choiceId = 'answer', text?: string) {
    const decisionId = requests.at(-1)
    if (!decisionId) throw Error('no request sent')
    mail.push({ deviceId, message: { v: 1, type: 'decision.answer', sessionId: 's', decisionId, choiceIds: [choiceId],
      ...(text && { text }), ...(choiceId === 'answer' && { answers: [{ labels: [label] }] }) } })
    bell.resolve()
  }
  /** Holds every send until the returned call: a relay slow to take the phones' request. */
  function slowRelay() {
    const held = deferred()
    sending = held.promise
    return () => held.resolve()
  }
  return { session, dialog, sent, cards, row, phoneAnswers, slowRelay }
}
