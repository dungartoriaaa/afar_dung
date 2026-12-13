// Every question and approval the computer shows reaches the phones, and an
// answer on either side closes it on both (run by decisions-e2e.mjs). The
// mod's real approvals (mirror/approvals.ts), permission path and transport
// (mirror/transport.ts), a real relay on 127.0.0.1 (afar-core relay serve),
// and phone WebSockets that open and seal envelopes with their pair keys.
// Fake engine: fake-engine.ts. Kinds: Claude Code's own permission prompt
// (main loop, foreground agent), a background agent's call answered in the
// band above the prompt, AskUserQuestion, plan approval, the mod's own
// question; and a phone paired after a question appeared.
import { createIdentity } from '../src/identity/index'
import { agentSpawned } from '../src/mirror/agents'
import { approvals, permissionDialog } from '../src/mirror/approvals'
import { createTransport } from '../src/mirror/transport'
import { answerInBand, bandRequests } from '../src/ui/band'
import { open, seal, type Message } from '../src/vendor/deps.js'
import { fakeEngine, makeRoom, pairPhone, sleep, startRelay } from './fake-engine'

const [helperBin] = process.argv.slice(2)
if (!helperBin) throw new Error('usage: node scripts/decisions-e2e.mjs <absolute path to afar-core>')

const { child: relayChild, data, local } = await startRelay(helperBin)
const base = local
const { $ } = fakeEngine({ local })
/** What Claude Code says it waits on: its own permission prompt, or nothing of its own. */
let waitingFor: string | undefined
$.session.info = async () => ({ state: waitingFor ? { status: 'waiting', waitingFor } : { status: 'busy' } })
$.ui.invalidate = () => {}
$.ui.log = () => {}
$.session.append = async () => ({})
const identity = createIdentity($)
const computerRoom = await makeRoom($, local, data, base)
const room = computerRoom.room

type Paired = Awaited<ReturnType<typeof pairPhone>>
/** One phone's socket: the cards it holds, and when each closed. */
function phone(p: Paired) {
  const cards = new Map<string, Message & { type: 'decision.request' }>()
  const closed = new Map<string, number>()
  let seq = Math.floor(Date.now() / 60_000) * 2 ** 20
  const ws = new WebSocket(`${local.replace('http', 'ws')}/v1/rooms/${room}/ws`)
  const ready = new Promise<void>(resolve => {
    ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', id: p.deviceId, token: p.token, after: 0 }))
    ws.onmessage = async event => {
      const frame = JSON.parse(String(event.data))
      if (frame.t === 'ready') return resolve()
      if (!frame.envelope) return
      ws.send(JSON.stringify({ t: 'ack', rseq: frame.rseq }))
      const m = await open({ key: p.key, envelope: frame.envelope, expectedFrom: 'computer', self: p.deviceId }) as Message
      if (m.type === 'decision.request') cards.set(m.decisionId, m)
      if (m.type === 'decision.resolved') { cards.delete(m.decisionId); closed.set(m.decisionId, performance.now()) }
    }
  })
  async function answer(m: Omit<Extract<Message, { type: 'decision.answer' }>, 'v' | 'type'>) {
    const payload = { v: 1, type: 'decision.answer', ...m }
    ws.send(JSON.stringify(await seal({ key: p.key, room, from: p.deviceId, to: 'computer', seq: ++seq, payload })))
  }
  return { p, ws, ready, cards, closed, answer }
}

const first = phone(await pairPhone(identity, local, base, computerRoom, 'first'))
await first.ready

// The session's side: its transport takes the phones' answers, as mirror/session.ts's tick does.
const transport = createTransport($, identity, base)
const decisions = approvals('s', { changed() {}, readAnswers: async () => {} })
const ticker = setInterval(() => {
  void transport.poll('s', 1000, async (deviceId: string, m: Message) => {
    if (m.type === 'decision.answer') decisions.answer(m, deviceId)
  }).catch(() => {})
}, 250)
const dialog = () => permissionDialog($, base, transport.keys, identity, { remainingMs: Number.MAX_SAFE_INTEGER })
const event = (tool: string, input: unknown, agentId?: string) => ({ hook_event_name: 'PermissionRequest' as const, session_id: 's',
  transcript_path: '', cwd: '/project', tool_name: tool, tool_input: input, ...(agentId && { agent_id: agentId }) })

async function until(check: () => boolean, ms = 10_000) {
  for (const end = performance.now() + ms; performance.now() < end; await sleep(20)) if (check()) return true
  return false
}
const results: Record<string, unknown> = {}
const card = (on: ReturnType<typeof phone>) => [...on.cards.values()].at(-1)

