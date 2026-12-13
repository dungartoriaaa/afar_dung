import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { usesMirrorReader } from '../src/bridge/hub'
import { localStore } from './mirror-store'
import { relayLink, STREAMED_MOST, type Delivery } from '../src/mirror/link'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { KEEP_ENDED_MS, pollInterval, registry, shortenFolder, watchClock } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import type { Message } from '../src/vendor/deps.js'

/** A batch as these tests read it: without the thread's revision, which mirror-revision.test.ts checks. */
function unrevised(batch: Delivery[]): Delivery[] {
  return batch.map(d => {
    const { rev: _rev, ...message } = d.message as Message & { rev?: number }
    if (message.type !== 'session.update') return { ...d, message: message as Message }
    const { rev: _summary, ...session } = message.session
    return { ...d, message: { ...message, session } }
  })
}

test('registry retains concurrent sessions and removes the ending owner', async () => {
  const store = localStore()
  const host = { store } as unknown as EngineInterface
  const book = registry(host)
  const summary = { sessionId: 's1', title: 'One', status: 'idle' }
  await Promise.all([book.write('a', summary, 100, true),
    book.write('b', { ...summary, sessionId: 's2' }, 200, true)])
  expect((await book.read()).length).toBe(2)
  await book.write('c', summary, 300, true)
  await book.remove('a')
  expect((await book.read()).map(x => x.owner).sort()).toEqual(['b', 'c'])
  expect([pollInterval(false, false, false), pollInterval(false, false, true), pollInterval(true, false, true),
    pollInterval(true, true, false), pollInterval(false, false, false, true)]).toEqual([60000, 15000, 3000, 1000, 1000])
  // A decision waiting on closed phones does not poll every second for hours: the bell brings a poll forward.
  expect([pollInterval(false, true, false), pollInterval(false, true, true)]).toEqual([15000, 15000])
  expect(shortenFolder('/home/test2/src', '/home/test')).toBe('/home/test2/src')
  expect(shortenFolder('D:\\Example\\src', 'd:\\example')).toBe('~\\src')
})

/** A book on a clock the test moves; `watch` passes time as a running process sees it. */
function watchedBook(start = 1_000_000_000) {
  const now = { time: start }
  const host = { store: localStore() } as unknown as EngineInterface
  const clock = watchClock(() => now.time)
  const book = registry(host, clock)
  const summary = (sessionId: string, status = 'idle') => ({ sessionId, title: sessionId, status })
  /** This process looks every 5 s; each owner in `beating` writes its heartbeat every minute. */
  async function watch(ms: number, beating: string[]) {
    for (const end = now.time + ms; now.time < end;) {
      now.time += 5000
      if (now.time % 60_000 === 0) for (const owner of beating) await book.write(owner, summary(owner), 0)
      await book.read()
    }
  }
  const listed = async (b = book) => Object.fromEntries((await b.list()).map(s => [s.sessionId, s.status]))
  const later = () => registry(host, watchClock(() => now.time))
  return { now, book, summary, watch, listed, later }
}

test('a session whose process is gone is listed as ended after three missed heartbeats, and leaves a day later', async () => {
  const { book, summary, watch, listed, later } = watchedBook()
  await book.write('live', summary('live'), 0, true)
  await book.write('gone', summary('gone', 'working'), 0, true)
  // `/afar hide` takes its row out at once: a hidden session is never listed, not even as ended.
  await book.write('hidden', summary('hidden'), 0, true)
  await book.remove('hidden')
  await watch(170_000, ['live'])
  expect(await listed()).toEqual({ live: 'idle', gone: 'working' })
  await watch(15_000, ['live'])
  expect(await listed()).toEqual({ live: 'idle', gone: 'ended' })
  // Phones cannot reach it, and it no longer holds the hub to the fast pace.
  expect((await book.read()).map(m => m.owner)).toEqual(['live'])
  // The verdict is in the book: a process started now does not bring it back for a while.
  expect(await listed(later())).toEqual({ live: 'idle', gone: 'ended' })
  await watch(KEEP_ENDED_MS - 10_000, ['live'])
  expect(await listed()).toEqual({ live: 'idle', gone: 'ended' })
  await watch(15_000, ['live'])
  expect(await listed()).toEqual({ live: 'idle' })
})

