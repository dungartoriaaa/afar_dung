// One Claude Code process of pair-delay.ts and pair-paths.ts: bundled once per
// process, so each copy keeps module state of its own (the hub's reader marks,
// the pairing readers) as two processes do, while their fake `$` share one store.
import { createIdentity } from '../src/identity/index'
import { revokePhones } from '../src/devices/revoke'
import { mirrorSession } from '../src/mirror/session'
import { PairingSession } from '../src/pairing/controller'
import { createRelayClient } from '../src/bridge/index'
import type { PairView } from '../types'

export function computerProcess($: any, url: string, sessionId: string, status: 'working' | 'idle') {
  const identity = createIdentity($)
  const session = mirrorSession($, identity, url, { sessionId, title: sessionId, folder: '~/code/app', surface: 'cli', status } as any)
  const relay = () => createRelayClient($, identity, url)
  return {
    start: () => session.start(),
    close: () => session.close(),
    /** A pairing as the Pair tab starts one (register.tsx pairingDeps); `shown` hears each step, `paired` the phone let in. */
    pair(shown: (view: PairView) => void, paired?: (phone: { deviceId: string; label: string }) => void) {
      const pairing = new PairingSession({
        relay: relay(), identity, appOrigin: 'http://127.0.0.1:5174',
        show: async view => shown(view),
        after: (ms, fn) => { const timer = $.clock.after(ms, fn); return () => timer.cancel() },
        now: Date.now,
        onPaired: async phone => paired?.(phone),
        forget: async deviceId => { await revokePhones($, identity, relay(), [deviceId]) },
      })
      void pairing.start()
      return pairing
    },
    /** The Devices tab's Revoke. */
    unpair: (deviceId: string) => revokePhones($, identity, relay(), [deviceId]),
    devices: () => identity.devices(),
  }
}
