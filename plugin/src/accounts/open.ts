import type { EngineInterface } from 'claude-code'
import { closedLanding } from '../launch/folders'
import { isFolder, knownFolder, type ClaudeHome } from '../launch/projects'
import { openTerminal, type Launched } from '../launch/terminal'
import { recordTrust } from '../launch/trust'
import type { Profile } from './profiles'
import type { AccountRoots } from './roots'

// A new terminal under a profile, the way /afar opens one for a phone: the same
// folder refusals, the same opener, with that profile's folder and Afar's
// shared plugins folder set for it.

export type OpenRefusal = 'root' | 'home-folder' | 'missing' | Exclude<Launched, 'opened'>

/** The profile as the launch code names a Claude Code home: its folder and its settings file. */
export function homeOf(roots: AccountRoots, profile: Profile): ClaudeHome {
  const { configDir: _, ...current } = roots.current
  return { ...current, config: profile.config, settingsFile: profile.settingsFile, ...(profile.configDir && { configDir: profile.configDir }) }
}

/**
 * The folder trusted in `from`, for a conversation brought over from it: the
 * person already said yes to it there, and a resumed session nobody is at must
 * not wait on the question. Recorded only where the target's settings exist.
 */
async function carryTrust($: EngineInterface, roots: AccountRoots, from: Profile, to: Profile, folder: string): Promise<void> {
  if (!(await knownFolder($, homeOf(roots, from), folder)).isTrusted) return
  const target = homeOf(roots, to)
  if ((await knownFolder($, target, folder)).isTrusted) return
  await recordTrust($, target, folder).catch(() => false)
}

export type Resume = { sessionId: string; fork: boolean; trustFrom?: Profile }

/**
 * Opens `claude` in `folder` under `profile`: a new session, or with `resume`
 * that conversation, kept under its id or forked to a new one. Asked from a
 * phone, the folder passes the refusals a phone's new session does; asked at
 * the computer, it is where the person already runs Claude Code.
 */
export async function openUnder($: EngineInterface, roots: AccountRoots, profile: Profile, folder: string,
  resume?: Resume, isFromPhone = false): Promise<{ sessionId: string } | { reason: OpenRefusal }> {
  const closed = isFromPhone ? await closedLanding($, folder, roots.current) : undefined
  if (closed) return { reason: closed }
  if (!(await isFolder($, folder))) return { reason: 'missing' }
  if (resume?.trustFrom) await carryTrust($, roots, resume.trustFrom, profile, folder).catch(() => {})
  const sessionId = resume && !resume.fork ? resume.sessionId : crypto.randomUUID()
  const launched = await openTerminal($, folder, sessionId, roots.current.configDir, {
    ...(resume && { resume: resume.sessionId }),
    profile: {
      ...(profile.configDir && { configDir: profile.configDir }), pluginDir: roots.plugins,
      // Only this session's own profile keeps this process's sign-in variables (launch/terminal.ts).
      ...(profile.isCurrent && { isCurrent: true }),
    },
  })
  return launched === 'opened' ? { sessionId } : { reason: launched }
}
