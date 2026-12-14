import { expect, test } from 'claude-code/testing'

import type { PairView } from '../types'
import type { DeviceRecord, Identity } from '../src/contracts/identity'
import { RelayError, type RelayClient } from '../src/contracts/relay'
import { PairingSession, TICKET_CHECK_MS } from '../src/pairing/controller'
import { derivePairing, exportPublicKey, generateKeyPair, openWelcome, openWithTicket, sealWithTicket } from '../src/vendor/deps.js'

test('the welcome holding the new phone\'s token opens on that phone, not with what the QR shows', async () => {
  await checkWelcome(async () => 'session-with-the-qr', 'session-with-the-qr')
  await checkWelcome(async () => undefined)
  await checkWelcome(async () => { throw new Error('unavailable') })
})

async function checkWelcome(visible: () => Promise<string | undefined>, expected?: string) {
  const machine = await generateKeyPair()
  const machinePublicKey = await exportPublicKey(machine.publicKey)
  const phone = await generateKeyPair()
  const phonePublicKey = await exportPublicKey(phone.publicKey)

  // What anyone who saw the QR holds: the ticket id and secret in its fragment.
  let seen: (qr: { ticketId: string; secret: string }) => void = () => {}
  const qr = new Promise<{ ticketId: string; secret: string }>(resolve => { seen = resolve })
  const replies: string[] = []
  const relay = {
    ensureRoom: async () => ({ relay: 'https://relay.example', room: 'room', computerId: 'computer' }),
    openTicket: async () => {},
    waitForHello: async () => sealWithTicket(await qr, { v: 1, kind: 'hello', devicePublicKey: phonePublicKey, label: 'Phone' }),
    registerDevice: async () => {},
    sendReply: async (_ticketId: string, sealed: string) => { replies.push(sealed) },
  } as unknown as RelayClient
  const identity = {
    machineKeys: async () => ({ publicKey: machinePublicKey, privateKey: machine.privateKey }),
    computerName: async () => 'DEV-LAPTOP',
    addDevice: async () => {},
  } as unknown as Identity
  const session = new PairingSession({
    relay, identity, appOrigin: 'https://app.example',
    show: async view => {
      if (view.step !== 'scan') return
      const fragment = new URLSearchParams(view.url.split('#')[1])
      seen({ ticketId: fragment.get('ticketId') ?? '', secret: fragment.get('secret') ?? '' })
    },
    after: () => () => {},
    now: Date.now,
    onPaired: async () => {},
    forget: async () => {},
    session: visible,
  })

  await session.start()
  const { ticketId, secret } = await qr
  const { key: phoneKey, confirmCode } = await derivePairing({
    ownPrivateKey: phone.privateKey, ownPublicKey: phonePublicKey, peerPublicKey: machinePublicKey,
    role: 'device', ticketId, ticketSecret: secret,
  })
  await session.submit(confirmCode)

  expect(replies.length).toBe(1)
  let opened: unknown
  try { opened = await openWithTicket({ ticketId, secret }, replies[0]!) } catch { opened = undefined }
  expect(opened).toBe(undefined)
  // The phone that said hello opens it with its own pair key.
  const welcome = await openWelcome(phoneKey, ticketId, replies[0]!)
  expect(welcome).toMatchObject({ kind: 'welcome', computer: 'DEV-LAPTOP' })
  expect(welcome?.session).toBe(expected)
}

/** A ticket up to the code step: a phone said hello and the computer shows its code. */
async function atCode(sendReply: () => Promise<void> = async () => {}) {
  let skew = 0
  const machine = await generateKeyPair()
  const machinePublicKey = await exportPublicKey(machine.publicKey)
  const phone = await generateKeyPair()
  const phonePublicKey = await exportPublicKey(phone.publicKey)
  let seen: (qr: { ticketId: string; secret: string }) => void = () => {}
  const qr = new Promise<{ ticketId: string; secret: string }>(resolve => { seen = resolve })
  const views: PairView[] = [], registered: string[] = [], forgotten: string[] = []
  const timers: { ms: number; fire: () => void; isCancelled: boolean }[] = []
  let devices: DeviceRecord[] = []
  const relay = {
    ensureRoom: async () => ({ relay: 'https://relay.example', room: 'room', computerId: 'computer' }),
    openTicket: async () => {},
    waitForHello: async () => sealWithTicket(await qr, { v: 1, kind: 'hello', devicePublicKey: phonePublicKey, label: 'Phone' }),
    registerDevice: async (deviceId: string) => { registered.push(deviceId) },
    sendReply,
  } as unknown as RelayClient
  const identity = {
    machineKeys: async () => ({ publicKey: machinePublicKey, privateKey: machine.privateKey }),
    computerName: async () => 'DEV-LAPTOP',
    devices: async () => devices,
    addDevice: async (device: DeviceRecord) => { devices = [...devices, device] },
  } as unknown as Identity
  const session = new PairingSession({
    relay, identity, appOrigin: 'https://app.example',
    show: async view => {
      views.push(view)
      if (view.step !== 'scan') return
      const fragment = new URLSearchParams(view.url.split('#')[1])
      seen({ ticketId: fragment.get('ticketId') ?? '', secret: fragment.get('secret') ?? '' })
    },
    after: (ms, fire) => {
      const timer = { ms, fire, isCancelled: false }
      timers.push(timer)
      return () => { timer.isCancelled = true }
    },
    now: () => Date.now() + skew,
    onPaired: async () => {},
    forget: async deviceId => {
      forgotten.push(deviceId)
      devices = devices.filter(d => d.deviceId !== deviceId)
    },
  })
  await session.start()
  const { ticketId, secret } = await qr
  const { confirmCode } = await derivePairing({
    ownPrivateKey: phone.privateKey, ownPublicKey: phonePublicKey, peerPublicKey: machinePublicKey,
    role: 'device', ticketId, ticketSecret: secret,
  })
  const expiresAt = (views.find(v => v.step === 'scan') as Extract<PairView, { step: 'scan' }>).expiresAt
  return { session, confirmCode, expiresAt, views, timers, registered, forgotten, devices: () => devices,
    later: (ms: number) => { skew += ms } }
}

