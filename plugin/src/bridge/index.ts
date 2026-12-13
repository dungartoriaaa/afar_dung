import type { EngineInterface } from 'claude-code'

import type { Identity } from '../contracts/identity'
import { RelayError, type RelayClient } from '../contracts/relay'
import { httpRequest, relayBase } from './http'
import { pairingInterest } from './hub'
import { waitForHello } from './poll'
import { roomProvider } from './room'

export function createRelayClient($: EngineInterface, _identity: Identity, relayUrl: string): RelayClient {
  const base = relayBase(relayUrl)
  const request = httpRequest($, base)
  const load = roomProvider($, base, request)
  async function roomPost(route: string, body: object) {
    const auth = await load()
    await request('/v1/rooms/' + auth.room + route, { method: 'POST', body: JSON.stringify(body) }, auth)
  }
  return {
    base,
    async ensureRoom() {
      const { room } = await load()
      return { relay: base, room, computerId: 'computer' }
    },
    async openTicket(ticketId, expiresAt) {
      if (expiresAt <= Date.now()) throw new RelayError('ticket-expired')
      await roomPost('/tickets', { ticketId, expiresAt })
      await pairingInterest($, base, ticketId, expiresAt)
    },
    waitForHello: (ticket, signal) => waitForHello($, base, load, request, ticket, signal),
    async sendReply(ticket, sealed) {
      const auth = await load()
      await request('/v1/tickets/' + encodeURIComponent(ticket) + '/reply',
        { method: 'POST', body: JSON.stringify({ sealed }) }, auth)
    },
    registerDevice: (deviceId, deviceTokenHash) => roomPost('/devices', { deviceId, deviceTokenHash }),
    async revokeDevice(id) {
      const auth = await load()
      await request('/v1/rooms/' + auth.room + '/devices/' + encodeURIComponent(id), { method: 'DELETE' }, auth)
    },
  }
}
