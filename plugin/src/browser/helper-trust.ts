import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { HelperAsk } from '../../types'
import { afarLines } from '../log-lines'
import { askAnywhere } from '../mirror/asks'
import { fileSha256, MAX_NAMED_BYTES, type Helper } from './core-download'
import { namedHelper } from './folders'

// A Chrome helper AFAR_CORE_BIN names (docs/chrome-link.md, "Distribution"):
// no release pin checks it, and a project's settings can put the variable in Claude
// Code's environment, so a cloned repository could otherwise have Afar run
// its own program. The person's yes pins both the path and its bytes on this
// computer. Nothing that runs by itself asks or blocks: until the current
// build is accepted, the hubs use the pinned helper or the
// relay alone (bridge/socket.ts), and the Afar pane shows a row with Use it
// and No, /afar doctor says why, and one transcript line says so.
// /afar chrome connect asks, as the person typed it.

export const USE_IT = 'Use it'
/** The path the person said yes to, with the file's SHA-256 then, which /afar doctor shows. */
export const ACCEPTED_KEY = 'chrome.helperAccepted'
/** The path they said no to: the pane does not ask about it again. */
export const DECLINED_KEY = 'chrome.helperDeclined'

/** The pane's row for a named helper not accepted yet. */
export const helperAsk = atom({ plugin: 'afar', key: 'helperAsk' } as const, {} as HelperAsk, { shape: 'helper-ask-1' })

type Kept = { path: string; sha256?: string }
type NamedState = Kept & { accepted?: Kept; isDeclined: boolean; changed: boolean }

/** The helper AFAR_CORE_BIN names and what the person said about its path; undefined when none is named. */
export async function namedHelperState($: EngineInterface): Promise<NamedState | undefined> {
  const path = await namedHelper($)
  if (!path) return undefined
  const [accepted, declined, sha256] = await Promise.all([
    kept($, ACCEPTED_KEY), kept($, DECLINED_KEY), fileSha256($, path, MAX_NAMED_BYTES).catch(() => undefined),
  ])
  const matches = !!sha256 && accepted?.path === path && accepted.sha256 === sha256
  return { path, sha256, ...(matches && { accepted }), isDeclined: declined?.path === path,
    changed: accepted?.path === path && !!accepted.sha256 && !matches }
}

/** True when no helper is named, or its path is accepted: what runs by itself checks this, and never asks. */
export async function isAcceptedHelper($: EngineInterface): Promise<boolean> {
  const state = await namedHelperState($)
  return !state || state.accepted !== undefined
}

/** Said where Afar would start the helper AFAR_CORE_BIN names by itself and has no yes to its path. */
export const NOT_ACCEPTED = 'the afar-core AFAR_CORE_BIN names is not accepted on this computer, so Afar does not run it; ' +
  'press Use it in the Afar pane (/afar) or run /afar chrome connect'

/**
 * For /afar chrome connect and browser_connect, which the person asked for:
 * the exact path checked, or why it cannot run. Undefined selects the release helper.
 */
export async function checkNamedHelper($: EngineInterface): Promise<Helper | undefined> {
  const state = await namedHelperState($)
  if (!state) return undefined
  if (state.accepted) return { binary: state.path, acceptedSha256: state.sha256 }
  if (!state.sha256) {
    if (!(await $.fs.stat(state.path).catch(() => undefined))) return { problem: `There is no Chrome helper at ${state.path}, which AFAR_CORE_BIN names, so Afar ran nothing.` }
    return { problem: `Afar could not check the SHA-256 of the Chrome helper at ${state.path}, so it ran nothing.` }
  }
  const answer = await askAnywhere($, helperQuestion(state.path, state.changed), { options: ['No', USE_IT], header: 'Chrome', phone: 'show' })
    .catch(() => undefined)
  if (answer === USE_IT) {
    if (await acceptHelper($, state)) return { binary: state.path, acceptedSha256: state.sha256 }
    return { problem: `Afar could not confirm the same Chrome helper at ${state.path}, so it ran nothing. Run /afar chrome connect again.` }
  }
  if (answer === 'No') await declineHelper($, state.path)
  return { problem: `Afar did not run the Chrome helper at ${state.path}, which AFAR_CORE_BIN names: ` +
    (answer === 'No' ? 'it was declined on this computer.' : 'nobody accepted it on this computer.') }
}

