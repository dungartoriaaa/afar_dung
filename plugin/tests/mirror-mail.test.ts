import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { mailbox, retirePeerFrames } from '../src/mirror/handoff'
import { registry } from '../src/mirror/registry'
import { runningTurn } from '../src/mirror/session'
import type { Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

const prompt = { v: 1, type: 'prompt.send', sessionId: 'two', promptId: 'p', text: 'hello' } as const

test('mailbox appends and claims conditionally, preserving other owners and concurrent entries', async () => {
  const host = { store: localStore() } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'device', ticketId: 'pair' }] } as unknown as Identity
  const box = mailbox(host, identity)
  await Promise.all(['first', 'second', 'old'].map((text, i) =>
    box.append(i === 2 ? 'stale' : 'owner', 'device', 'pair', { ...prompt, text })))
  expect(await box.claim('one', 'owner')).toBe(undefined)
  const groups = await Promise.all([box.claim('two', 'owner'), box.claim('two', 'owner')])
  expect(groups.map(e => e?.entry.message)).toEqual([{ ...prompt, text: 'first' }, { ...prompt, text: 'second' }])
  expect((await box.claim('two', 'stale'))?.entry.owner).toBe('stale')
  expect(await box.claim('two', 'owner')).toBe(undefined)
})

test('mailbox says whether mail waits for an owner with one read, claiming nothing', async () => {
  const host = { store: localStore() } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'device', ticketId: 'pair' }] } as unknown as Identity
  const box = mailbox(host, identity)
  expect(await box.waiting('two', 'owner')).toBe(false)
  await box.append('other', 'device', 'pair', prompt)
  expect(await box.waiting('two', 'owner')).toBe(false)
  await box.append('owner', 'device', 'pair', prompt)
  expect([await box.waiting('two', 'owner'), await box.waiting('one', 'owner')]).toEqual([true, false])
  expect((await box.claim('two', 'owner'))?.entry.message).toEqual(prompt)
  expect(await box.waiting('two', 'owner')).toBe(false)
  expect((await box.claim('two', 'other'))?.entry.owner).toBe('other')
})

test('mailbox caps encoded entry bytes and refuses a 33rd entry', async () => {
  const host = { store: localStore() } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'device', ticketId: 'pair' }] } as unknown as Identity
  const box = mailbox(host, identity)
  const append = (text: string) => box.append('owner', 'device', 'pair', { ...prompt, text })
  expect(await append('é'.repeat(32768))).toBe(false)
  for (let i = 0; i < 32; i++) expect(await append(String(i))).toBe(true)
  expect(await append('overflow')).toBe(false)
  for (let i = 0; i < 32; i++) expect((await box.claim('two', 'owner'))?.entry.message).toEqual({ ...prompt, text: String(i) })
  expect(await box.claim('two', 'owner')).toBe(undefined)
})

test('hub routes to the owner, which checks pairing and sends the native result and history boundary', async () => {
  const store = localStore()
  const submitted: string[] = [], stopped: string[] = [], how: object[] = []
  const host = {
    store, session: { messages: async ({ as }: { as?: string }) => as
      ? [{ role: 'user', content: [{ type: 'text', text: 'existing' }] }]
      : [{ role: 'user', text: 'existing', uuid: 'row', toolUses: [] }] },
    turn: { abort: async ({ turnId }: { turnId: string }) => { stopped.push(turnId) } },
    prompt: { submit: async ({ text, ...rest }: { text: string }) => {
      submitted.push(text)
      how.push(rest)
      if (text === 'rejected') throw Error('host unavailable')
      return text === 'dropped' ? { drop: 'refused' } : { text }
    } },
  } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const book = registry(host), one: Message[] = [], two: Message[] = []
  function instance(sessionId: string, out: Message[]) {
    return sessionCommands(host, identity, sessionId, {
      summary: () => ({ sessionId, status: 'idle', title: '' }), turn: () => 'turn', ended: () => false,
      active() {}, ping() {}, answer() {}, send: (message, device) => { expect(device).toBe('phone'); out.push(message) },
      controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
    })
  }
  const hub = instance('one', one), receiver = instance('two', two)
  await book.write('two', { sessionId: 'two', title: '', status: 'idle' }, Date.now(), true)
  for (const text of ['hello', 'dropped', 'rejected', '/permissions']) {
    await hub.receive('phone', { ...prompt, text, promptId: text }, 'pair')
  }
  await hub.receive('phone', prompt, 'old-pair')
  await hub.receive('phone', { v: 1, type: 'turn.stop', sessionId: 'two' }, 'pair')
  await hub.receive('phone', { v: 1, type: 'history.get', sessionId: 'two' }, 'pair')
  await receiver.readMail()
  await receiver.readMail()
  expect(one).toEqual([])
  expect(submitted).toEqual(['hello', 'dropped', 'rejected'])
  // Claude reads the phone's words as the person's own, entering the turn under way.
  expect(how[0]).toEqual({ wait: false, asUser: true })
  expect(stopped).toEqual(['turn'])
  expect(two.map(m => m.type)).toEqual(['prompt.queued', 'prompt.failed', 'prompt.failed', 'prompt.failed',
    'history.start', 'turn.start', 'agents.update', 'session.update'])
  for (const m of two.slice(1, 4)) expect(m.type === 'prompt.failed' && m.reason).toBe('refused')

  await hub.receive('phone', { ...prompt, text: '界'.repeat(24000) }, 'pair')
  await hub.receive('phone', prompt, 'pair')
  const entries = await store.get('mirror.mail.two') as { until: number }[]
  await store.set('mirror.mail.two', entries.map(e => ({ ...e, until: Date.now() })))
  await receiver.readMail()
  await Promise.all([hub.expire(), hub.expire()])
  await book.remove('two')
  await hub.receive('phone', prompt, 'pair')
  expect(one).toEqual(['refused', 'session-gone', 'session-gone'].map(reason =>
    ({ v: 1, type: 'prompt.failed', sessionId: 'two', promptId: 'p', reason })))
  expect(submitted.length).toBe(3)
})

