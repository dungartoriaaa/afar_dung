import type { EngineInterface } from 'claude-code'
import { DEFAULT_ID, listProfiles, type Profile } from './profiles'
import { accountRoots } from './roots'

/** This process's profile, looked up once: the profile does not change under a running session. */
let mine: Promise<{ id: string; label: string } | undefined> | undefined

/**
 * The profile this session runs under when it is not the default: its id
 * goes in the session's summary, so a phone can group sessions by account, and
 * its label in the status line ("afar · Personal").
 */
export function sessionAccount($: EngineInterface): Promise<{ id: string; label: string } | undefined> {
  mine ??= (async () => {
    const roots = await accountRoots($)
    const profile = roots && (await listProfiles($, roots)).find(p => p.isCurrent)
    return profile && profile.id !== DEFAULT_ID ? { id: profile.id, label: profile.label } : undefined
  })().catch(() => undefined)
  return mine
}

/** What `$.session.identity()` answers (2.1.335), as far as Afar reads it; older builds have no such call. */
type Identity = { deny?: string; email?: string; accountId?: string }
type WithIdentity = { identity?: () => Promise<Identity> }

/**
 * The email of the Claude account this session runs on, as Claude Code
 * recorded it: its profile's sign-in in a terminal or VS Code. Claude Desktop
 * signs its sessions in itself, so there the profile's email would be the
 * CLI's: only what the engine says of the session's own sign-in counts, its
 * email, or a profile whose recorded sign-in is the same account. Never a
 * credential; undefined when it cannot tell.
 */
export async function sessionEmail($: EngineInterface, isDesktop: boolean): Promise<string | undefined> {
  const roots = await accountRoots($)
  const profiles = roots ? await listProfiles($, roots) : []
  if (!isDesktop) return profiles.find(p => p.isCurrent)?.email
  let identity: Identity | undefined
  try {
    identity = await ($.session as unknown as Required<WithIdentity>).identity()
  } catch { /* A build before $.session.identity(), or one that refuses it. */ }
  if (!identity || identity.deny) return undefined
  if (identity.email) return identity.email
  return identity.accountId ? await emailOfAccount($, profiles, identity.accountId) : undefined
}

/** The email of the profile whose recorded sign-in (`oauthAccount.accountUuid` in its `.claude.json`) is `accountId`. */
async function emailOfAccount($: EngineInterface, profiles: readonly Profile[], accountId: string): Promise<string | undefined> {
  for (const profile of profiles) {
    if (!profile.email) continue
    const recorded = await $.fs.read(profile.settingsFile).then(text => JSON.parse(text) as { oauthAccount?: { accountUuid?: unknown } })
      .catch(() => undefined)
    if (recorded?.oauthAccount?.accountUuid === accountId) return profile.email
  }
  return undefined
}
