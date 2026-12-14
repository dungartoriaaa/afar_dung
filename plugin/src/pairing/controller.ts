import {
  b64urlDecode,
  b64urlEncode,
  createTicket,
  derivePairing,
  openWithTicket,
  parseHello,
  sealWelcome,
  ticketToUrl,
  type PairKey,
  type Ticket,
  type Welcome,
} from '../vendor/deps.js'

import type { PairFailure, PairView } from '../../types'
import type { Identity, PrivateKeyRef } from '../contracts/identity'
import { RelayError, type RelayClient } from '../contracts/relay'

const MAX_TRIES = 3
/** A pairing link (docs/server.md) lasts 10 minutes: long enough to send over a chat and open it. */
export const LINK_TTL_MS = 600_000
/** What a relay from before links takes at most (its clock allowance aside). */
const OLD_RELAY_TTL_MS = 240_000
/**
 * How often a code waiting for its hello opens its ticket again. A relay on
 * afar-core keeps tickets in memory only, so one that restarted lost it and the
 * QR on screen would be refused; opened again under the same id, the same QR
 * works. A relay that still has it says so (ticket-exists), which costs nothing.
 */
export const TICKET_CHECK_MS = 20_000

export type PairingDeps = {
  relay: RelayClient
  identity: Identity
  /** The phone app's origin, such as "https://app.example.dev". */
  appOrigin: string
  show: (view: PairView) => Promise<void>
  /** Runs `fn` after `ms`; returns a cancel. Mods have no setTimeout, so this is `$.clock.after`. */
  after: (ms: number, fn: () => void) => () => void
  /** The time now, in epoch milliseconds. */
  now: () => number
  onPaired: (phone: { deviceId: string; label: string }) => Promise<void>
  /** The session showing the QR: the phone opens it once paired. */
  session?: () => Promise<string | undefined>
  /** Takes back a phone approved here whose welcome never reached it: off this computer, then off the relay. */
  forget: (deviceId: string) => Promise<void>
  /**
   * A pairing link instead of a QR: it lasts LINK_TTL_MS and the first browser
   * that says hello is let in without a code, since the link itself is the
   * secret, sent over the person's own private channel. Still single use.
   */
  byLink?: true
}

type Pending = {
  ticket: Ticket
  label: string
  devicePublicKey: string
  confirmCode: string
  /** Seals the welcome: only the phone that said hello can derive it, not whoever saw the QR. */
  pairKey: PairKey
  triesLeft: number
}

/**
 * One pairing ticket from QR to an approved phone. The person types the code
 * the phone shows, so a QR photographed from a screen share is useless alone.
 */
export class PairingSession {
  private readonly abort = new AbortController()
  private pending: Pending | undefined
  private isOver = false
  private stopTimer = () => {}
  private stopCheck = () => {}

  constructor(private readonly deps: PairingDeps) {}

  async start(): Promise<void> {
    const { relay, identity, appOrigin, show } = this.deps
    await show({ step: 'starting' })
    try {
      const [keys, room, computer] = await Promise.all([
        identity.machineKeys(),
        relay.ensureRoom(),
        identity.computerName(),
      ])
      const ticket = await this.openTicket(room, keys.publicKey)
      await show({
        step: 'scan',
        url: pairingUrl(appOrigin, ticket, keys.publicKey, computer, this.deps.byLink === true),
        expiresAt: ticket.expiresAt,
        computer,
        fingerprint: ticket.fp,
      })
      await this.awaitHello(ticket, keys.privateKey, keys.publicKey)
    } catch (error) {
      await this.fail(failureOf(error))
    }
  }

  /** Checks the code typed on the computer. */
  async submit(typed: string): Promise<void> {
    const pending = this.pending
    if (!pending || this.isOver) return
    // The relay drops the ticket at the same moment, so the welcome could not go out.
    if (this.deps.now() >= pending.ticket.expiresAt) {
      await this.fail('expired')
      return
    }
    if (sameCode(typed.replace(/\s/g, ''), pending.confirmCode)) {
      await this.approve(pending)
      return
    }
    pending.triesLeft -= 1
    if (pending.triesLeft <= 0) {
      await this.fail('cancelled')
      return
    }
    await this.deps.show({
      step: 'code',
      phone: pending.label,
      expiresAt: pending.ticket.expiresAt,
      triesLeft: pending.triesLeft,
      isWrong: true,
    })
  }

  async cancel(): Promise<void> {
    await this.fail('cancelled')
  }

  /**
   * A ticket open on the relay. A link asks for 10 minutes; a relay from
   * before links refuses that, and gets a ticket as long as it takes instead.
   */
  private async openTicket(room: { relay: string; room: string }, machinePublicKey: string): Promise<Ticket> {
    const open = async (ttlMs?: number) => {
      const ticket = await createTicket({ relay: room.relay, room: room.room, machinePublicKey, ...(ttlMs && { ttlMs }) })
      await this.deps.relay.openTicket(ticket.ticketId, ticket.expiresAt)
      return ticket
    }
    if (!this.deps.byLink) return open()
    try {
      return await open(LINK_TTL_MS)
    } catch (error) {
      // Only that refusal: a full room, a busy relay or a lost connection says so as it is.
      if (!(error instanceof RelayError && error.code === 'ticket-refused')) throw error
      return open(OLD_RELAY_TTL_MS)
    }
  }