test('sessions alive before a sleep are neither ended nor dropped after it, and one gone before it stays ended', async () => {
  const { now, book, summary, watch, listed, later } = watchedBook()
  for (const owner of ['first', 'slow', 'gone']) await book.write(owner, summary(owner), 0, true)
  await watch(240_000, ['first', 'slow'])
  expect(await listed()).toEqual({ first: 'idle', slow: 'idle', gone: 'ended' })
  // Eight hours asleep: no process looks or beats.
  now.time += 8 * 3_600_000
  expect(await listed()).toEqual({ first: 'idle', slow: 'idle', gone: 'ended' })
  // One process beats first after waking; the slow one has not yet, and a process started now agrees.
  await book.write('first', summary('first'), 0)
  expect((await book.read()).map(m => m.owner).sort()).toEqual(['first', 'slow'])
  expect(await listed(later())).toEqual({ first: 'idle', slow: 'idle', gone: 'ended' })
  await watch(60_000, ['first', 'slow'])
  await watch(3_600_000, ['first', 'slow'])
  expect(await listed()).toEqual({ first: 'idle', slow: 'idle', gone: 'ended' })
})

test('a session taken for gone that beats again, after a stall or a resume elsewhere, is listed live again', async () => {
  const { book, summary, watch, listed } = watchedBook()
  await book.write('stalled', summary('stalled'), 0, true)
  await book.write('crashed', summary('resumed'), 0, true)
  await watch(240_000, [])
  expect(await listed()).toEqual({ stalled: 'ended', resumed: 'ended' })
  await book.write('stalled', summary('stalled'), 0)
  // `claude --resume` in a new process claims the session's row.
  await book.write('new-process', summary('resumed'), 0, true)
  expect(await listed()).toEqual({ stalled: 'idle', resumed: 'idle' })
  expect((await book.read()).map(m => m.owner).sort()).toEqual(['new-process', 'stalled'])
})

test('failed startup releases the pairing reader', async () => {
  const identity = { devices: async () => [] } as unknown as Identity
  const broken = { store: { get: async () => { throw Error('store unavailable') } } } as unknown as EngineInterface
  const base = 'https://startup.example'
  const current = mirrorSession(broken, identity, base, { sessionId: 'two', title: '', status: 'idle' })
  let failed = false
  try { await current.start() } catch { failed = true }
  expect(failed).toBe(true)
  expect(usesMirrorReader(base)).toBe(false)
})

