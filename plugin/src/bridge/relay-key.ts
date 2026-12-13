import type { EngineInterface } from 'claude-code'

import { relayBase } from './http'

// The access key a relay a team keeps to itself asks for to create a room
// (RELAY_ACCESS_KEY there, docs/deploy.md). It is kept in the store beside the
// room's own token, by the relay's address, and sent to that relay only, only
// when this computer creates a room there: never in a pairing link, a log line
// or the transcript. Pairing and every later call use the room's tokens.

const KEY = 'relay.key.'

/** Whether AFAR_RELAY_URL names `base`: its key then comes from AFAR_RELAY_KEY, and a refusal names that variable. */
export async function isEnvRelay($: EngineInterface, base: string): Promise<boolean> {
  try {
    const named = await $.env.get('AFAR_RELAY_URL')
    return !!named && relayBase(named) === base
  } catch {
    // A host that reads no environment names no relay.
    return false
  }
}

/**
 * The key for `base`: AFAR_RELAY_KEY when AFAR_RELAY_URL names that relay
 * (server setups pass it this way), else the one the person gave in
 * `/afar relay`. Never another relay's. One from the environment is kept too:
 * sessions the host opens start without it (launch/terminal.ts), so it never
 * sits where their Bash tool reads, and their Afar finds it here.
 */
export async function relayKey($: EngineInterface, base: string, keepEnvKey = true): Promise<string | undefined> {
  const kept = await $.store.get(KEY + base).catch(() => undefined)
  const keptKey = typeof kept === 'string' && kept ? kept : undefined
  if (await isEnvRelay($, base)) {
    const given = (await $.env.get('AFAR_RELAY_KEY'))?.trim()
    if (given) {
      if (keepEnvKey && given !== keptKey) await saveRelayKey($, base, given).catch(() => {})
      return given
    }
  }
  return keptKey
}

export async function saveRelayKey($: EngineInterface, base: string, key: string): Promise<void> {
  await $.store.set(KEY + base, key.trim())
}

/** After the relay refused it: the next `/afar relay` asks again. */
export async function forgetRelayKey($: EngineInterface, base: string): Promise<void> {
  await $.store.delete(KEY + base).catch(() => {})
}

/** The header a room creation carries it in. */
export const keyHeaders = (key: string | undefined): Record<string, string> => key ? { Authorization: 'Bearer ' + key } : {}

/** The one line a missing or refused key gets, asking for it again. */
export function keyAgainText(base: string, isEnv: boolean): string {
  const lead = `The relay at ${base} asks for its access key and did not get the right one.`
  return isEnv
    ? `${lead} Set AFAR_RELAY_KEY to it beside AFAR_RELAY_URL and start Claude Code again.`
    : `${lead} Type /afar relay, choose Other, type ${base}, then the key.`
}
