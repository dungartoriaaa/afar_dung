import type { EngineInterface } from 'claude-code'

import { versionedStore } from '../compat/store'
import { noteOnComputer } from '../mirror/notices'
import { newerRelease, outcomeText, updateAfar, type Outcome } from './apply'
import { installKind, SWITCH_HOW, SWITCH_LINE } from './install'
import { CHECK_EVERY_MS, isNewer, lastRelease, LOOK_AGAIN_MS, NEVER_LOOK, runningVersion } from './release'
import { lastReload, reloadIfAsked } from './reload'

// What the person sees of Afar's updates (docs/updating.md): one line
// on the computer the first time a session learns of a newer release, a short
// line on /afar while one waits, an Update offer on the phones for a computer
// that updates itself, and `/afar update` or the phone's Update to do it.

/** The newest version already told on this computer, so each release is said once. */
export const TOLD_KEY = 'update.told'
/** Set once the folder-install line was said: it is said once per computer. */
export const SWITCH_TOLD_KEY = 'update.switchTold'

export type Offer = { running: string; latest: string }

const updateLine = (offer: Offer) =>
  `Afar ${offer.latest} is out; this session runs ${offer.running}. Type /afar update to update it on this computer. ` +
  'Pairings, sessions and settings stay.'

/** The offer the phones are sent with the session list, as last looked at by this process. */
let offer: Offer | undefined

export function offerNow(): Offer | undefined {
  return offer
}

/**
 * Looks at what is released, past `gapMs` since the last look, and keeps the
 * phones' offer: only for an install that updates itself, and not once an
 * update to that version is done and the sessions reload.
 */
export async function refreshOffer($: EngineInterface, gapMs?: number): Promise<Offer | undefined> {
  const [newer, install, reload] = await Promise.all([newerRelease($, gapMs), installKind($), lastReload($)])
  offer = newer && install.kind === 'github' && reload?.version !== newer.latest ? newer : undefined
  return offer
}

/** The offer as known, with no request: for a phone's ping. */
export function knownOffer($: EngineInterface): Promise<Offer | undefined> {
  return refreshOffer($, NEVER_LOOK)
}

/** How often a long-running session or the host looks whether a day has passed since the last look. */
export const WATCH_MS = CHECK_EVERY_MS / 4

/**
 * The daily look kept up while this process runs, so the phones' offer follows
 * a release with no session started; `isFirstNow` looks at once too (tellOnce does where a person is).
 */
export function watchReleases($: EngineInterface, isFirstNow = true): { cancel(): void } {
  if (isFirstNow) void refreshOffer($).catch(() => {})
  return $.clock.every(WATCH_MS, () => void refreshOffer($).catch(() => {}))
}

async function claimNotice($: EngineInterface, key: string, value: string | true): Promise<boolean> {
  const store = versionedStore($)
  const held = await store.get(key, { isVersioned: true })
  return held.value !== value && (await store.set(key, value, { ifVersion: held.version })).isSet
}

/** At a session's start, in the background: the daily look, and the release said once on this computer. */
export async function tellOnce($: EngineInterface): Promise<void> {
  const found = await refreshOffer($)
  if (!found || !(await claimNotice($, TOLD_KEY, found.latest))) return
  await noteOnComputer($, updateLine(found))
}

/**
 * The line /afar adds, after a fresh look: the release waiting, or for a
 * folder or zip install, once, how to move to the GitHub marketplace, said
 * only once GitHub serves Afar (a private repository says nothing).
 */
export async function afarLine($: EngineInterface): Promise<string | undefined> {
  const install = await installKind($)
  if (install.kind === 'github') {
    const found = await refreshOffer($, LOOK_AGAIN_MS)
    return found ? updateLine(found) : undefined
  }
  if (install.kind !== 'folder' || (await $.store.get(SWITCH_TOLD_KEY)) === true) return undefined
  await newerRelease($, LOOK_AGAIN_MS)
  if (!(await lastRelease($))?.latest) return undefined
  return (await claimNotice($, SWITCH_TOLD_KEY, true)) ? SWITCH_LINE : undefined
}

/** `/afar update`: the update, then this session's own reload once the command has answered. */
export async function updateCommand($: EngineInterface): Promise<string> {
  const outcome = await updateAfar($)
  if (outcome.step === 'reloading') {
    offer = undefined
    $.clock.after(1000, () => void reloadIfAsked($).catch(() => {}))
  }
  return outcomeText(outcome)
}

export type UpdatingMessage = { v: 1; type: 'afar.updating'; requestId: string; step: string; reason?: string; version?: string }

/** The phone's word for an outcome (`afar.updating`). */
export function updatingMessage(requestId: string, outcome: Outcome): UpdatingMessage {
  if (outcome.step === 'reloading') return { v: 1, type: 'afar.updating', requestId, step: 'reloading', version: outcome.version }
  if (outcome.step === 'current') return { v: 1, type: 'afar.updating', requestId, step: 'current', ...(outcome.version && { version: outcome.version }) }
  return { v: 1, type: 'afar.updating', requestId, step: 'failed', reason: outcome.reason }
}

/**
 * A phone's Update (`afar.update`), confirmed there: said on the computer,
 * `updating` at once, then how it went; on success this session reloads too.
 */
export async function updateFromPhone($: EngineInterface, requestId: string, phone: string,
  send: (m: UpdatingMessage) => void): Promise<void> {
  const target = offer?.latest
  send({ v: 1, type: 'afar.updating', requestId, step: 'updating', ...(target && { version: target }) })
  await noteOnComputer($, `updating Afar${target ? ' to ' + target : ''}, as asked on ${phone}`)
  const outcome = await updateAfar($).catch((): Outcome => ({ step: 'failed', reason: 'failed' }))
  send(updatingMessage(requestId, outcome))
  await noteOnComputer($, outcomeText(outcome))
  if (outcome.step === 'reloading') {
    offer = undefined
    $.clock.after(1000, () => void reloadIfAsked($).catch(() => {}))
  }
}

/** /afar doctor's line: the version this session runs, how it was installed, and a newer one as last looked at (no request). */
export async function versionCheck($: EngineInterface): Promise<{ name: string; level: 'ok' | 'note'; text: string }> {
  const [running, install, known] = await Promise.all([runningVersion($), installKind($), lastRelease($)])
  const version = running ? `Afar ${running}` : 'this Afar'
  if (install.kind === 'folder') {
    return { name: 'Version', level: 'note', text: `${version}, installed from a folder or a zip, so it does not update itself. ${SWITCH_HOW}` }
  }
  if (install.kind !== 'github') return { name: 'Version', level: 'ok', text: `${version}.` }
  if (known?.latest && isNewer(known.latest, running)) {
    return { name: 'Version', level: 'note', text: `${version} from GitHub; ${known.latest} is out. Type /afar update to update it on this computer.` }
  }
  return { name: 'Version', level: 'ok', text: `${version} from GitHub${known?.latest ? ', the newest released' : ''}.` }
}
