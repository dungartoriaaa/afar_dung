import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import type { PairView } from '../types'
import type { DeviceRecord, Identity } from '../src/contracts/identity'
import { RelayError, type RelayClient } from '../src/contracts/relay'
import { LINK_TTL_MS, PairingSession } from '../src/pairing/controller'
import { linkText, MOST_OPEN, openLink, openLinks, readAsk } from '../src/pairing/link'
import { LINK_NOTES, linkNoteLine, noteLinkPairing } from '../src/pairing/link-notice'
import { derivePairing, exportPublicKey, generateKeyPair, openWelcome, sealWithTicket } from '../src/vendor/deps.js'

type Qr = { ticketId: string; secret: string; by: string | null }

/**
 * A link pairing up to the relay's hello. `hello` says what the browser sends:
 * a hello sealed for this link, or for another server's link (`other`).
 */
async function linkPairing(options: { hello?: 'this' | 'other' | 'none'; refuseLong?: boolean; refuse?: RelayError; clockAhead?: number } = {}) {
  const machine = await generateKeyPair()
  const machinePublicKey = await exportPublicKey(machine.publicKey)
  const browser = await generateKeyPair()
  const browserPublicKey = await exportPublicKey(browser.publicKey)
  let seen: (qr: Qr) => void = () => {}
  const qr = new Promise<Qr>(resolve => { seen = resolve })
  const views: PairView[] = [], registered: string[] = [], replies: string[] = [], opened: number[] = [], tries: number[] = []
  const timers: { ms: number; fire: () => void; isCancelled: boolean }[] = []
  let devices: DeviceRecord[] = []
  let hellos = 0
  let isEnded: (view: PairView) => void = () => {}
  const ended = new Promise<PairView>(resolve => { isEnded = resolve })
  let isTimed: () => void = () => {}
  const timed = new Promise<void>(resolve => { isTimed = resolve })
  const relay = {
    ensureRoom: async () => ({ relay: 'https://relay.example', room: 'room', computerId: 'computer' }),
    openTicket: async (_id: string, expiresAt: number) => {
      tries.push(expiresAt - Date.now())
      if (options.refuse) throw options.refuse
      // A relay from before links takes 5 minutes at most, and says the request is invalid.
      if (options.refuseLong && expiresAt > Date.now() + 300_000) throw new RelayError('ticket-refused')
      opened.push(expiresAt - Date.now())
    },
    waitForHello: async (_id: string, signal: AbortSignal) => {
      hellos++
      const link = await qr
      if (options.hello === 'none') return new Promise<undefined>(resolve => signal.addEventListener('abort', () => resolve(undefined)))
      const sealedFor = options.hello === 'other' ? { ticketId: link.ticketId, secret: 'A'.repeat(43) } : link
      return sealWithTicket(sealedFor, { v: 1, kind: 'hello', devicePublicKey: browserPublicKey, label: 'Chrome on Linux' })
    },
    registerDevice: async (deviceId: string) => { registered.push(deviceId) },
    sendReply: async (_id: string, sealed: string) => { replies.push(sealed) },
  } as unknown as RelayClient
  const identity = {
    machineKeys: async () => ({ publicKey: machinePublicKey, privateKey: machine.privateKey }),
    computerName: async () => 'BA-SERVER-1',
    devices: async () => devices,
    addDevice: async (device: DeviceRecord) => { devices = [...devices, device] },
  } as unknown as Identity
  const paired: string[] = []
  let isPaired: () => void = () => {}
  const pairedDone = new Promise<void>(resolve => { isPaired = resolve })
  const make = async (show: (view: PairView) => Promise<void>) => new PairingSession({
    relay, identity, appOrigin: 'https://app.example', byLink: true,
    show: async view => {
      views.push(view)
      await show(view)
      if (view.step === 'done' || view.step === 'failed') isEnded(view)
      if (view.step !== 'scan') return
      const fragment = new URLSearchParams(view.url.split('#')[1])
      seen({ ticketId: fragment.get('ticketId') ?? '', secret: fragment.get('secret') ?? '', by: fragment.get('by') })
    },
    after: (ms, fire) => {
      const timer = { ms, fire, isCancelled: false }
      timers.push(timer)
      isTimed()
      return () => { timer.isCancelled = true }
    },
    now: () => Date.now() + (options.clockAhead ?? 0),
    onPaired: async phone => {
      paired.push(phone.label)
      isPaired()
    },
    forget: async () => {},
  })
  return { make, ended, timed, pairedDone, views, registered, replies, opened, tries, timers, paired, qr, browser, browserPublicKey, machinePublicKey,
    devices: () => devices, hellos: () => hellos }
}