test('relay batches urgent rows and sends text on first piece, pace deadline or quiet block close', async () => {
  let time = 10_000
  let present = true
  const timers = new Map<number, { at: number; fn: () => void }>()
  let serial = 0
  const batches: Delivery[][] = []
  const writer = relayLink({
    now: () => time,
    after(ms, fn) {
      const id = ++serial
      timers.set(id, { at: time + ms, fn })
      return { cancel: () => { timers.delete(id) } }
    },
  }, () => present, async batch => { batches.push(unrevised(batch)) })
  function advance(ms: number) {
    time += ms
    for (const [id, timer] of [...timers]) if (timer.at <= time && timers.delete(id)) timer.fn()
  }
  const delta = (rowId: string, text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId, text } as const)
  const start: Message = { v: 1, type: 'turn.start', sessionId: 's', turnId: 't', text: 'hi', from: 'phone' }
  writer.link.now(start)
  writer.link.paced(delta('t:0', 'first'), 't')
  await writer.flush()
  expect(batches[0]!.map(e => e.message)).toEqual([start, delta('t:0', 'first')])
  writer.link.paced(delta('t:0', 'a'), 't')
  writer.link.paced(delta('t:0', 'b'), 't')
  advance(999)
  await writer.flush()
  expect(batches.length).toBe(1)
  advance(1)
  await writer.flush()
  expect(batches[1]!.map(e => e.message)).toEqual([delta('t:0', 'ab')])
  // A block that ends goes at once, not at the next pace.
  writer.link.paced(delta('t:0', 'c'), 't')
  writer.link.endBlock('t:0')
  await writer.flush()
  expect(batches[2]!.map(e => e.message)).toEqual([delta('t:0', 'c')])
  writer.link.endTurn('t')
  writer.link.paced({ ...delta('ordered:0', 'thinking'), kind: 'thinking' }, 'ordered')
  writer.link.paced(delta('ordered:1', 'answer'), 'ordered')
  writer.link.endBlock('ordered:1')
  const tool: Message = { v: 1, type: 'step.update', sessionId: 's', stepId: 'tool', text: 'Read', status: 'running' }
  writer.link.now(tool)
  await writer.flush()
  // The text the tool ended goes with it, before it, not a pace later.
  expect(batches[3]!.map(e => e.message)).toEqual([
    { ...delta('ordered:0', 'thinking'), kind: 'thinking' }, delta('ordered:1', 'answer'), tool,
  ])
  writer.link.endTurn('ordered')
  present = false
  writer.link.paced(delta('u:0', 'no '), 'u')
  advance(5000)
  writer.link.paced(delta('u:0', 'phone'), 'u')
  await writer.flush()
  expect(batches.length).toBe(4)
  // With every phone closed a closed block goes nowhere: a phone back reads the transcript.
  writer.link.endBlock('u:0')
  await writer.flush()
  expect(batches.length).toBe(4)
})

test('with every phone closed only session states and messages to one phone go out, for days of work', async () => {
  let present = false
  const batches: Delivery[][] = []
  const writer = relayLink({ now: () => 0, after: () => ({ cancel() {} }) }, () => present, async batch => { batches.push(unrevised(batch)) })
  const state: Message = { v: 1, type: 'session.update', session: { sessionId: 's', title: 'x', status: 'working' } }
  const step: Message = { v: 1, type: 'step.update', sessionId: 's', stepId: 'tool', text: 'Read', status: 'running' }
  const list: Message = { v: 1, type: 'session.list', sessions: [] }
  for (let i = 0; i < 1000; i++) {
    writer.link.now({ ...step, stepId: 'tool' + i })
    writer.link.now({ v: 1, type: 'usage.update', sessionId: 's', inputTokens: i, outputTokens: i })
    writer.link.paced({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 't:' + i, text: 'line' }, 't')
    writer.link.endBlock('t:' + i)
  }
  writer.link.now({ v: 1, type: 'tasks.update', sessionId: 's', tasks: [] })
  writer.link.now(state)
  writer.link.now(list, 'phone')
  await writer.flush()
  expect(batches.flat()).toEqual([{ message: state }, { message: list, to: 'phone' }])
  // A phone open again gets the stream.
  present = true
  writer.link.now(step)
  await writer.flush()
  expect(batches.flat().at(-1)).toEqual({ message: step })
})

test('a history page goes out ahead of the text of a block still streaming, whole', async () => {
  let present = false
  const batches: Delivery[][] = []
  const writer = relayLink({ now: () => 10_000, after: () => ({ cancel() {} }) }, () => present,
    async batch => { batches.push(unrevised(batch)) })
  const delta = (text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 't:3', text } as const)
  const start: Message = { v: 1, type: 'history.start', sessionId: 's' }
  // The block began while the phone was away: none of it went.
  writer.link.paced(delta('begun while away, '), 't')
  present = true
  let read!: () => void
  const page = writer.hold(async () => {
    await new Promise<void>(resolve => { read = resolve })
    writer.link.now(start, 'phone')
  })
  // The model streams on while the transcript is read.
  writer.link.paced(delta('and more'), 't')
  await writer.flush()
  expect(batches.flat()).toEqual([])
  read()
  await page
  await writer.flush()
  expect(batches.flat()).toEqual([{ message: start, to: 'phone' }, { message: delta('begun while away, and more') }])
})

