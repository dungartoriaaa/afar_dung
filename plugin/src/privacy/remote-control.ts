import type { EngineInterface } from 'claude-code'

import { claudeHome } from '../launch/projects'
import { askAnywhere } from '../mirror/asks'

// Claude Code's own Remote Control shows a session in the Claude app and on
// claude.ai once it connects (docs/privacy-security.md). What a mod can read of it, on 2.1.287 to 2.1.335:
// - `disableRemoteControl` in the merged settings (`$.settings.read()`), the
//   switch that stops every session on the computer from connecting;
// - the `/config` row `remoteControl` (`$.config.list()`), "Enable Remote
//   Control for all sessions": `true`, `false` or `default`, `disabled` when the
//   organization turned it off, and absent where this sign-in cannot use it;
// - a Claude app drawing this session right now (`$.session.surfaces()` holds
//   `mobile`), which only a Remote Control connection makes.
// No call says whether this session is connected while nobody watches it, so
// Afar reports what it can tell and never guesses past that.

/**
 * - `off`: `disableRemoteControl` is set, so no session here connects.
 * - `org-off`: the organization turned it off.
 * - `unavailable`: this sign-in cannot use Remote Control (an API key, Bedrock, a plan without it).
 * - `every`: every new session connects by itself.
 * - `allowed`: off at start, but `/remote-control` can still connect a session.
 * - `unknown`: this Claude Code could not say.
 */
export type RemoteControlState = 'off' | 'org-off' | 'unavailable' | 'every' | 'allowed' | 'unknown'

/** The `/config` row Claude Code draws as "Enable Remote Control for all sessions". */
export const ROW_KEY = 'remoteControl'
export const SETTING = 'disableRemoteControl'

/** Whether Remote Control can show this computer's sessions on the person's Claude account, read now. */
export async function remoteControlState($: EngineInterface): Promise<RemoteControlState> {
  if (await settingIsOn($)) return 'off'
  let rows: readonly { key: string; value: unknown }[]
  try {
    rows = await $.config.list()
  } catch {
    return 'unknown'
  }
  const row = rows.find(entry => entry.key === ROW_KEY)
  if (!row) return 'unavailable'
  if (row.value === 'disabled') return 'org-off'
  return row.value === 'true' || row.value === true ? 'every' : 'allowed'
}

/** Whether the merged settings hold `disableRemoteControl: true`; a Claude Code that cannot read them says no. */
async function settingIsOn($: EngineInterface): Promise<boolean> {
  try {
    return (await $.settings.read() as Record<string, unknown>)[SETTING] === true
  } catch {
    return false
  }
}

/** True where Remote Control can still show sessions of this computer on the Claude account: the pane offers to turn it off. */
export function canConnect(state: RemoteControlState): boolean {
  return state === 'every' || state === 'allowed'
}

/**
 * Whether this session is also visible on the person's Claude account, as far
 * as the engine tells: every session connects by itself, or a Claude app draws
 * this one now. The phone labels such a session.
 */
export async function isAlsoVisible($: EngineInterface, state?: RemoteControlState): Promise<boolean> {
  const known = state ?? await remoteControlState($)
  if (known === 'every') return true
  if (!canConnect(known)) return false
  try {
    return (await $.session.surfaces()).includes('mobile')
  } catch {
    return false
  }
}

/**
 * Remote Control's state in words: `sentence` for the Pair pane, `text` after
 * the name on `/afar doctor`'s line, and how much it matters there. Only a
 * session connecting by itself is a fix; Claude Code's default, where a person
 * connects one with /remote-control, is a note.
 */
export function remoteControlLine(state: RemoteControlState): { level: 'ok' | 'note' | 'fix'; text: string; sentence: string } {
  switch (state) {
    case 'off': return { level: 'ok', text: `off for every session on this computer (${SETTING} in your Claude Code settings).`,
      sentence: `Remote Control is off for every session on this computer (${SETTING} in your Claude Code settings).` }
    case 'org-off': return { level: 'ok', text: 'turned off by your organization.', sentence: 'Remote Control is turned off by your organization.' }
    case 'unavailable': return { level: 'ok', text: 'not available with this sign-in, so sessions stay off your Claude account.',
      sentence: 'Remote Control is not available with this sign-in, so sessions stay off your Claude account.' }
    case 'every': return { level: 'fix', text: 'connects every new session, so they are also visible in the Claude app and on claude.ai.',
      sentence: 'Remote Control connects every new session, so they are also visible in the Claude app and on claude.ai.' }
    case 'allowed': return { level: 'note', text: 'off at start; /remote-control can still connect a session here to your Claude account.',
      sentence: 'Remote Control is off at start, but a session here can still be connected to your Claude account with /remote-control.' }
    case 'unknown': return { level: 'ok', text: 'this Claude Code does not say whether it is on.',
      sentence: 'This Claude Code does not say whether Remote Control is on.' }
  }
}

export const TURN_OFF_ACTION = 'Turn off for this computer'
const NOT_NOW = 'Not now'

/** The person's settings file: where `disableRemoteControl` goes, the strongest switch Claude Code reads. */
async function settingsFile($: EngineInterface): Promise<string | undefined> {
  const where = await claudeHome($).catch(() => undefined)
  return where && where.config + where.separator + 'settings.json'
}

/** What the person is asked on this computer before anything is written. */
export function turnOffQuestion(file: string): string {
  return `Afar will add "${SETTING}": true to ${file}. Remote Control then stays off for every Claude Code session on this ` +
    'computer, in the terminal and in Claude Desktop. A session connected now stays connected until you end it or turn it ' +
    'off there. Turn Remote Control off?'
}

export type TurnOff = { isOff: boolean; text: string }

/**
 * Turns Remote Control off for the computer after the person's yes on this
 * computer (the phones only show the question): `disableRemoteControl: true`
 * in their own settings file, every other key kept.
 */
export async function turnOffRemoteControl($: EngineInterface): Promise<TurnOff> {
  const file = await settingsFile($)
  if (!file) return { isOff: false, text: "Afar couldn't find your Claude Code settings folder, so nothing changed." }
  const answer = await askAnywhere($, turnOffQuestion(file), { options: [NOT_NOW, TURN_OFF_ACTION], header: 'Afar', phone: 'show' })
    .catch(() => undefined)
  if (answer !== TURN_OFF_ACTION) return { isOff: false, text: 'Remote Control was left as it is.' }
  const written = withSetting(await $.fs.read(file).catch(() => undefined))
  if (written === undefined) {
    return { isOff: false, text: `Afar couldn't read ${file} as JSON, so nothing changed. Add "${SETTING}": true to it yourself.` }
  }
  try {
    await $.fs.write(file, written)
  } catch {
    return { isOff: false, text: `Afar couldn't write ${file}, so nothing changed. Add "${SETTING}": true to it yourself.` }
  }
  return { isOff: true, text: 'Remote Control is off for every session on this computer. A session connected now stays connected until it ends.' }
}

/** The settings text with `disableRemoteControl: true`, every other key kept; undefined when it is not a JSON object. */
export function withSetting(source: string | undefined): string | undefined {
  if (source === undefined || !source.trim()) return JSON.stringify({ [SETTING]: true }, null, 2) + '\n'
  try {
    const parsed: unknown = JSON.parse(source)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    return JSON.stringify({ ...parsed, [SETTING]: true }, null, 2) + '\n'
  } catch {
    return undefined
  }
}