test('failed authorization reads preserve unclaimed mail and a later entry sees current pairing and owner', async () => {
  const store = localStore()
  const host = { store } as unknown as EngineInterface
  const book = registry(host)
  let broken = true, pairing = 'original'
  const identity = { devices: async () => {
    if (broken) throw Error('store unavailable')
    return [{ deviceId: 'phone', ticketId: pairing }]
  } } as unknown as Identity
  const box = mailbox(host, identity)
  const summary = { sessionId: 'two', title: '', status: 'idle' }
  await book.write('owner', summary, Date.now(), true)
  await box.append('owner', 'phone', 'original', prompt)
  await box.append('owner', 'phone', 'original', { ...prompt, promptId: 'later' })
  await expect(box.claim('two', 'owner')).rejects.toThrow('store unavailable')
  broken = false
  const first = await box.claim('two', 'owner')
  expect([first?.entry.message, first?.trusted, first?.ours]).toEqual([prompt, true, true])
  pairing = 'replacement'
  await book.write('new-instance', summary, Date.now(), true)
  const second = await box.claim('two', 'owner')
  expect([second?.trusted, second?.ours]).toEqual([false, false])
})

test('upgrading removes only the retired frame secret and tickets', async () => {
  const store = localStore()
  const keep = ['identity.machine', 'identity.devices', 'mirror.sequence', 'mirror.mail.two']
  for (const key of [...keep, 'mirror.local.secret', 'mirror.local.ticket.' + 'A'.repeat(22)]) {
    await store.set(key, 'fixture')
  }
  const host = { store } as unknown as EngineInterface
  await retirePeerFrames(host)
  await retirePeerFrames(host)
  expect(await store.keys()).toEqual(keep)
})

test('a stop ends only the turn its phone showed running; one naming no turn ends whatever runs', async () => {
  const stopped: string[] = []
  const host = { store: localStore(), turn: { abort: async ({ turnId }: { turnId: string }) => { stopped.push(turnId) } } } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const running = runningTurn()
  const instance = (sessionId: string) => sessionCommands(host, identity, sessionId, {
    summary: () => ({ sessionId, status: 'working', title: '' }), turn: rowId => running.named(rowId), ended: () => false,
    active() {}, ping() {}, answer() {}, send() {}, controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  const hub = instance('one'), receiver = instance('two')
  await registry(host).write('two', { sessionId: 'two', title: '', status: 'working' }, Date.now(), true)
  // Through the hub's inbox into the other process's mailbox, read up to a minute later.
  const stop = async (turnId?: string) => {
    await hub.receive('phone', { v: 1, type: 'turn.stop', sessionId: 'two', ...(turnId && { turnId }) }, 'pair')
  }

  running.set('t1')
  running.show('t1')
  running.show('t1:prompt:1')
  await stop('t1:prompt:1')
  await receiver.readMail()
  expect(stopped).toEqual(['t1'])

  // Tapped while t1 ran; by the time it is read, t1 ended and a queued prompt runs as t2.
  await stop('t1')
  running.set('t2')
  running.show('t2')
  await receiver.readMail()
  expect(stopped).toEqual(['t1'])

  // An older phone names no turn.
  await stop()
  await receiver.readMail()
  expect(stopped).toEqual(['t1', 't2'])

  // A turn that shows no row on the phones takes any stop.
  running.set('t3')
  await stop('t2')
  await receiver.readMail()
  expect(stopped).toEqual(['t1', 't2', 't3'])
})

test('a phone prompt that Claude Code could read as a slash command is refused, whatever its name holds', async () => {
  const submitted: string[] = []
  const host = {
    store: localStore(),
    prompt: { submit: async ({ text }: { text: string }) => { submitted.push(text); return { text } } },
  } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const out: Message[] = []
  const owner = sessionCommands(host, identity, 'two', {
    summary: () => ({ sessionId: 'two', status: 'idle', title: '' }), turn: () => undefined, ended: () => false,
    active() {}, ping() {}, answer() {}, send: message => { out.push(message) },
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  await registry(host).write('two', { sessionId: 'two', title: '', status: 'idle' }, Date.now(), true)
  const texts = ['/my.skill go', '  /plugin.name:cmd', '/a/b', '\t/x', '/ spaced', '/', 'see /etc/hosts']
  for (const text of texts) await owner.receive('phone', { ...prompt, text, promptId: text }, 'pair')
  for (let i = 0; i < 20 && submitted.length < 3; i++) await Promise.resolve()
  expect(submitted).toEqual(['/ spaced', '/', 'see /etc/hosts'])
  expect(out.filter(m => m.type === 'prompt.failed').map(m => m.type === 'prompt.failed' && m.promptId)).toEqual(texts.slice(0, 4))
})
