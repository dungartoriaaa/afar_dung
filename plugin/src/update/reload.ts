import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import { BUILD_ID, installedBuild } from '../build'
import { hostKind } from '../launch/route'
import { noteOnComputer } from '../mirror/notices'
import { runningVersion } from './release'

// After an update every open session picks up the new code (docs/updating.md). The update notes the version it installed in `$.store`; each
// session looks every RELOAD_LOOK_MS, and one whose code was loaded before
// that note and runs another version asks Claude Code for /reload-plugins.
// Newer code put in the plugin folder by hand (a zip unpacked over it, a
// rebuild) has no note: a session whose code is not the folder's (build.ts)
// reloads for it too. Claude Code queues a command a plugin runs until the
// session is idle, so no turn is cut short. The reload loads the module
// again, its load time after the note, so it never reloads twice for one
// update; for the folder's code, `$.state` keeps which build it reloaded for.

export const RELOAD_KEY = 'update.reload'
export const RELOAD_LOOK_MS = 15_000
/** How long after an update the first session on the new code updates the relay here at once, as asked. */
export const RELAY_NOW_MS = 15 * 60_000

export type Reload = { version: string; at: number; id?: string }

/**
 * The folder's build this session last reloaded for. `$.state` outlives the
 * reload, so a reload that did not bring that code (a copy still under way, a
 * host that does not reload) is not asked for again: a later build, or a new
 * session, picks it up.
 */
const reloadedFor = atom({ plugin: 'afar', key: 'reloadedFor' } as const, '' as string)

/** When this module, so this session's Afar code, was loaded: a hot reload starts it over. */
const loadedAt = Date.now()
/** The updates this process already reloaded for, by id: once each. */
const asked = new Set<string>()

export async function markReload($: EngineInterface, version: string, now = Date.now()): Promise<void> {
  await $.store.set(RELOAD_KEY, { version, at: now, id: crypto.randomUUID() } satisfies Reload)
}

export async function lastReload($: EngineInterface): Promise<Reload | undefined> {
  const kept = await $.store.get(RELOAD_KEY).catch(() => undefined) as Reload | undefined
  return kept && typeof kept.at === 'number' && typeof kept.version === 'string' ? kept : undefined
}

/** Whether this session runs code from before the last update, so it should reload. */
export async function needsReload($: EngineInterface, loaded = loadedAt): Promise<boolean> {
  const reload = await lastReload($)
  if (!reload || reload.at < loaded) return false
  return (await runningVersion($)) !== reload.version
}

/** Whether this session loaded the code an update installed a moment ago, so the relay here follows at once. */
export async function isJustUpdated($: EngineInterface, now = Date.now(), loaded = loadedAt): Promise<boolean> {
  const reload = await lastReload($)
  if (!reload || reload.at > loaded || now - reload.at > RELAY_NOW_MS) return false
  return (await runningVersion($)) === reload.version
}

export const RELOAD_BY_HAND = 'Afar was updated on this computer. Type /reload-plugins here, or start this session again, to use it.'
export const RELOAD_BY_RESTART = 'Afar was updated on this computer. This session cannot reload it: start a new session, or quit and ' +
  'reopen Claude, to use it here.'
/**
 * Claude Code's answer where it will not reload here, in words rather than an
 * error: Claude Desktop on 2.1.345 says "/reload-plugins isn't available over a
 * remote connection in this session."
 */
const REFUSED = /\b(?:isn't|is not|not) available\b/i
/**
 * The Claude Code version whose Claude Desktop refused it: no session there on
 * that version asks again. Each refusal is a command and its answer in the
 * person's conversation, in every open session, for nothing.
 */
export const REFUSED_KEY = 'update.reloadRefused'

/** Claude Desktop's Claude Code version; undefined in any other host, where a refusal is that session's own. */
async function desktopVersion($: EngineInterface): Promise<string | undefined> {
  if ((await hostKind($)) !== 'desktop') return undefined
  return (await $.session.version()).version
}

/** The plugin folder's build where it is not this session's and this session has not reloaded for it yet. */
async function newerInFolder($: EngineInterface): Promise<string | undefined> {
  const installed = await installedBuild($)
  if (installed === undefined || installed === BUILD_ID) return undefined
  return (await read($, reloadedFor)) === installed ? undefined : installed
}

/**
 * Asks Claude Code for /reload-plugins once, when this session runs code from
 * before the last update, or other code than its plugin folder now holds.
 */
export async function reloadIfAsked($: EngineInterface): Promise<boolean> {
  const reload = await lastReload($).catch(() => undefined)
  const isMarked = reload !== undefined && await needsReload($).catch(() => false)
  const folder = await newerInFolder($).catch(() => undefined)
  const key = isMarked ? reload.id ?? String(reload.at) : folder ? 'build:' + folder : ''
  if (!key || asked.has(key)) return false
  asked.add(key)
  if (folder) await update($, reloadedFor, () => folder).catch(() => {})
  const desktop = await desktopVersion($).catch(() => undefined)
  if (desktop !== undefined && (await $.store.get(REFUSED_KEY).catch(() => undefined)) === desktop) {
    await noteOnComputer($, RELOAD_BY_RESTART)
    return true
  }
  let answer: { text?: string } | undefined
  try {
    answer = await $.command.run({ command: 'reload-plugins' })
  } catch {
    // A host without the command, or one that refuses it here: the person reloads.
    await noteOnComputer($, RELOAD_BY_HAND)
    return true
  }
  // Refused in words, as Claude Desktop does: only a new session or a restart loads the new code there. A session on
  // that code takes the phones' hub from this one at once (bridge/hub.ts), so phones get it as soon as one opens.
  if (typeof answer?.text === 'string' && REFUSED.test(answer.text)) {
    if (desktop !== undefined) await $.store.set(REFUSED_KEY, desktop).catch(() => {})
    await noteOnComputer($, RELOAD_BY_RESTART)
  }
  return true
}

/** Looks every RELOAD_LOOK_MS for an update, or code in the plugin folder, newer than this session's. */
export function watchReload($: EngineInterface): { cancel(): void } {
  return $.clock.every(RELOAD_LOOK_MS, () => void reloadIfAsked($).catch(() => {}))
}