/** The question names the path. */
export function helperQuestion(path: string, changed = false): string {
  return changed ? `The helper at ${path}, which AFAR_CORE_BIN names, has changed since you accepted it. Use this build?`
    : `Afar will run its helper from ${path}, which AFAR_CORE_BIN names. Use it?`
}

/**
 * At a session's start and when a hub would start the helper: a named helper
 * whose path is not accepted gets the pane's row (unless declined) and one
 * transcript line per path in this process. Never asks.
 */
export async function noteNamedHelper($: EngineInterface, known?: NamedState): Promise<void> {
  const state = known ?? await namedHelperState($)
  if (!state || state.accepted) return
  if (!state.isDeclined) await update($, helperAsk, (): HelperAsk => ({ path: state.path, sha256: state.sha256, changed: state.changed })).catch(() => {})
  const key = `${state.isDeclined ? 'declined' : 'new'} ${state.path} ${state.sha256 ?? ''}`
  if (noted.has(key)) return
  noted.add(key)
  const line = `Afar: AFAR_CORE_BIN names a helper at ${state.path} that is not accepted on this computer, so Afar does not run it; ` +
    'phones use the pinned helper or the relay meanwhile. ' +
    (state.isDeclined ? 'It was declined; /afar chrome connect asks again.' : 'Press Use it in the Afar pane (/afar), or run /afar chrome connect.')
  afarLines.add(line)
  $.ui.log(line)
}
const noted = new Set<string>()

/**
 * `afar-server.sh --core-bin <path>`: the admin named the helper on the setup's
 * command line on their own server, where no pane is ever open, and that is
 * the yes Use it gives. The background host answers the ask from its private
 * folder (pairing/link.ts) and records it only for the path its own
 * AFAR_CORE_BIN names, the one the setup wrote into its service; `isNew` when
 * it was not accepted before, so the setup restarts the host to use it.
 */
export async function acceptAtSetup($: EngineInterface, path: string): Promise<{ text: string; isNew?: true; error?: string }> {
  const state = await namedHelperState($)
  if (state?.path !== path) {
    return { error: 'not-named', text: `Afar's background Claude Code does not run with AFAR_CORE_BIN=${path}, so nothing was accepted. Run the setup again.` }
  }
  if (!(await $.fs.stat(path).catch(() => undefined))) return { error: 'missing', text: `There is no helper at ${path}, so nothing was accepted.` }
  if (state.accepted) return { text: `Afar runs its helper from ${path}.` }
  if (!(await acceptHelper($, state))) return { error: 'unverified', text: `Afar could not verify the helper at ${path}, so nothing was accepted.` }
  return { text: `Afar runs its helper from ${path} now.`, isNew: true }
}

/** The pane row's answer, for the path it showed. */
export async function answerHelper($: EngineInterface, answer: string, shown: HelperAsk): Promise<void> {
  if (!shown.path) return
  if (answer === USE_IT) {
    if (!(await acceptHelper($, { path: shown.path, sha256: shown.sha256 }))) await noteNamedHelper($)
  } else await declineHelper($, shown.path)
}

async function acceptHelper($: EngineInterface, shown: Kept): Promise<boolean> {
  if (!shown.sha256 || await namedHelper($) !== shown.path ||
      await fileSha256($, shown.path, MAX_NAMED_BYTES).catch(() => undefined) !== shown.sha256) return false
  await $.store.set(ACCEPTED_KEY, { path: shown.path, sha256: shown.sha256 } satisfies Kept)
  if ((await kept($, DECLINED_KEY))?.path === shown.path) await $.store.delete(DECLINED_KEY).catch(() => {})
  await update($, helperAsk, (): HelperAsk => ({})).catch(() => {})
  return true
}

async function declineHelper($: EngineInterface, path: string): Promise<void> {
  await $.store.set(DECLINED_KEY, { path } satisfies Kept)
  await update($, helperAsk, (): HelperAsk => ({})).catch(() => {})
}

async function kept($: EngineInterface, key: string): Promise<Kept | undefined> {
  const value = await $.store.get(key).catch(() => undefined) as Kept | undefined
  return typeof value?.path === 'string' ? value : undefined
}