test('a block whose first text goes as it ends is not given again after a history page, which holds it', async () => {
  const batches: Delivery[][] = []
  const writer = relayLink({ now: () => 10_000, after: () => ({ cancel() {} }) }, () => true, async batch => { batches.push(unrevised(batch)) })
  const delta = (rowId: string, text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId, text } as const)
  writer.link.paced(delta('t:0', 'still streaming'), 't')
  writer.link.paced(delta('t:1', 'ended at once'), 't')
  writer.link.endBlock('t:1')
  await writer.flush()
  expect(batches.flat().map(d => d.message)).toEqual([delta('t:0', 'still streaming'), delta('t:1', 'ended at once')])
  expect(writer.streamed()).toEqual([delta('t:0', 'still streaming')])
})

/** A session's commands on a real link, its transcript one prompt and what `said` holds; `reading` runs while the page is read. */
async function pagedSession(said: () => string[], reading: () => void = () => {}) {
  let time = 10_000
  let present = true
  const timers = new Map<number, { at: number; fn: () => void }>()
  let serial = 0
  const batches: Delivery[][] = []
  const writer = relayLink({
    now: () => time,
    after(ms, fn) {
      const id = ++serial
      timers.set(id, { at: time + ms, fn })
      return { cancel: () => { timers.delete(id) } }
    },
  }, () => present, async batch => { batches.push(unrevised(batch)) })
  const messages = async ({ as }: { as?: string }) => {
    reading()
    const answer = said().map(text => ({ type: 'text', text }))
    return as
      ? [{ role: 'user', content: [{ type: 'text', text: 'go' }] }, ...(answer.length ? [{ role: 'assistant', content: answer }] : [])]
      : [{ role: 'user', text: 'go', uuid: 'u', toolUses: [] }]
  }
  const host = { store: localStore(), session: { messages } } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const summary = { sessionId: 's', title: '', status: 'working' }
  await registry(host).write('s', summary, Date.now(), true)
  const commands = sessionCommands(host, identity, 's', {
    summary: () => summary, turn: () => 'u', ended: () => false, active() {}, ping() {}, answer() {},
    send: writer.link.now, hold: writer.hold, streamed: writer.streamed,
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  return {
    writer, batches,
    setPresent(value: boolean) { present = value },
    async advance(ms: number) {
      time += ms
      for (const [id, timer] of [...timers]) if (timer.at <= time && timers.delete(id)) timer.fn()
      await writer.flush()
    },
    /** Asks for a page, which is read apart from the mail, and lets it be sent. */
    async page() {
      await commands.receive('phone', { v: 1, type: 'history.get', sessionId: 's' }, 'pair')
      for (let i = 0; i < 500; i++) await Promise.resolve()
    },
    /** A block's text as the phone that asked shows it: what came after the page started. */
    shown(rowId: string) {
      const after = batches.flat().map(d => d.message)
      const start = after.findIndex(m => m.type === 'history.start')
      return after.slice(start).filter(m => m.type === 'turn.delta' && m.rowId === rowId).map(m => m.type === 'turn.delta' ? m.text : '').join('')
    },
  }
}

test('a block begun while a phone looked and continued while it was away comes whole after its page', async () => {
  const session = await pagedSession(() => [])
  const delta = (text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 'u:0', text } as const)
  session.writer.link.paced(delta('Begun while the phone looked, '), 'u')
  await session.advance(0)
  // The phone leaves; the block streams on with nobody to send it to.
  session.setPresent(false)
  session.writer.link.paced(delta('went on while away, '), 'u')
  await session.advance(70_000)
  session.setPresent(true)
  await session.page()
  session.writer.link.paced(delta('and on.'), 'u')
  await session.advance(1000)
  expect(session.shown('u:0')).toBe('Begun while the phone looked, went on while away, and on.')
  // Only the phone that asked gets the start again: the others have it.
  const again = session.batches.flat().filter(d => d.message.type === 'turn.delta' && d.message.text.startsWith('Begun'))
  expect(again.map(d => d.to)).toEqual([undefined, 'phone'])
})

test('a block that ended while its page was read, and is in it, is not given twice', async () => {
  let ended = false
  const session = await pagedSession(() => (ended ? ['All of it.'] : []), () => {
    if (ended) return
    ended = true
    session.writer.link.endBlock('u:0')
  })
  session.writer.link.paced({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 'u:0', text: 'All of it.' }, 'u')
  await session.advance(0)
  await session.page()
  await session.advance(1000)
  expect(session.shown('u:0')).toBe('All of it.')
  // Once the block ended and its page went, it is not kept.
  expect(session.writer.streamed()).toEqual([])
})

test('a streaming block is kept to give again up to the most, then not at all', async () => {
  let time = 10_000
  const writer = relayLink({ now: () => time, after: () => ({ cancel() {} }) }, () => true, async () => {})
  const delta = (rowId: string, text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId, text } as const)
  writer.link.paced(delta('t:0', 'x'.repeat(STREAMED_MOST)), 't')
  time += 1000
  writer.link.paced({ ...delta('t:1', 'short'), kind: 'thinking' }, 't')
  expect(writer.streamed().map(d => [d.rowId, d.text.length, d.kind])).toEqual([['t:0', STREAMED_MOST, undefined], ['t:1', 5, 'thinking']])
  time += 1000
  writer.link.paced(delta('t:0', 'y'), 't')
  // Past the most it is not given again at all, rather than cut somewhere in the middle.
  expect(writer.streamed().map(d => d.rowId)).toEqual(['t:1'])
  writer.link.endTurn('t')
  expect(writer.streamed()).toEqual([])
})

