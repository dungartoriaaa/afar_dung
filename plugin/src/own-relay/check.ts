import type { EngineInterface } from 'claude-code'

import { isPrivateHttpRelay, relayBase } from '../bridge/http'
import { fetchCompat } from '../compat/http'
import { phoneOrigins, rootOrigin } from './app-origin'

/** What an address that is not a relay's says, here and in flow.ts. */
export const ADDRESS_PROBLEM = 'A relay address starts with https://, such as https://relay.example.com, ' +
  'or with http:// on a private network, such as http://10.0.0.5:8080 (docs/private-network.md).'

/** How a relay on plain http gets the app: the helper's relay carries it. */
const PRIVATE_APP = 'Run it with afar-core relay serve, which serves the app on its own address.'

/** `isKeyNeeded`: the relay asks for its access key to create a room (its /v1/info `keyRequired`). */
export type RelayCheck = ({ base: string } | { problem: string }) & { isKeyNeeded?: boolean }

type RelayInfo = { afar?: unknown; origins?: unknown; app?: unknown; keyRequired?: unknown }

/** A public read: no room token or access key goes with it. */
export async function relayInfo($: EngineInterface, base: string, timeoutMs: number): Promise<RelayInfo | undefined> {
  try {
    const response = await fetchCompat($, base + '/v1/info', { timeoutMs, redirect: 'manual' })
    const info = response.ok ? JSON.parse(response.text) as RelayInfo : undefined
    return info?.afar === 1 ? info : undefined
  } catch { return undefined }
}

/**
 * Whether `input` is an Afar relay this computer's phones can use: it answers
 * `GET /v1/info` as one, and lets in every app origin they may use (the
 * configured app, and the own relays' addresses phones were paired from,
 * app-origin.ts), its own address aside when it serves the app itself.
 * Phones move only to a relay that passed this.
 */
export async function checkRelay($: EngineInterface, input: string, appOrigin: string): Promise<RelayCheck> {
  const base = relayBase(input.trim())
  if (!base) return { problem: ADDRESS_PROBLEM }
  const info = await relayInfo($, base, 10_000)
  if (!info) {
    return { problem: `No Afar relay answers at ${base}. Check the address, and that the relay runs a release with /v1/info.` }
  }
  const key = typeof info.keyRequired === 'boolean' ? { isKeyNeeded: info.keyRequired } : {}
  const listed: unknown[] = Array.isArray(info.origins) ? info.origins : []
  const own = typeof info.app === 'object' && info.app !== null ? rootOrigin(base) : undefined
  if (isPrivateHttpRelay(base)) {
    // No other app can reach it (app-origin.ts, pairingOrigin): it must serve its own, at the root of its address.
    if (!own) return { ...key, problem: `The relay at ${base} is on plain http, so phones can only use the app it serves itself, and it serves none. ${PRIVATE_APP}` }
    return { base, ...key }
  }
  const needed = (await phoneOrigins($, appOrigin)).filter(origin => origin !== own)
  if (needed.some(origin => !listed.includes(origin))) {
    return { ...key, problem: `The relay at ${base} does not let the phone app in. Set ALLOWED_APP_ORIGINS to ${needed.join(',')} there and try again.` }
  }
  return { base, ...key }
}