  private async awaitHello(ticket: Ticket, privateKey: PrivateKeyRef, publicKey: string) {
    // One timer for the whole ticket: the scan step and the code step end together.
    this.stopTimer = this.deps.after(Math.max(0, ticket.expiresAt - this.deps.now()), () => {
      void this.fail('expired').catch(() => {})
    })
    this.keepTicket(ticket)
    const sealed = await this.deps.relay.waitForHello(ticket.ticketId, this.abort.signal).finally(() => this.stopCheck())
    if (this.isOver) return
    if (sealed === undefined) throw new RelayError('ticket-expired')

    const hello = parseHello(await openWithTicket(ticket, sealed))
    if (!hello) throw new RelayError('ticket-used')
    const { key: pairKey, confirmCode } = await derivePairing({
      ownPrivateKey: privateKey,
      ownPublicKey: publicKey,
      peerPublicKey: hello.devicePublicKey,
      role: 'computer',
      ticketId: ticket.ticketId,
      ticketSecret: ticket.secret,
    })
    // Expired or cancelled while the key was derived: the failed step stays.
    if (this.isOver) return
    this.pending = {
      ticket,
      label: hello.label,
      devicePublicKey: hello.devicePublicKey,
      confirmCode,
      pairKey,
      triesLeft: MAX_TRIES,
    }
    // The link was the secret: its first hello is let in, and the ticket ends with it. Never one past
    // the link's time by this computer's clock, whatever the relay's says.
    if (this.deps.byLink) {
      if (this.deps.now() >= ticket.expiresAt) {
        await this.fail('expired')
        return
      }
      await this.approve(this.pending)
      return
    }
    await this.deps.show({
      step: 'code',
      phone: hello.label,
      expiresAt: ticket.expiresAt,
      triesLeft: MAX_TRIES,
      isWrong: false,
    })
  }

  /** Opens the ticket again every TICKET_CHECK_MS until the hello comes: any refusal (it is still open) changes nothing. */
  private keepTicket(ticket: Ticket) {
    let isOn = true
    let cancel = () => {}
    const next = () => {
      cancel = this.deps.after(TICKET_CHECK_MS, () => {
        if (!isOn || this.deps.now() >= ticket.expiresAt) return
        void this.deps.relay.openTicket(ticket.ticketId, ticket.expiresAt).catch(() => {}).finally(() => { if (isOn) next() })
      })
    }
    next()
    this.stopCheck = () => {
      isOn = false
      cancel()
    }
  }

  private async approve(pending: Pending) {
    const { show, onPaired, forget } = this.deps
    this.isOver = true
    this.stopTimer()
    const deviceId = randomId(16)
    try {
      await this.admit(pending, deviceId)
    } catch (error) {
      // A phone that never got its welcome cannot connect: leave no trace of it.
      await forget(deviceId).catch(() => {})
      await show({ step: 'failed', reason: failureOf(error) })
      return
    }
    await show({ step: 'done', phone: pending.label })
    await onPaired({ deviceId, label: pending.label })
  }

  /** Lets the phone into the room and this computer, then sends it its welcome. */
  private async admit(pending: Pending, deviceId: string) {
    const { relay, identity } = this.deps
    const deviceToken = randomId(32)
    await relay.registerDevice(deviceId, await tokenHash(deviceToken))
    await identity.addDevice({
      deviceId,
      label: pending.label,
      publicKey: pending.devicePublicKey,
      addedAt: this.deps.now(),
      ticketId: pending.ticket.ticketId,
      ticketSecret: pending.ticket.secret,
      ...(this.deps.byLink && { byLink: true as const }),
    })
    const computer = await identity.computerName()
    const session = await this.deps.session?.().catch(() => undefined)
    const welcome: Welcome = {
      v: 1,
      kind: 'welcome',
      deviceId,
      deviceToken,
      computer,
      ...(session && { session }),
    }
    await relay.sendReply(pending.ticket.ticketId, await sealWelcome(pending.pairKey, pending.ticket.ticketId, welcome))
  }

  private async fail(reason: PairFailure) {
    if (this.isOver) return
    this.isOver = true
    this.stopTimer()
    this.stopCheck()
    this.abort.abort()
    await this.deps.show({ step: 'failed', reason })
  }
}

/**
 * The QR link. Beside the ticket it carries the machine's public key, which the
 * phone checks against the ticket's fingerprint before it says hello, and the
 * computer's name for display. All of it stays in the fragment, never sent.
 * `by=link` tells the app no code follows; only the computer decides that.
 */
function pairingUrl(appOrigin: string, ticket: Ticket, machinePublicKey: string, computer: string, byLink: boolean): string {
  const extra = new URLSearchParams({ mk: machinePublicKey, cn: computer, ...(byLink && { by: 'link' }) })
  return `${ticketToUrl(appOrigin, ticket)}&${extra.toString()}`
}

function failureOf(error: unknown): PairFailure {
  if (error instanceof RelayError) {
    if (error.code === 'relay-busy') return 'relay-busy'
    if (error.code === 'relay-key') return 'relay-key'
    if (error.code === 'room-limit') return 'room-limit'
    if (error.code === 'ticket-expired') return 'expired'
    if (error.code === 'ticket-used') return 'cancelled'
    if (error.code === 'ticket-cap') return 'ticket-cap'
  }
  return 'relay-unreachable'
}

/** Compares in time independent of where the first difference is. */
function sameCode(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function randomId(bytes: number): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)))
}

/** The relay stores SHA-256 over the token's 32 decoded bytes, base64url encoded. */
async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', b64urlDecode(token))
  return b64urlEncode(new Uint8Array(digest))
}
