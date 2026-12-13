import type { EngineInterface } from 'claude-code'

import { isPrivateHttpRelay, relayBase } from '../bridge/http'
import { fetchCompat } from '../compat/http'
import { isSharedRelay, type AfarConfig } from '../config'

// The phone app on a relay of the person's own (docs/architecture.md, "The app
// on a relay of your own"): a relay whose /v1/info names an `app` serves the
// same web build on its own address, so the pairing QR opens it there and
// nothing depends on Afar's hosted app. Each phone's keys live under the
// origin it was paired from, so this computer keeps the own origins it paired
// phones from: a relay they move to later must let those phones in too.

/** Own app origins phones were paired from here, beside the configured app. */
const PAIRED_FROM = 'app.origins'
/** A relay of the person's own answers at once; the shared one is never asked. */
const INFO_MS = 5000

const isObject = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value)

function isOrigin(value: unknown): value is string {
  try {
    return typeof value === 'string' && /^https?:$/.test(new URL(value).protocol) && new URL(value).origin === value
  } catch {
    return false
  }
}

/**
 * The relay's origin when it sits at the root of it: the app's files are at
 * absolute paths, so a relay behind a proxy under a path cannot serve it there.
 */
export function rootOrigin(base: string): string | undefined {
  try {
    const origin = new URL(base).origin
    return origin === base ? origin : undefined
  } catch {
    return undefined
  }
}

/** The relay's own origin when its /v1/info says it serves the phone app, else undefined. */
export async function servedApp($: EngineInterface, relayUrl: string): Promise<string | undefined> {
  const base = relayBase(relayUrl)
  if (!base) return undefined
  try {
    const response = await fetchCompat($, base + '/v1/info', { timeoutMs: INFO_MS, redirect: 'manual' })
    if (!response.ok) return undefined
    const info = JSON.parse(response.text) as { afar?: unknown; app?: unknown }
    return info.afar === 1 && isObject(info.app) ? rootOrigin(base) : undefined
  } catch {
    return undefined
  }
}

/**
 * The origin the pairing QR opens: the relay's own when it is on plain http on
 * a private network, else `AFAR_APP_ORIGIN` when it is set (testing a
 * deploy), the relay's own when it serves the app, else the configured app
 * (Afar's hosted one). The shared relay serves no app and is not asked: each
 * request there counts against everyone's day.
 */
export async function pairingOrigin($: EngineInterface, config: AfarConfig): Promise<string> {
  // A browser lets no https page reach a plain-http relay, and the app's own
  // policy lets a plain-http page reach no other plain-http address: only the
  // app on the relay's own address works there (docs/private-network.md).
  const base = relayBase(config.relayUrl)
  if (isPrivateHttpRelay(base)) return new URL(base).origin
  if (isSharedRelay(config.relayUrl) || (await $.env.get('AFAR_APP_ORIGIN'))) return config.appOrigin
  return (await servedApp($, config.relayUrl)) ?? config.appOrigin
}

/** Keeps an own origin a phone was just paired from; the configured app needs no keeping. */
export async function rememberPairedFrom($: EngineInterface, origin: string, appOrigin: string): Promise<void> {
  if (origin === appOrigin || !isOrigin(origin)) return
  const kept = await pairedFrom($)
  if (!kept.includes(origin)) await $.store.set(PAIRED_FROM, [...kept, origin])
}

async function pairedFrom($: EngineInterface): Promise<string[]> {
  try {
    const kept = await $.store.get(PAIRED_FROM)
    return Array.isArray(kept) ? kept.filter(isOrigin) : []
  } catch {
    return []
  }
}

/** Every app origin this computer's phones may use: the configured app, then each own origin phones were paired from. */
export async function phoneOrigins($: EngineInterface, appOrigin: string): Promise<string[]> {
  return [...new Set([appOrigin, ...(await pairedFrom($))])]
}