test('a closed link sends what it held, then its last message, and nothing after it', async () => {
  const batches: Delivery[][] = []
  const writer = relayLink({ now: () => 0, after: () => ({ cancel() {} }) }, () => true, async batch => { batches.push(unrevised(batch)) })
  const delta = (text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 't:0', text } as const)
  const hidden: Message = { v: 1, type: 'session.update', session: { sessionId: 's', title: 'x', status: 'hidden' } }
  writer.link.paced(delta('held'), 't')
  await writer.close(hidden)
  // A hook still streaming the turn after hide reaches no phone.
  writer.link.paced(delta('late'), 't')
  writer.link.now({ v: 1, type: 'step.update', sessionId: 's', stepId: 'late', text: 'Read', status: 'running' })
  writer.link.endTurn('t')
  await writer.flush()
  expect(batches.flat().map(d => d.message)).toEqual([delta('held'), hidden])
})

test("a session's Chrome profile reaches the phones when it changes, and leaves when the session lets it go", async () => {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const session = mirrorSession(host, identity, 'https://chrome.example', { sessionId: 's', title: 'Shop', status: 'idle' })
  const book = registry(host)
  const listed = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve()
    return (await book.read()).map(member => member.summary.chrome)
  }
  session.chrome({ profile: 'Work', isConnected: true })
  expect(await listed()).toEqual([{ profile: 'Work', isConnected: true }])
  session.chrome({ profile: 'Work', isConnected: false })
  expect(await listed()).toEqual([{ profile: 'Work', isConnected: false }])
  session.chrome(undefined)
  expect(await listed()).toEqual([undefined])
})

test("one of the mod's questions at an idle prompt shows the session waiting until the computer answers it, then idle again", async () => {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const session = mirrorSession(host, identity, 'https://asks.example', { sessionId: 's', title: 'Relay', status: 'idle' })
  const book = registry(host)
  const listed = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve()
    return (await book.read()).map(member => [member.summary.status, member.decisionPending])
  }
  // A phone's list drops a decision whose session is not waiting, so the question would vanish with the next list.
  const dialog = { paired: async () => true, send: async () => {}, now: Date.now, reader: { claim: () => new Promise(() => {}) } } as unknown as
    Parameters<typeof session.question>[0]
  let answer!: () => void
  const onComputer = new Promise<void>(resolve => { answer = resolve })
  const question = { header: 'Relay', question: 'Where should your relay run?', multiSelect: false, options: [{ label: 'Keep the shared relay' }] }
  const asked = session.question(dialog, question, onComputer, new AbortController().signal, 'show')
  expect(await listed()).toEqual([['waiting', true]])
  answer()
  expect(await asked).toBe(undefined)
  expect(await listed()).toEqual([['idle', false]])
})