test('the code step ends when the ticket does, and the right code typed after that is refused', async () => {
  const f = await atCode()
  expect(f.views.at(-1)?.step).toBe('code')
  // The ticket's one timer runs on through the code step; its check (TICKET_CHECK_MS) stopped at the hello.
  expect(f.timers.map(t => [t.ms > 170_000 && t.ms <= 180_000, t.isCancelled])).toEqual([[true, false], [false, true]])
  f.timers[0]!.fire()
  await f.session.submit(f.confirmCode)
  expect([f.views.at(-1), f.registered]).toEqual([{ step: 'failed', reason: 'expired' }, []])

  // Its timer not fired yet (a laptop asleep through the deadline), a code typed after the end is refused too.
  const late = await atCode()
  late.later(late.expiresAt - Date.now() + 1_000)
  await late.session.submit(late.confirmCode)
  expect([late.views.at(-1), late.registered, late.timers[0]!.isCancelled]).toEqual([{ step: 'failed', reason: 'expired' }, [], true])
})

test('a welcome the relay refuses takes the phone back off this computer and the relay, and shows why', async () => {
  for (const [error, reason] of [[new RelayError('ticket-expired'), 'expired'],
    [new RelayError('relay-unreachable'), 'relay-unreachable']] as const) {
    const f = await atCode(async () => { throw error })
    await f.session.submit(f.confirmCode)
    expect(f.views.at(-1)).toEqual({ step: 'failed', reason })
    expect([f.registered.length, f.forgotten, f.devices()]).toEqual([1, f.registered, []])
    // Nothing is left to end: Cancel and the timer find the attempt over.
    expect(f.timers[0]!.isCancelled).toBe(true)
    await f.session.cancel()
    expect(f.views.at(-1)).toEqual({ step: 'failed', reason })
  }
})

test('a code waiting for its hello opens its ticket again under the same id every 20 s, so a relay that restarted takes the QR on screen; the hello stops it', async () => {
  const machine = await generateKeyPair()
  const machinePublicKey = await exportPublicKey(machine.publicKey)
  const phone = await generateKeyPair()
  const phonePublicKey = await exportPublicKey(phone.publicKey)
  const opened: [string, number][] = []
  let isKept = false
  let hello: (sealed: string) => void = () => {}
  const relay = {
    ensureRoom: async () => ({ relay: 'https://relay.example', room: 'room', computerId: 'computer' }),
    // A relay that still has the ticket refuses it again (ticket-exists), which reaches here as unreachable.
    openTicket: async (ticketId: string, expiresAt: number) => {
      opened.push([ticketId, expiresAt])
      if (isKept) throw new RelayError('relay-unreachable')
    },
    waitForHello: () => new Promise<string>(resolve => { hello = resolve }),
  } as unknown as RelayClient
  const identity = {
    machineKeys: async () => ({ publicKey: machinePublicKey, privateKey: machine.privateKey }),
    computerName: async () => 'DEV-LAPTOP',
  } as unknown as Identity
  const views: PairView[] = []
  const timers: { ms: number; fire: () => void; isCancelled: boolean }[] = []
  let scanned: (view: Extract<PairView, { step: 'scan' }>) => void = () => {}
  const scan = new Promise<Extract<PairView, { step: 'scan' }>>(resolve => { scanned = resolve })
  let coded: () => void = () => {}
  const code = new Promise<void>(resolve => { coded = resolve })
  const session = new PairingSession({
    relay, identity, appOrigin: 'https://app.example',
    show: async view => {
      views.push(view)
      if (view.step === 'scan') scanned(view)
      if (view.step === 'code') coded()
    },
    after: (ms, fire) => {
      const timer = { ms, fire, isCancelled: false }
      timers.push(timer)
      return () => { timer.isCancelled = true }
    },
    now: Date.now,
    onPaired: async () => {},
    forget: async () => {},
  })
  void session.start()
  const { url, expiresAt } = await scan
  const fragment = new URLSearchParams(url.split('#')[1])
  const ticket = { ticketId: fragment.get('ticketId') ?? '', secret: fragment.get('secret') ?? '' }
  const settle = async (count: number) => { for (let i = 0; i < 100 && timers.length < count; i++) await Promise.resolve() }
  await settle(2)
  expect(timers.map(t => t.ms === TICKET_CHECK_MS)).toEqual([false, true])

  // The relay restarted and lost it: opened again as it was. Then one that has it refuses, and nothing changes.
  timers[1]!.fire()
  await settle(3)
  isKept = true
  timers[2]!.fire()
  await settle(4)
  expect(opened).toEqual([[ticket.ticketId, expiresAt], [ticket.ticketId, expiresAt], [ticket.ticketId, expiresAt]])
  expect(views.map(v => v.step)).toEqual(['starting', 'scan'])

  // The hello came: the code shows, and the next check is cancelled and opens nothing if it fires all the same.
  hello(await sealWithTicket(ticket, { v: 1, kind: 'hello', devicePublicKey: phonePublicKey, label: 'Phone' }))
  await code
  expect(timers[3]!.isCancelled).toBe(true)
  timers[3]!.fire()
  await Promise.resolve()
  expect(opened.length).toBe(3)
  expect(timers.length).toBe(4)
  await session.cancel()
})
