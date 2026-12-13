import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { localStore } from './mirror-store'
import { queueShell } from './queue-shell'
import { askAnywhere } from '../src/mirror/asks'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { registry } from '../src/mirror/registry'
import type { Message } from '../src/vendor/deps.js'

async function settle() {
  for (let i = 0; i < 30; i++) await Promise.resolve()
}

/**
 * One session's commands on a host that records what it submitted and how; `turn` is the turn running now.
 * The host names no version, so its features are the newest's (`wait: false` there) and none is kept for later tests.
 */
async function queueHost() {
  const submitted: { text: string; wait?: boolean }[] = []
  const aborted: string[] = []
  let answerAsk: (value: string) => void = () => {}
  const host = {
    store: localStore(),
    prompt: { submit: async ({ text, wait }: { text: string; wait?: boolean }) => {
      submitted.push({ text, ...(wait !== undefined && { wait }) })
      return { text }
    } },
    ui: { ask: () => new Promise<string>(resolve => { answerAsk = resolve }) },
    turn: { abort: async ({ turnId }: { turnId: string }) => { aborted.push(turnId) } },
  } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair', label: 'Phone' }] } as unknown as Identity
  const sent: Message[] = []
  const state = { turn: 'turn-1' as string | undefined }
  await registry(host).write('s', { sessionId: 's', title: '', status: 'working' }, Date.now(), true)
  const commands = sessionCommands(host, identity, 's', {
    summary: () => ({ sessionId: 's', status: 'working', title: '' }), turn: () => state.turn, ended: () => false,
    active() {}, ping() {}, answer() {}, send: message => { sent.push(message) },
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  const send = (promptId: string, text: string, isQueued = true) =>
    commands.receive('phone', { v: 1, type: 'prompt.send', sessionId: 's', promptId, text, ...(isQueued && { isQueued }) }, 'pair')
  const act = (type: 'prompt.now' | 'prompt.cancel', promptId: string) =>
    commands.receive('phone', { v: 1, type, sessionId: 's', promptId }, 'pair')
  const receipts = () => sent.flatMap(m => (m.type === 'prompt.queued' ? [[m.promptId, m.reason ?? 'taken']] : []))
  return { host, commands, submitted, sent, state, send, act, receipts, aborted, answerAsk: (v: string) => answerAsk(v) }
}

test('a message sent while Claude works goes to Claude Code at once for the turn\'s next step, as one typed on the computer does', async () => {
  const q = await queueHost()
  await q.send('a', 'first')
  await q.send('b', 'second')
  await settle()
  // Nothing held for the turn's end: both enter the running turn, in the order sent.
  expect(q.submitted).toEqual([{ text: 'first', wait: false }, { text: 'second', wait: false }])
  expect(q.receipts()).toEqual([['a', 'taken'], ['b', 'taken']])
  q.state.turn = undefined
  q.commands.idle()
  await settle()
  expect(q.submitted.length).toBe(2)
})

test('Send now ends the running turn so the message starts at once; one the engine lets go then goes as a turn of its own', async () => {
  const q = await queueHost()
  // Claude Code has it for the turn's next step: its call resolves only as it enters, or not at all if the turn lets it go.
  const calls: { text: string; wait?: boolean; done: (answer: object) => void }[] = []
  ;(q.host.prompt as { submit: unknown }).submit = ({ text, wait }: { text: string; wait?: boolean }) =>
    new Promise(done => { calls.push({ text, ...(wait !== undefined && { wait }), done }) })
  await q.send('a', 'look at the logs')
  const stopped: string[] = []
  queueShell(q.host, 's', 'turn-1', stopped)
  await settle()
  await q.act('prompt.now', 'a')
  await q.act('prompt.now', 'a')
  await settle()
  expect(q.aborted).toEqual(['turn-1'])
  expect(stopped).toEqual(['stop sleep'])
  // It starts the next turn: taken, and sent once only.
  calls[0]!.done({ text: 'look at the logs' })
  await settle()
  expect(calls.map(c => [c.text, c.wait])).toEqual([['look at the logs', false]])
  expect(q.receipts()).toEqual([['a', 'taken']])
  // One the ended turn let go goes once more, as a turn of its own, never twice more.
  q.state.turn = 'turn-2'
  await q.send('b', 'stop and read this')
  await settle()
  await q.act('prompt.now', 'b')
  await settle()
  expect(q.aborted).toEqual(['turn-1', 'turn-2'])
  calls[1]!.done({ drop: 'turn ended' })
  await settle()
  expect(calls.slice(1).map(c => [c.text, c.wait])).toEqual([['stop and read this', false], ['stop and read this', undefined]])
  calls[2]!.done({ drop: 'refused' })
  await settle()
  expect(calls.length).toBe(3)
  expect(q.sent.flatMap(m => ('promptId' in m && m.promptId === 'b' ? [m.type] : []))).toEqual(['prompt.failed'])
  // A late Send now or Remove for one already gone changes nothing.
  await q.act('prompt.now', 'a')
  await q.act('prompt.cancel', 'a')
  await settle()
  expect(q.aborted.length).toBe(2)
  expect(calls.length).toBe(3)
})

test('a queued message sent once the turn is over goes at once, and a plain send mid-turn enters the turn as before', async () => {
  const q = await queueHost()
  q.state.turn = undefined
  await q.send('a', 'late')
  q.state.turn = 'turn-2'
  await q.send('b', 'typed mid-turn', false)
  await settle()
  expect(q.submitted).toEqual([{ text: 'late', wait: false }, { text: 'typed mid-turn', wait: false }])
})

test('Send now for a prompt entering the previous turn never aborts its successor', async () => {
  const q = await queueHost()
  let release!: (answer: { drop: string }) => void
  const calls: string[] = []
  ;(q.host.prompt as { submit: unknown }).submit = ({ text }: { text: string }) => {
    calls.push(text)
    return calls.length === 1 ? new Promise(resolve => { release = resolve }) : Promise.resolve({ text })
  }
  await q.send('a', 'read this')
  q.state.turn = 'turn-2'
  await q.act('prompt.now', 'a')
  await q.act('prompt.now', 'a')
  expect(q.aborted).toEqual([])
  release({ drop: 'turn ended' })
  await settle()
  expect(calls).toEqual(['read this', 'read this'])
  expect(q.receipts()).toEqual([['a', 'taken']])
})

test('when an interrupted turn drops two prompts, only the one picked for Send now is retried', async () => {
  const q = await queueHost()
  const pending: ((reason: Error) => void)[] = []
  const calls: { text: string; wait?: boolean }[] = []
  ;(q.host.prompt as { submit: unknown }).submit = ({ text, wait }: { text: string; wait?: boolean }) => {
    calls.push({ text, ...(wait !== undefined && { wait }) })
    return wait === false ? new Promise((_resolve, reject) => { pending.push(reject) }) : Promise.resolve({ text })
  }
  await q.send('a', 'first')
  await q.send('b', 'second')
  await q.act('prompt.now', 'b')
  q.state.turn = undefined
  for (const reject of pending) reject(Error('turn ended'))
  await settle()
  expect(q.aborted).toEqual(['turn-1'])
  expect(calls).toEqual([{ text: 'first', wait: false }, { text: 'second', wait: false }, { text: 'second' }])
  expect(q.sent.flatMap(m => m.type === 'prompt.failed' ? [[m.promptId, m.reason]] : [])).toEqual([['a', 'refused']])
  expect(q.receipts()).toEqual([['b', 'taken']])
})

test('a refused abort leaves Send now available while the same turn still holds the prompt', async () => {
  const q = await queueHost()
  let enter!: (answer: { text: string }) => void
  ;(q.host.prompt as { submit: unknown }).submit = () => new Promise(resolve => { enter = resolve })
  const attempts: string[] = []
  ;(q.host.turn as { abort: unknown }).abort = async ({ turnId }: { turnId: string }) => {
    attempts.push(turnId)
    if (attempts.length === 1) throw Error('busy')
  }
  await q.send('a', 'read this')
  await q.act('prompt.now', 'a')
  await q.act('prompt.now', 'a')
  await q.act('prompt.now', 'a')
  expect(attempts).toEqual(['turn-1', 'turn-1'])
  enter({ text: 'read this' })
  await settle()
  expect(q.receipts()).toEqual([['a', 'taken']])
})

test('while one of the mod\'s questions holds the prompt box, a phone message waits visibly and goes when it closes', async () => {
  const q = await queueHost()
  const asked = askAnywhere(q.host, 'Use the quick start?', { options: ['Yes', 'No'], header: 'Relay', phone: 'answer' })
  await settle()
  await q.send('a', 'are you there', false)
  await settle()
  expect(q.submitted).toEqual([])
  expect(q.receipts()).toEqual([['a', 'dialog']])
  q.answerAsk('Yes')
  expect(await asked).toBe('Yes')
  await settle()
  expect(q.submitted).toEqual([{ text: 'are you there', wait: false }])
  expect(q.receipts()).toEqual([['a', 'dialog'], ['a', 'taken']])
})

test('Remove takes back only what the computer still holds, and says which it was, so the phone never shows a removal that did not happen', async () => {
  const q = await queueHost()
  // Claude Code has it for the running turn: it goes, as a message typed at the terminal does, and the phone hears so.
  await q.send('a', 'into the turn')
  await settle()
  await q.act('prompt.cancel', 'a')
  await settle()
  expect(q.submitted).toEqual([{ text: 'into the turn', wait: false }])
  expect(q.receipts()).toEqual([['a', 'taken'], ['a', 'taken']])
  // Waiting for one of the mod's questions to close: the computer still holds it, and takes it back.
  const asked = askAnywhere(q.host, 'Use the quick start?', { options: ['Yes', 'No'], header: 'Relay', phone: 'answer' })
  await settle()
  await q.send('b', 'never mind', false)
  await settle()
  await q.act('prompt.cancel', 'b')
  q.answerAsk('Yes')
  expect(await asked).toBe('Yes')
  await settle()
  expect(q.submitted).toEqual([{ text: 'into the turn', wait: false }])
  expect(q.receipts().slice(2)).toEqual([['b', 'dialog'], ['b', 'cancelled']])
})

test('a message sent mid-turn says at once that Claude Code has it for the running turn, though the engine answers only as Claude reads it', async () => {
  const q = await queueHost()
  // With `wait: false` the engine's call resolves only as the prompt enters the turn, at the next step; a refusal at once.
  const waits: (() => void)[] = []
  const later = () => new Promise<void>(resolve => { waits.push(resolve) })
  ;(q.host as unknown as { clock: object }).clock = { sleep: later }
  let enter: () => void = () => {}
  const submit = q.host.prompt.submit
  ;(q.host.prompt as { submit: unknown }).submit = (input: Parameters<typeof submit>[0]) =>
    new Promise(resolve => { enter = () => resolve(submit(input)) })
  await q.send('a', 'skip the docs folder')
  await settle()
  // Still "on its way" for the moment a refusal could take; then the computer says Claude Code has it.
  expect(q.receipts()).toEqual([])
  waits.splice(0).forEach(wake => wake())
  await settle()
  expect(q.receipts()).toEqual([['a', 'step']])
  enter()
  await settle()
  expect(q.receipts()).toEqual([['a', 'step'], ['a', 'taken']])
  // One Claude Code refuses at once never reads as taken.
  ;(q.host.prompt as { submit: unknown }).submit = async () => ({ drop: 'refused' })
  await q.send('b', 'refused one')
  await settle()
  waits.splice(0).forEach(wake => wake())
  await settle()
  expect(q.sent.flatMap(m => ('promptId' in m && m.promptId === 'b' ? [m.type] : []))).toEqual(['prompt.failed'])
})