test('a link lasts 10 minutes and lets in the first browser to open it, with no code, marked as paired by link', async () => {
  const f = await linkPairing()
  const answer = await openLink(f.make)
  expect('url' in answer && answer.url.includes('&by=link')).toBe(true)
  expect('computer' in answer && [answer.computer, answer.expiresAt - Date.now() > LINK_TTL_MS - 5_000]).toEqual(['BA-SERVER-1', true])
  expect(f.opened[0]! > LINK_TTL_MS - 5_000 && f.opened[0]! <= LINK_TTL_MS).toBe(true)
  await Promise.all([f.ended, f.pairedDone])
  // No code step: the link itself was the secret.
  expect(f.views.map(v => v.step)).toEqual(['starting', 'scan', 'done'])
  expect([f.registered.length, f.paired, f.devices().map(d => [d.label, d.byLink])]).toEqual([1, ['Chrome on Linux'], [['Chrome on Linux', true]]])
  const link = await f.qr
  const { key } = await derivePairing({
    ownPrivateKey: f.browser.privateKey, ownPublicKey: f.browserPublicKey, peerPublicKey: f.machinePublicKey,
    role: 'device', ticketId: link.ticketId, ticketSecret: link.secret,
  })
  const welcome = await openWelcome(key, link.ticketId, f.replies[0]!)
  expect(welcome).toMatchObject({ kind: 'welcome', computer: 'BA-SERVER-1' })
  // The welcome opens no session: the host that made the link has none.
  expect('session' in (welcome ?? {})).toBe(false)
})

test('a link is used once: after the first browser, nothing else is read for it and its timer stops', async () => {
  const f = await linkPairing()
  await openLink(f.make)
  await f.ended
  expect([f.hellos(), f.registered.length, f.timers[0]!.isCancelled]).toEqual([1, 1, true])
  // The timer firing late changes nothing.
  f.timers[0]!.fire()
  expect([f.views.at(-1)?.step, f.devices().length]).toEqual(['done', 1])
})

test('a link nobody opens ends at 10 minutes and lets nobody in', async () => {
  const f = await linkPairing({ hello: 'none' })
  await openLink(f.make)
  await f.timed
  expect(f.timers[0]!.ms > LINK_TTL_MS - 5_000 && f.timers[0]!.ms <= LINK_TTL_MS).toBe(true)
  f.timers[0]!.fire()
  await f.ended
  expect([f.views.at(-1), f.registered, f.devices()]).toEqual([{ step: 'failed', reason: 'expired' }, [], []])
})

test('a hello the relay still passes after the link\'s time by this computer\'s clock is refused and lets nobody in', async () => {
  const f = await linkPairing({ clockAhead: LINK_TTL_MS + 1000 })
  await openLink(f.make)
  expect(await f.ended).toEqual({ step: 'failed', reason: 'expired' })
  expect([f.registered, f.replies, f.devices(), f.paired]).toEqual([[], [], [], []])
})

test('a hello sealed for another server\'s link is refused and lets nobody in', async () => {
  const f = await linkPairing({ hello: 'other' })
  await openLink(f.make)
  await f.ended
  expect([f.views.at(-1)?.step, f.registered, f.replies, f.devices()]).toEqual(['failed', [], [], []])
})

test('a relay from before links gets a ticket as long as it takes, and the link says so', async () => {
  const f = await linkPairing({ hello: 'none', refuseLong: true })
  const answer = await openLink(f.make)
  expect(f.opened.length).toBe(1)
  expect(f.opened[0]! > 200_000 && f.opened[0]! <= 300_000).toBe(true)
  expect(linkText(answer, Date.now())).toContain('within 4 minutes')
  await f.timed
  f.timers[0]!.fire()
  await f.ended
})

test('only that refusal gets the shorter ticket: a full room, a busy relay or a lost connection is said as it is', async () => {
  for (const [code, failure, line] of [
    ['ticket-cap', 'ticket-cap', 'Three pairing codes or links are already open for this computer'],
    ['relay-busy', 'relay-busy', 'The relay is busy right now'],
    ['relay-unreachable', 'relay-unreachable', "Afar couldn't reach the relay"],
    ['relay-key', 'relay-key', 'asks for its access key'],
    ['room-limit', 'room-limit', 'Too many computers were set up from this network this hour'],
  ] as const) {
    const f = await linkPairing({ hello: 'none', refuse: new RelayError(code) })
    const answer = await openLink(f.make)
    expect([code, answer]).toEqual([code, { error: failure }])
    expect(f.tries.length).toBe(1)
    expect(linkText(answer, Date.now())).toContain(line)
  }
})

