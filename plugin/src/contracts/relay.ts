// The relay as the mod sees it. The logic worker implements this over the
// helper's socket or the relay's send and poll routes (task T05); pairing and
// the UI depend only on this interface.

export type RoomCredentials = {
  relay: string
  room: string
  computerId: string
}

/**
 * Failures the UI tells apart; anything else is reported as unreachable.
 * `relay-key`: the relay asks for its access key to create a room, and got none or a wrong one.
 * `room-limit`: this network made as many new rooms as the relay lets one address make in an hour.
 * `ticket-cap`: the room already holds as many open pairing tickets as the relay takes (3).
 * `ticket-refused`: the relay refused a ticket as asked, as one from before pairing links refuses a 10-minute one.
 */
export type RelayErrorCode = 'relay-busy' | 'relay-unreachable' | 'ticket-expired' | 'ticket-used' | 'relay-key' | 'room-limit' |
  'ticket-cap' | 'ticket-refused'

export class RelayError extends Error {
  constructor(readonly code: RelayErrorCode) {
    super(code)
  }
}

export interface RelayClient {
  /** The relay's address, as relayBase() gives it. */
  readonly base: string
  /** The room for this computer, created on first use and remembered after. */
  ensureRoom(): Promise<RoomCredentials>
  /** Opens a pairing mailbox for a ticket until `expiresAt` (epoch ms). */
  openTicket(ticketId: string, expiresAt: number): Promise<void>
  /**
   * Resolves with the phone's sealed hello for this ticket, or `undefined`
   * when the signal aborts first. Delivered through the room's queue.
   */
  waitForHello(ticketId: string, signal: AbortSignal): Promise<string | undefined>
  /** The computer's sealed answer, read once by the phone. */
  sendReply(ticketId: string, sealed: string): Promise<void>
  /** Lets an approved phone into the room with the hash of its token. */
  registerDevice(deviceId: string, deviceTokenHash: string): Promise<void>
  revokeDevice(deviceId: string): Promise<void>
}
