// Cases real transcripts rarely hold, in neutral placeholder text: the computer
// and a phone sending within the same second, and a lost batch of live rows
// that the phone finds by revision and reads again, ending identical.
import type { Message } from '../../src/vendor/deps.js'
import { phoneFor, phoneItems } from './phone'
import { mirrorFor, settle } from './replay'

const S = 'scenario'
const $ = { fs: { write: async () => {} }, ui: { log() {}, status() {} }, store: { get: async () => undefined, set: async () => {} } }
const ok = async (e: object) => ({ ...e })

/** The phone's thread as text, to compare two threads whole. */
const digest = (rows: ReturnType<typeof phoneItems>) => rows.map(item => item.cat + ':' + item.key).join('\n')

/** A computer prompt and a phone prompt in the same second: the phone shows them in the order the computer ran them, once each. */
export async function sameSecond(): Promise<{ order: string[]; isSame: boolean }> {
  const phone = phoneFor(S, 0)
  const mirror = mirrorFor(S, 0, ({ message, at }) => phone.apply(message, at), 50)
  const hook = mirror.hook
  // The phone shows its own prompt at once; the computer's typed one runs first.
  phone.state.addOwnPrompt(S, 'p1', 'Phone words')
  await hook('prompt.submit')($, { origin: { kind: 'composer' }, text: 'Computer words' }, ok)
  await hook('turn.start')($, { turnId: 't1', text: 'Computer words' }, ok)
  await hook('prompt.submit')($, { origin: { kind: 'plugin', name: 'afar' }, text: 'Phone words' }, ok)
  await hook('turn.complete')($, { turnId: 't1', reason: 'answer', answer: '', durationMs: 1 }, ok)
  await hook('turn.start')($, { turnId: 't2', text: 'Phone words' }, ok)
  await hook('turn.complete')($, { turnId: 't2', reason: 'answer', answer: '', durationMs: 1 }, ok)
  await mirror.clock.advance(1000)
  const order = phone.rows().filter(r => r.kind === 'user').map(r => (r as { text: string }).text)
  return { order, isSame: order.join('|') === 'Computer words|Phone words' }
}

/** Rows lost on the way: the phone sees the revision skip, asks again, and ends identical to the computer's page. */
export async function lostBatch(): Promise<{ isStale: boolean; isSame: boolean; phoneRev?: number; computerRev: number }> {
  const phone = phoneFor(S, 0)
  let isStale = false
  phone.state.onStale = () => { isStale = true }
  let drop = false
  const sent: Message[] = []
  const mirror = mirrorFor(S, 0, ({ message, at }) => { sent.push(message); if (!drop) phone.apply(message, at) }, 50)
  const step = (id: string, status: string) => ({ v: 1, type: 'step.update', sessionId: S, stepId: id, status, text: 'Ran a check' } as Message)
  const link = mirror.writer.link
  link.now({ v: 1, type: 'turn.start', sessionId: S, turnId: 't1', text: 'Check it', from: 'computer' } as Message)
  link.now(step('s1', 'running'))
  await mirror.clock.advance(10)
  drop = true
  link.now(step('s1', 'done'))
  link.now(step('s2', 'running'))
  await mirror.clock.advance(20)
  drop = false
  link.now(step('s2', 'done'))
  await mirror.clock.advance(30)
  await settle()
  // The page the computer answers with: every row it sent, read again (as from its transcript), and its revision.
  const computer = phoneFor(S, 0)
  for (const message of sent) computer.apply(message, 0)
  const rev = mirror.writer.rev()
  phone.apply({ v: 1, type: 'history.start', sessionId: S, rev } as Message, 40)
  for (const row of [...new Map(sent.map(m => [(m as { stepId?: string; turnId?: string }).stepId ?? (m as { turnId?: string }).turnId, m])).values()]) phone.apply(row, 40)
  phone.apply({ v: 1, type: 'session.update', session: { sessionId: S, title: 'replay', status: 'idle', rev } } as Message, 40)
  return { isStale, isSame: digest(phoneItems(phone.rows())) === digest(phoneItems(computer.rows())), phoneRev: phone.state.revision(S), computerRev: rev }
}

/**
 * The delay the writer adds, from the engine event to the phone applying it, on
 * the transcript-time clock (no network): a reply streaming a token every 20 ms,
 * a step opening and finishing, a prompt typed at the computer and a stop's
 * Interrupted line, at the writer's pace `paceMs`.
 */
export async function writerDelays(paceMs: number) {
  const phone = phoneFor(S, 0)
  const seen = new Map<string, number>()
  const mirror = mirrorFor(S, 0, ({ message, at }) => {
    phone.apply(message, at)
    const m = message as { type: string; stepId?: string; status?: string; turnId?: string; rowId?: string }
    const key = m.type === 'turn.delta' ? 'text' : m.type === 'step.update' ? 'step:' + m.status : m.type
    if (!seen.has(key)) seen.set(key, at)
  }, paceMs)
  const { hook, clock } = mirror
  const at: Record<string, number> = {}
  at['turn.start'] = clock.now()
  await hook('prompt.submit')($, { origin: { kind: 'composer' }, text: 'Go' }, ok)
  await hook('turn.start')($, { turnId: 't1', text: 'Go' }, ok)
  const textDelays: number[] = []
  let received = 0
  const result = { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null }
  async function* source() {
    for (let i = 0; i < 100; i++) {
      await clock.advance(clock.now() + 20)
      yield { kind: 'text', index: 0, text: 'x' }
    }
    yield { kind: 'tool', index: 1, id: 'c1', name: 'Bash' }
    return result
  }
  // Each token's delay: when the phone's text first holds it.
  const start = clock.now()
  const watch = setInterval(() => {}, 1000)
  const stream = hook('turn.step')($, { turnId: 't1', index: 0, model: 'm', messageCount: 1 }, () => Object.assign(source(), { result: Promise.resolve(result) }))
  for (let entry = await stream.next(); !entry.done; entry = await stream.next()) {
    const text = (phone.rows().find(r => r.kind === 'claude') as { markdown?: string } | undefined)?.markdown ?? ''
    while (received < text.length) { textDelays.push(clock.now() - (start + 20 * (received + 1))); received++ }
  }
  clearInterval(watch)
  at['step:running'] = clock.now()
  let finish!: (v: unknown) => void
  const call = hook('tool.call')($, { tool_use_id: 'c1', tool: 'Bash', command: 'true' }, () => new Promise(r => { finish = r }))
  await clock.advance(clock.now() + 5)
  at['step:done'] = clock.now()
  finish({ result: {} })
  await call
  at['turn.note'] = clock.now()
  await hook('turn.complete')($, { turnId: 't1', reason: 'aborted', answer: '', durationMs: 1 }, ok)
  await clock.advance(clock.now() + 2000)
  const sorted = textDelays.sort((a, b) => a - b)
  return {
    paceMs,
    textMs: { p50: sorted[Math.floor(sorted.length / 2)] ?? 0, max: sorted.at(-1) ?? 0 },
    promptMs: (seen.get('turn.start') ?? NaN) - at['turn.start']!,
    stepOpenMs: Math.max(0, (seen.get('step:running') ?? NaN) - at['step:running']!),
    stepDoneMs: (seen.get('step:done') ?? NaN) - at['step:done']!,
    interruptMs: (seen.get('turn.note') ?? NaN) - at['turn.note']!,
  }
}