test("a session's row says whether its main turn runs, apart from a status that background agents keep working", async () => {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const session = mirrorSession(host, identity, 'https://turns.example', { sessionId: 's', title: 'Agents', status: 'idle' })
  const book = registry(host)
  const listed = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve()
    return (await book.read()).map(member => [member.summary.status, member.isTurn])
  }
  // 2.1.335 says busy before the turn starts: the turn's start alone writes the row again.
  session.setStatus('working')
  expect(await listed()).toEqual([['working', false]])
  session.setTurn('t1', 'computer')
  expect(await listed()).toEqual([['working', true]])
  // The turn ended; a background agent keeps the session working.
  session.setTurn(undefined)
  session.setAgents(1)
  expect(await listed()).toEqual([['working', false]])
})

test("a session offers its waiting decisions again to a phone whose route moved, at its next tick, and only then", async () => {
  let tick = () => {}
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }),
    every: (ms: number, run: () => void) => { if (ms === 1000) tick = run; return { cancel() {} } } } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const base = 'https://routes.example'
  await host.store.set('relay.phones', { iphone: 'https://old.example', pixel: base })
  const session = mirrorSession(host, identity, base, { sessionId: 's', title: 'Routes', status: 'idle' })
  const settle = async () => { for (let i = 0; i < 500; i++) await Promise.resolve() }
  await session.start()
  await settle()
  const offered: [string, string][] = []
  const dialog = { paired: async () => true, send: async () => {}, sendTo: async (m: Message, id: string) => { offered.push([m.type, id]) },
    now: Date.now, reader: { claim: () => new Promise(() => {}) } } as unknown as Parameters<typeof session.question>[0]
  const question = { header: 'Relay', question: 'Where should your relay run?', multiSelect: false, options: [{ label: 'Keep the shared relay' }] }
  void session.question(dialog, question, new Promise(() => {}), new AbortController().signal, 'show')
  tick()
  await settle()
  expect(offered).toEqual([])
  // The iPhone was heard on the relay in use; a phone with no route there before counts as on it already.
  await host.store.set('relay.phones', { iphone: base, pixel: base, ipad: base })
  tick()
  await settle()
  expect(offered).toEqual([['decision.request', 'iphone']])
  tick()
  await settle()
  expect(offered.length).toBe(1)
  await session.close()
})

test("a session stays waiting while a decision waits, whatever the engine says meanwhile, then takes the engine's word again", async () => {
  const host = { store: localStore(), clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const session = mirrorSession(host, identity, 'https://busy.example', { sessionId: 's', title: 'Audit', status: 'working' })
  const book = registry(host)
  const listed = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve()
    return (await book.read()).map(member => [member.summary.status, member.decisionPending])
  }
  const dialog = { paired: async () => true, send: async () => {}, now: Date.now, reader: { claim: () => new Promise(() => {}) } } as unknown as
    Parameters<typeof session.question>[0]
  let answer!: () => void
  const onComputer = new Promise<void>(resolve => { answer = resolve })
  const question = { header: 'Audit', question: 'Go on?', multiSelect: false, options: [{ label: 'Yes' }] }
  const asked = session.question(dialog, question, onComputer, new AbortController().signal, 'show')
  expect(await listed()).toEqual([['waiting', true]])
  // A background agent's request leaves the engine busy, then idle when the turn ends: a phone would drop the card.
  session.setStatus('working')
  expect(await listed()).toEqual([['waiting', true]])
  session.setStatus('idle')
  expect(await listed()).toEqual([['waiting', true]])
  answer()
  expect(await asked).toBe(undefined)
  expect(await listed()).toEqual([['idle', false]])
})