// 1. Claude Code's own prompt (main loop), answered on the computer: the phone's card closes within a second.
{
  waitingFor = 'permission prompt'
  const hook = new AbortController()
  const decided = decisions.request(dialog(), event('Bash', { command: 'npm test' }), hook.signal)
  const shown = await until(() => !!card(first))
  const id = card(first)?.decisionId ?? ''
  const at = performance.now()
  hook.abort()
  await decided
  await until(() => first.closed.has(id))
  results.native = { shown, closedMs: Math.round((first.closed.get(id) ?? NaN) - at), band: bandRequests().length }
}

// 2. A background agent's call: the band above the prompt, answered on the phone; the band goes.
{
  waitingFor = undefined
  agentSpawned('s', { agentId: 'bg', stepId: 't1', rowId: 't1', description: 'Audit', prompt: 'look', isBackground: true,
    startedAt: Date.now() })
  const decided = decisions.request(dialog(), event('Bash', { command: 'git push' }, 'bg'), new AbortController().signal)
  const shown = await until(() => !!card(first) && bandRequests().length === 1)
  const id = card(first)?.decisionId ?? ''
  await first.answer({ sessionId: 's', decisionId: id, choiceIds: ['once'] })
  results.backgroundPhone = { shown, decision: await decided, band: bandRequests().length, closed: await until(() => first.closed.has(id)) }
}

// 3. The same, answered in the band: the phone's card closes within a second.
{
  const decided = decisions.request(dialog(), event('Bash', { command: 'rm -r build' }, 'bg'), new AbortController().signal)
  await until(() => !!card(first) && bandRequests().length === 1)
  const id = card(first)?.decisionId ?? ''
  const at = performance.now()
  answerInBand(bandRequests()[0]!.id, 'No')
  const decision = await decided
  await until(() => first.closed.has(id))
  results.backgroundComputer = { decision, closedMs: Math.round((first.closed.get(id) ?? NaN) - at) }
}

// 4. AskUserQuestion and 5. plan approval, in Claude Code's own dialog, answered on the phone.
{
  waitingFor = 'permission prompt'
  const question = { questions: [{ question: 'Which file?', header: 'File', multiSelect: false,
    options: [{ label: 'notes.md', description: '' }, { label: 'todo.md', description: '' }] }] }
  const asked = decisions.request(dialog(), event('AskUserQuestion', question), new AbortController().signal)
  await until(() => card(first)?.kind === 'question')
  const id = card(first)!.decisionId
  await first.answer({ sessionId: 's', decisionId: id, choiceIds: ['answer'], answers: [{ labels: ['todo.md'] }] })
  results.question = { decision: await asked, closed: await until(() => first.closed.has(id)), band: bandRequests().length }
  const plan = decisions.request(dialog(), event('ExitPlanMode', { plan: 'Fix the total.' }), new AbortController().signal)
  await until(() => card(first)?.kind === 'plan')
  const planId = card(first)!.decisionId
  await first.answer({ sessionId: 's', decisionId: planId, choiceIds: ['once'] })
  results.plan = { decision: await plan, closed: await until(() => first.closed.has(planId)) }
}

// 6. The mod's own question, and 7. a phone paired after it appeared, which gets the card when it opens the thread.
{
  let dismiss!: () => void
  const onComputer = new Promise<void>(resolve => { dismiss = resolve })
  const asked = decisions.question(dialog(), { question: 'Keep the shared relay?', header: 'Relay', multiSelect: false,
    options: [{ label: 'Yes' }, { label: 'No' }] }, onComputer, new AbortController().signal, 'answer')
  await until(() => !!card(first))
  const id = card(first)!.decisionId
  const late = phone(await pairPhone(identity, local, base, computerRoom, 'late'))
  await late.ready
  decisions.offerOpen('late')
  const lateShown = await until(() => late.cards.has(id))
  await late.answer({ sessionId: 's', decisionId: id, choiceIds: ['answer'], answers: [{ labels: ['No'] }] })
  results.own = { decision: await asked, lateShown,
    closedOnBoth: await until(() => first.closed.has(id) && late.closed.has(id)) }
  dismiss()
  late.ws.close()
}

console.log(JSON.stringify(results))
const ok = (results.native as { shown: boolean; closedMs: number; band: number }).shown &&
  (results.native as { closedMs: number }).closedMs < 1000 && (results.native as { band: number }).band === 0 &&
  JSON.stringify((results.backgroundPhone as { decision: unknown }).decision) === '{"behavior":"allow"}' &&
  (results.backgroundPhone as { band: number }).band === 0 &&
  JSON.stringify((results.backgroundComputer as { decision: unknown }).decision) === '{"behavior":"deny"}' &&
  (results.backgroundComputer as { closedMs: number }).closedMs < 1000 &&
  (results.question as { closed: boolean }).closed && (results.plan as { closed: boolean }).closed &&
  (results.own as { lateShown: boolean; closedOnBoth: boolean }).lateShown && (results.own as { closedOnBoth: boolean }).closedOnBoth
clearInterval(ticker)
decisions.close()
await transport.close()
first.ws.close()
relayChild.kill()
process.exit(ok ? 0 : 1)
