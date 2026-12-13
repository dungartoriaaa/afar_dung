import type { EngineInterface } from 'claude-code'
import { SEPARATE_PROFILE_TEXT, separateProfile } from '../accounts/roots'
import type { KeepView } from '../../types'
import { forgetHost, hostIsRunning } from '../mirror/host'
import { hostPlan, installLoginItem, removeLoginItem } from './login-item'

// `/afar keep-on` and `/afar keep-off`, and the Devices tab's row for them.
// Only the computer turns this on or off; nothing a phone sends reaches here.

/** Set once the login item is written and the host started; gone after `/afar keep-off`. */
const KEPT = 'host.keep'

/** What turning it on does, said once before anything is written. */
export const KEEP_ASK = 'Afar will start a background Claude Code each time you log in to this computer (on Linux with ' +
  'systemd, each time it starts), so your phone can reach it and open sessions while no session is open. It makes no ' +
  'model calls by itself. Turn it off any time with /afar keep-off.'

export async function isKept($: EngineInterface): Promise<boolean> {
  return (await $.store.get(KEPT)) === true
}

/**
 * Marks keep-on as on from the host itself: a server's setup (docs/server.md)
 * starts the same login item with no session to say so, and `/afar keep-off`
 * should still find it on and remove it.
 */
export async function markKept($: EngineInterface): Promise<void> {
  if (!(await isKept($))) await $.store.set(KEPT, true)
}

/** The row as it stands now, with `change` on top. */
export async function keepView($: EngineInterface, change: Partial<KeepView> = {}): Promise<KeepView> {
  const [isOn, isRunning] = await Promise.all([isKept($).catch(() => false), hostIsRunning($).catch(() => false)])
  return { step: 'idle', isOn, isRunning, ...change }
}

/** Writes the login item and starts the host; anything half written is taken back. */
export async function keepOn($: EngineInterface): Promise<{ isOn: boolean; text: string }> {
  const refused = await notHere($)
  if (refused) return { isOn: false, text: refused }
  const plan = await hostPlan($)
  if (!plan) return { isOn: false, text: "Afar couldn't find your home folder, so nothing was changed." }
  const installed = await installLoginItem($, plan)
  if (installed !== 'started' && installed !== 'at-boot') {
    await removeLoginItem($, plan).catch(() => false)
    return {
      isOn: false,
      text: installed === 'no-folder'
        ? `Afar couldn't make a private folder at ${plan.folder}, so nothing was changed.`
        : "Afar couldn't set up the background Claude Code on this computer, so nothing was changed.",
    }
  }
  await $.store.set(KEPT, true)
  // Without lingering (Windows, macOS, or Linux that refused it) a restart waits for a login.
  const atBoot = installed === 'at-boot'
  return { isOn: true, text: 'This computer now stays reachable from your phone while it is on and awake' +
    (atBoot ? ', from the moment it starts.' : '; after a restart, once you log in.') + ' /afar keep-off turns it off.' }
}

/**
 * Why keep-on cannot be turned on from this Claude Code, before anything is
 * asked: the login item is one per user, and a separate profile's would
 * replace the default's host (docs/environments.md).
 */
export async function notHere($: EngineInterface): Promise<string | undefined> {
  return (await separateProfile($).catch(() => undefined)) ? SEPARATE_PROFILE_TEXT : undefined
}

/** Removes the login item and stops the host; while either is left, it stays on. */
export async function keepOff($: EngineInterface): Promise<{ isOff: boolean; text: string }> {
  const plan = await hostPlan($)
  if (!plan || !(await removeLoginItem($, plan))) {
    return { isOff: false, text: "Afar couldn't remove the background Claude Code, so it stays on. " +
      'Try /afar keep-off again, or remove the "Afar host" login item by hand.' }
  }
  // The stopped host's claim would show it running for another minute or so.
  await forgetHost($).catch(() => {})
  await $.store.delete(KEPT)
  return { isOff: true, text: 'Your phone reaches this computer again only while a Claude Code session is open.' }
}