test('at most two links are open at once; a third is refused until one ends', async () => {
  const [a, b, c] = [await linkPairing({ hello: 'none' }), await linkPairing({ hello: 'none' }), await linkPairing({ hello: 'none' })]
  const before = openLinks()
  await openLink(a.make)
  await openLink(b.make)
  await Promise.all([a.timed, b.timed])
  expect(openLinks() - before).toBe(MOST_OPEN)
  expect(await openLink(c.make)).toEqual({ error: 'too-many' })
  expect(linkText({ error: 'too-many' }, Date.now())).toContain('Two pairing links are already open')
  a.timers[0]!.fire()
  await a.ended
  expect(openLinks() - before).toBe(1)
  b.timers[0]!.fire()
  await b.ended
  expect(openLinks()).toBe(before)
})

test('each pairing by link leaves a line on the computer, the newest 200 kept, with no control character from the name', async () => {
  const files = new Map<string, string>()
  const $ = {
    fs: {
      read: async (path: string) => { if (!files.has(path)) throw new Error('none'); return files.get(path)! },
      write: async (path: string, text: string) => { files.set(path, text) },
    },
  } as unknown as EngineInterface
  const at = Date.UTC(2026, 11, 9, 10, 0)
  await noteLinkPairing($, '/home/u/.claude/afar-host', '/', 'Chrome on Linux', at)
  await noteLinkPairing($, '/home/u/.claude/afar-host', '/', 'Evil\nline\u0007', at + 60_000)
  const file = '/home/u/.claude/afar-host/' + LINK_NOTES
  expect(files.get(file)).toBe('2026-12-09T10:00:00.000Z A new device was paired by link: Chrome on Linux\n' +
    '2026-12-09T10:01:00.000Z A new device was paired by link: Evilline\n')
  for (let i = 0; i < 250; i++) await noteLinkPairing($, '/home/u/.claude/afar-host', '/', 'D' + i, at)
  const lines = files.get(file)!.trimEnd().split('\n')
  expect(lines.length).toBe(200)
  expect(lines.at(-1)).toBe(linkNoteLine('D249', at))
})

test('links count per relay: two open on one relay leave room for a link through another way in', async () => {
  const [a, b, c] = [await linkPairing({ hello: 'none' }), await linkPairing({ hello: 'none' }), await linkPairing({ hello: 'none' })]
  await openLink(a.make, 'here')
  await openLink(b.make, 'here')
  await Promise.all([a.timed, b.timed])
  expect(openLinks('here')).toBe(MOST_OPEN)
  expect(await openLink(c.make, 'here')).toEqual({ error: 'too-many' })
  const company = await openLink(c.make, 'http://10.0.0.5:8788')
  expect('url' in company).toBe(true)
  await c.timed
  for (const f of [a, b, c]) f.timers[0]!.fire()
  await Promise.all([a.ended, b.ended, c.ended])
  expect(openLinks('here')).toBe(0)
})

test('an ask holds one plain line: a path, the paths, an identity to set up or the helper the setup named; anything else is a plain link', () => {
  expect(readAsk('')).toEqual({})
  expect(readAsk('{}\n')).toEqual({})
  expect(readAsk('{"via":"https://work.tail-b.ts.net"}\n')).toEqual({ via: 'https://work.tail-b.ts.net' })
  expect(readAsk('{"paths":true}')).toEqual({ paths: true })
  expect(readAsk('{"net":"work"}')).toEqual({ net: 'work' })
  expect(readAsk('{"path":"add","url":"http://10.0.0.5:8788","key":"k"}')).toEqual({ path: { verb: 'add', url: 'http://10.0.0.5:8788', key: 'k' } })
  expect(readAsk('{"path":"list"}')).toEqual({ path: { verb: 'list' } })
  expect(readAsk('{"path":"move","url":"x"}')).toEqual({})
  expect(readAsk('{"helper":"/opt/afar/afar-core"}')).toEqual({ helper: '/opt/afar/afar-core' })
  for (const junk of ['not json', '{"via":1}', '{"paths":"yes"}', '[1]', '{"via":"' + 'x'.repeat(400) + '"}', '{"helper":1}']) expect(readAsk(junk)).toEqual({})
  expect(linkText({ error: 'unknown-path' }, Date.now())).toContain('not one of the ways to this computer')
})
