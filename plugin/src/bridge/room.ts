import type { EngineInterface } from 'claude-code'

import { RelayError } from '../contracts/relay'
import { b64urlEncode } from '../vendor/deps.js'
import type { ComputerRoom, Request } from './http'
import { forgetRelayKey, keyHeaders, relayKey } from './relay-key'
import { versionedStore } from '../compat/store'

/** Approval hooks can use a paired room without ever waiting on a creation lease. */
export async function existingRoom($: EngineInterface, base: string): Promise<ComputerRoom> {
  const room = await versionedStore($).get('relay.room.' + base) as ComputerRoom | undefined
  if (!room?.room || !room.token) throw new RelayError('relay-unreachable')
  return room
}

/** Reserve creation before the POST, since two Claude sessions share the store.
 * A crashed creator's reservation expires after the HTTP timeout. */
export function roomProvider($: EngineInterface, base: string, request: Request) {
  const key = 'relay.room.' + base
  let pending: Promise<ComputerRoom> | undefined

  async function load(): Promise<ComputerRoom> {
    if (!base) throw new RelayError('relay-unreachable')
    for (;;) {
      const held = await versionedStore($).get(key, { isVersioned: true })
      const state = held.value as ComputerRoom | { until: number } | undefined
      if (state && 'room' in state) return state
      if (state && state.until > Date.now()) {
        await $.clock.sleep(Math.min(200, state.until - Date.now()))
        continue
      }
      const lease = await versionedStore($).set(key, { until: Date.now() + 35_000 }, { ifVersion: held.version })
      if (!lease.isSet) continue
      try {
        const bytes = crypto.getRandomValues(new Uint8Array(32))
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
        // A relay a team keeps to itself takes its access key here, and only here.
        const { room } = await request('/v1/rooms', {
          method: 'POST', body: JSON.stringify({ computerTokenHash: b64urlEncode(hash) }),
          headers: keyHeaders(await relayKey($, base)),
        })
        if (typeof room !== 'string' || !/^[a-f0-9]{32}$/.test(room)) throw new RelayError('relay-unreachable')
        const credentials = { room, token: b64urlEncode(bytes) }
        if ((await versionedStore($).set(key, credentials, { ifVersion: lease.version })).isSet) return credentials
      } catch (error) {
        await versionedStore($).delete(key, { ifVersion: lease.version })
        if (error instanceof RelayError && error.code === 'relay-key') await forgetRelayKey($, base)
        throw error
      }
    }
  }

  return () => pending ??= load().catch(error => {
    pending = undefined
    throw error
  })
}
