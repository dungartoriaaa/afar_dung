import type { EngineInterface } from 'claude-code'
import { fetchCompat } from '../compat/http'

// The native host's loopback API (docs/chrome-link.md, "Native host ↔ mod"):
// every request carries the host's bearer token and goes to 127.0.0.1 only.

/** Where one native host listens, from its discovery file. */
export type Endpoint = { port: number; token: string }

/** One event the extension raised, as the host numbers them. */
export type HostEvent = { n: number; event: string; data?: Record<string, unknown> }

/** A call the extension refused or the host could not make: `code` as the contract names it, or `unreachable`. */
export class HostError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

/** The default a call waits, and the most the host allows. */
const CALL_MS = 30_000
const CALL_MAX_MS = 60_000
/** `/v1/events` holds up to 25 s; a little more before giving up on it. */
const EVENTS_MS = 30_000
/** Time on top of a call's own wait for the host to answer. */
const SLACK_MS = 5_000

function url(endpoint: Endpoint, path: string): string {
  return `http://127.0.0.1:${endpoint.port}${path}`
}

function headers(endpoint: Endpoint): Record<string, string> {
  return { authorization: `Bearer ${endpoint.token}`, 'content-type': 'application/json' }
}

/** The JSON body of an answer, or a HostError saying why there is none. */
async function request($: EngineInterface, endpoint: Endpoint, path: string, init: { method?: string; body?: string; timeoutMs: number }): Promise<Record<string, unknown>> {
  let response
  try {
    response = await fetchCompat($, url(endpoint, path), { method: init.method ?? 'GET', headers: headers(endpoint),
      ...(init.body !== undefined && { body: init.body }), timeoutMs: init.timeoutMs })
  } catch (error) {
    throw new HostError('unreachable', `Chrome's helper did not answer (${error instanceof Error ? error.message : 'no answer'}).`)
  }
  if (response.status === 401) throw new HostError('unauthorized', "Chrome's helper refused Afar's token.")
  if (response.status === 413) throw new HostError('too-large', 'The call does not fit in one message to Chrome (1 MiB).')
  let body: unknown
  try {
    body = JSON.parse(response.text)
  } catch {
    throw new HostError('bad-answer', `Chrome's helper answered ${response.status} without JSON.`)
  }
  if (!body || typeof body !== 'object') throw new HostError('bad-answer', "Chrome's helper answered something Afar cannot read.")
  return body as Record<string, unknown>
}

/** `GET /v1/info`: who this host is, with a short wait. */
export async function hostInfo($: EngineInterface, endpoint: Endpoint, timeoutMs: number): Promise<Record<string, unknown>> {
  return request($, endpoint, '/v1/info', { timeoutMs })
}

/** `POST /v1/call`: one method of the extension; its result, or a HostError with the extension's code. */
export async function callHost($: EngineInterface, endpoint: Endpoint, method: string, params: Record<string, unknown>, timeoutMs = CALL_MS): Promise<unknown> {
  const wait = Math.min(timeoutMs, CALL_MAX_MS)
  const body = await request($, endpoint, '/v1/call', {
    method: 'POST', body: JSON.stringify({ method, params, timeoutMs: wait }), timeoutMs: wait + SLACK_MS,
  })
  const error = body.error as { code?: unknown; message?: unknown } | undefined
  if (error) {
    const code = typeof error.code === 'string' ? error.code : 'failed'
    throw new HostError(code, typeof error.message === 'string' && error.message ? error.message : code)
  }
  return body.result
}

/** `GET /v1/events?after=n`: held by the host until something happens or 25 s pass. */
export async function hostEvents($: EngineInterface, endpoint: Endpoint, after: number): Promise<{ events: HostEvent[]; next: number }> {
  const body = await request($, endpoint, `/v1/events?after=${after}`, { timeoutMs: EVENTS_MS })
  const events = Array.isArray(body.events) ? body.events.filter(isEvent) : []
  const next = typeof body.next === 'number' ? body.next : events.reduce((n, e) => Math.max(n, e.n), after)
  return { events, next }
}

function isEvent(value: unknown): value is HostEvent {
  const e = value as HostEvent
  return !!e && typeof e.n === 'number' && typeof e.event === 'string'
}
