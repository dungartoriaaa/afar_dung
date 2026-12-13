import type { EngineInterface } from 'claude-code'

import { RelayError } from '../contracts/relay'
import { fetchCompat, type CompatHttpInit } from '../compat/http'
import { isPrivateHttp, isRelayAddress } from '../vendor/deps.js'

export type ComputerRoom = { room: string; token: string }
export type Request = (path: string, init?: CompatHttpInit, auth?: ComputerRoom) => Promise<Record<string, unknown>>
export class UnknownRecipient extends Error {}
/** The relay already holds this phone in the room: paired there, or moved there before. */
export class DeviceExists extends Error {}

/** A relay address as this computer uses it: https, or plain http on this computer or a private network (docs/private-network.md). */
export function relayBase(input: string): string {
  try {
    const url = new URL(input)
    // The rule reads the address as written: a URL parser turns odd IPv4 spellings into other addresses.
    if ((url.protocol === 'https:' || (url.protocol === 'http:' && isRelayAddress(input))) &&
        !url.username && !url.password && !url.hash && !url.search) return url.href.replace(/\/+$/, '')
  } catch { /* Do not include the configured URL in an error. */ }
  return ''
}

/** A relay on plain http on a private network, not this computer: only the app it serves itself can reach it. */
export const isPrivateHttpRelay = (base: string) => isPrivateHttp(base)

/** A relay on this computer by its own address: requests to it cost nothing and a held poll waits for free. */
export const isLoopbackRelay = (base: string) => /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(base)

/** own-relay/home.ts HERE_KEY: the relay this computer runs, `{ base, port }`, once it answers at its public address. */
export const HERE_RECORD = 'relay.here'

/**
 * Where this computer sends its own requests for `base`: the loopback port of
 * the relay it runs itself (docs/no-server.md), rather than out through
 * Tailscale Funnel and back; any other relay at its own address.
 */
export async function wireBase($: EngineInterface, base: string): Promise<string> {
  if (!base || isLoopbackRelay(base)) return base
  const here = await $.store.get(HERE_RECORD).catch(() => undefined) as { base?: unknown; port?: unknown } | undefined
  const isHere = typeof here?.base === 'string' && relayBase(here.base) === base && Number.isSafeInteger(here.port)
  return isHere ? 'http://127.0.0.1:' + String(here!.port) : base
}

/** `wire`: where a routed request goes, when the caller already read it (wireBase). */
function jsonRequest($: EngineInterface, base: string, routed: boolean) {
  return async (path: string, init: CompatHttpInit = {}, auth?: ComputerRoom, wire?: string): Promise<unknown> => {
    try {
      const headers: Record<string, string> = { ...init.headers }
      if (init.body !== undefined) headers['Content-Type'] = 'application/json'
      if (auth) {
        headers.Authorization = 'Bearer ' + auth.token
        headers['X-Afar-Id'] = 'computer'
      }
      const response = await fetchCompat($, (routed ? wire ?? await wireBase($, base) : base) + path, { ...init, headers, redirect: 'manual' })
      const data = JSON.parse(response.text)
      if (response.ok) return data
      // Deleting what the relay no longer has (a phone revoked before) is done.
      if (response.status === 404 && data?.error === 'not-found' && init.method === 'DELETE') return {}
      if (response.status === 404 && data?.error === 'unknown-recipient' && path.endsWith('/send')) {
        throw new UnknownRecipient()
      }
      if (response.status === 503 && data?.error === 'relay-busy') throw new RelayError('relay-busy')
      if (response.status === 401 && (data?.error === 'relay-key-required' || data?.error === 'relay-key-wrong')) {
        throw new RelayError('relay-key')
      }
      // Only a new room: the other 429s pass with the next try.
      if (response.status === 429 && data?.error === 'rate-limited' && path === '/v1/rooms') throw new RelayError('room-limit')
      if (response.status === 409 && data?.error === 'ticket-used') throw new RelayError('ticket-used')
      if (response.status === 409 && data?.error === 'ticket-cap') throw new RelayError('ticket-cap')
      if (response.status === 400 && data?.error === 'invalid-request' && /^\/v1\/rooms\/[^/]+\/tickets$/.test(path)) {
        throw new RelayError('ticket-refused')
      }
      if (response.status === 409 && data?.error === 'device-exists') throw new DeviceExists()
      if ((response.status === 410 && data?.error === 'ticket-expired') ||
          (response.status === 404 && data?.error === 'not-found' && path.startsWith('/v1/tickets/'))) {
        throw new RelayError('ticket-expired')
      }
    } catch (error) {
      if (error instanceof RelayError || error instanceof UnknownRecipient || error instanceof DeviceExists) throw error
    }
    throw new RelayError('relay-unreachable')
  }
}

/** `routed`: to a relay this computer runs, by its loopback port (wireBase). */
export function httpRequest($: EngineInterface, base: string, routed = false): Request {
  const request = jsonRequest($, base, routed)
  return async (path, init, auth) => {
    const data = await request(path, init, auth)
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>
    throw new RelayError('relay-unreachable')
  }
}

export function batchRequest($: EngineInterface, base: string, routed = false) {
  const request = jsonRequest($, base, routed)
  return async (room: ComputerRoom, envelopes: { seq: number }[], wire?: string) => {
    const receipts = await request('/v1/rooms/' + room.room + '/send',
      { method: 'POST', body: JSON.stringify(envelopes) }, room, wire)
    if (!Array.isArray(receipts) || receipts.length !== envelopes.length ||
        !receipts.every((r, i) => r?.t === 'stored' && r.from === 'computer' && r.seq === envelopes[i]!.seq &&
          Number.isSafeInteger(r.rseq) && r.rseq > 0)) throw new RelayError('relay-unreachable')
  }
}
