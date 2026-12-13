import type { EngineInterface } from 'claude-code'

import { features } from './features'

// The session's permission mode as Claude Code holds it at this moment. 2.1.335
// publishes it as the read-only state value `{ plugin: 'engine', key: 'mode' }`.
// Before it only classic hooks carry it (`permission_mode`), and a change made
// with Shift+Tab fires none, so the mode heard last can be stale.

/** `$.state.get` as 2.1.335 declares it for the engine's mode, so this compiles against any build's declarations. */
type EngineModeState = {
  get(ref: { plugin: 'engine'; key: 'mode' }): Promise<{ value: unknown; version: number }>
}

/** `$.state.get` as 2.1.335 declares it for the engine's MCP servers. */
type EngineServersState = {
  get(ref: { plugin: 'engine'; key: 'servers' }): Promise<{ value: unknown; version: number }>
}

/** The mode read from the engine where the build can tell, else `heard`, the mode hooks carried last. */
export async function currentMode($: EngineInterface, heard: string | undefined): Promise<string | undefined> {
  if (!(await features($)).engineMode) return heard
  // A host that serves none reads undefined: the hooks' mode is then all there is.
  return (await engineMode($)) ?? heard
}

/**
 * The mode as the engine's state says it, without asking the build first:
 * undefined where it serves none or refuses the read (a build before 2.1.335).
 */
export async function engineMode($: EngineInterface): Promise<string | undefined> {
  try {
    const { value } = await ($.state as unknown as EngineModeState).get({ plugin: 'engine', key: 'mode' })
    return typeof value === 'string' && value ? value : undefined
  } catch {
    return undefined
  }
}

/** Refuse Bypass when effective settings disable it or cannot be read. */
export async function isBypassTurnedOff($: EngineInterface): Promise<boolean> {
  try {
    const { permissions } = await $.settings.read() as { permissions?: { disableBypassPermissionsMode?: unknown } }
    return permissions?.disableBypassPermissionsMode === 'disable'
  } catch {
    return true
  }
}

/**
 * True where Claude Desktop hosts the session and its session tool's server is
 * connected (`DESKTOP_MODES`). Only on a build that reads the mode back
 * (2.1.335), so the phone is told the mode the engine holds after a switch,
 * never the tool's word for it.
 */
export async function hasDesktopModes($: EngineInterface, server: string): Promise<boolean> {
  if (!(await features($)).engineMode) return false
  try {
    const { value } = await ($.state as unknown as EngineServersState).get({ plugin: 'engine', key: 'servers' })
    return Array.isArray(value) && value.some(s => s?.name === server && s?.state === 'connected')
  } catch {
    return false
  }
}
