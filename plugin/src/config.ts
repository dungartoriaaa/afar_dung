import type { EngineInterface } from 'claude-code'

import { relayBase } from './bridge/http'

export type AfarConfig = { relayUrl: string; appOrigin: string }

// The public relay and phone app (docs/deploy.md). The app's origin is
// permanent: each phone's keys live under it.
export const PUBLIC: AfarConfig = {
  relayUrl: 'https://afar-relay.afarhq.workers.dev',
  appOrigin: 'https://afar-app.afarhq.workers.dev',
}

const DEV: AfarConfig = {
  relayUrl: 'http://127.0.0.1:8787',
  appOrigin: 'http://127.0.0.1:5174',
}

/** Where `/afar relay` keeps the person's own relay; absent, the shared one. */
const SAVED_RELAY = 'relay.url'

/** The relay `/afar relay` saved, if any. */
export async function savedRelay($: EngineInterface): Promise<string | undefined> {
  try {
    const value = await $.store.get(SAVED_RELAY)
    return typeof value === 'string' && /^https?:\/\//.test(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** Set once the person chose a relay, the shared one included: the pane's first question is not asked again (own-relay/first.ts). */
const CHOSEN_RELAY = 'relay.chosen'

/** Saves the relay every session and the host use from now on; the shared one is saved as none. */
export async function saveRelay($: EngineInterface, relayUrl: string): Promise<void> {
  if (relayUrl === PUBLIC.relayUrl) await $.store.delete(SAVED_RELAY)
  else await $.store.set(SAVED_RELAY, relayUrl)
  await $.store.set(CHOSEN_RELAY, true)
}

/**
 * Forgets a choice of the shared relay, so /afar asks again before the first
 * pairing: the quick start (often a fallback from a setup that stopped) is no
 * reason to hide a way that now works here. A relay of the person's own stays.
 */
export async function forgetSharedChoice($: EngineInterface): Promise<void> {
  if ((await savedRelay($)) === undefined) await $.store.delete(CHOSEN_RELAY)
}

/** Whether a relay was ever chosen here: saved by saveRelay, or one of the person's own in use since before it kept the choice. */
export async function relayWasChosen($: EngineInterface): Promise<boolean> {
  try {
    return (await $.store.get(CHOSEN_RELAY)) === true || (await savedRelay($)) !== undefined
  } catch {
    return false
  }
}

export const isSharedRelay = (relayUrl: string) => relayUrl.replace(/\/+$/, '') === PUBLIC.relayUrl

/**
 * In this process, the relay `AFAR_RELAY_URL` names that the paired phones
 * are not on and have not moved to without the person's yes
 * (own-relay/follow.ts): this computer stays on the relay saved, where they
 * are. A move made in another process saves its relay, so it is followed here too.
 */
let held: string | undefined

export function holdRelay(named: string | undefined): void {
  held = named
}

/**
 * `AFAR_RELAY_URL` and `AFAR_APP_ORIGIN` win (testing a deploy, self-hosting),
 * unless the phones are held off the named relay (holdRelay); then the relay
 * `/afar relay` saved, then the public addresses.
 */
export async function loadConfig($: EngineInterface): Promise<AfarConfig> {
  const [named, appOrigin, saved] = await Promise.all([
    $.env.get('AFAR_RELAY_URL'),
    $.env.get('AFAR_APP_ORIGIN'),
    savedRelay($),
  ])
  const base = PUBLIC.relayUrl && PUBLIC.appOrigin ? PUBLIC : DEV
  const relayUrl = named && held !== undefined && relayBase(named) === held ? undefined : named
  return { relayUrl: relayUrl || saved || base.relayUrl, appOrigin: appOrigin || base.appOrigin }
}
