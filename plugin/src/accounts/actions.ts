import type { EngineInterface } from 'claude-code'
import type { AccountRow, AccountsView, OtherSession } from '../../types'
import { shortenFolder } from '../mirror/registry'
import { setPreferred, type MovableSession, movableSessions } from './board'
import { mayStillRun } from './continue'
import { createMoves, moveDeps, type MoveRow } from './moves'
import { openUnder, type OpenRefusal } from './open'
import { addProfile, findProfile, forgetProfile, listProfiles, type AddRefusal, type Profile } from './profiles'
import { accountRoots, type AccountRoots } from './roots'
import { bringOver, findConversation, otherConversations, type BringRefusal } from './transcripts'
import { forgetDesktopAccount } from './desktop/registry'
import { desktopRows } from './desktop/switch'

// What /afar account, /afar sessions and the Accounts tab do at the computer:
// each answers in the words the pane or the command shows.

/** `isAdded`: Add account made the profile, whether or not its terminal opened. */
export type Said = { text: string; isError: boolean; isAdded?: boolean }

const NO_HOME: Said = { text: "Afar couldn't find Claude Code's folder on this computer.", isError: true }

export const OPEN_REFUSALS: Record<OpenRefusal, string> = {
  'root': 'a session does not start in a drive or system folder',
  'home-folder': 'a session does not start in your home folder',
  'missing': 'this folder is gone',
  'no-claude': "Afar couldn't find the claude command",
  'claude-old': 'Claude Code is older than Afar runs on: update it',
  'signed-out': 'Claude Code needs a sign-in: run claude, then /login',
  'onboarding': 'Claude Code is asking its first-run questions: run claude and answer them',
  'not-started': 'Claude Code stopped as it started: run claude to see why',
  'no-terminal': 'Afar found no terminal to open',
  'no-answer': 'the terminal launcher did not answer',
  'prompt-too-long': 'the first message and its attachment paths are too long to start a terminal session',
  'failed': "Afar couldn't open a new terminal",
}

const ADD_REFUSALS: Record<AddRefusal, string> = {
  'bad-label': 'Give the account a label of up to 32 characters, like Personal.',
  'taken': 'An account already has that label.',
  'failed': "Afar couldn't make the account's folder, so nothing was added.",
}

function rowOf(profile: Profile, home?: string): AccountRow {
  return {
    id: profile.id, label: profile.label, folder: shortenFolder(profile.config, home),
    ...(profile.email && { email: profile.email }), ...(profile.organization && { organization: profile.organization }),
    isDefault: profile.isDefault, isCurrent: profile.isCurrent,
  }
}

async function profilesHere($: EngineInterface): Promise<{ roots: AccountRoots; profiles: Profile[] } | undefined> {
  const roots = await accountRoots($)
  return roots && { roots, profiles: await listProfiles($, roots) }
}

export async function accountRows($: EngineInterface): Promise<AccountRow[]> {
  // In Claude Desktop, Desktop's own accounts: its sign-in is not a profile's (accounts/desktop/switch.ts).
  const desktop = await desktopRows($).catch(() => undefined)
  if (desktop) {
    return desktop.accounts.map(a => ({
      id: DESKTOP_ROW + a.id, label: a.label, folder: a.folder, kind: 'desktop' as const,
      ...(a.email && { email: a.email }), isDefault: false, isCurrent: a.id === desktop.currentId,
    }))
  }
  const found = await profilesHere($)
  return found ? found.profiles.map(p => rowOf(p, found.roots.current.home)) : []
}

/** A Claude Desktop account's row id: its id in accounts/desktop/registry.ts behind this. */
export const DESKTOP_ROW = 'desktop:'

/** Add account: the folder, then Claude Code opened in it for the person's /login. */
export async function addAccount($: EngineInterface, label: string): Promise<Said> {
  const roots = await accountRoots($)
  if (!roots) return NO_HOME
  const added = await addProfile($, roots, label)
  if ('reason' in added) return { text: ADD_REFUSALS[added.reason], isError: true }
  const { profile } = added
  const opened = await openUnder($, roots, profile, await $.session.cwd())
  if ('sessionId' in opened) return { text: `${profile.label} added. Sign in with /login in the new terminal.`, isError: false, isAdded: true }
  return {
    text: `${profile.label} added, but ${OPEN_REFUSALS[opened.reason]}. To sign in, run claude with CLAUDE_CONFIG_DIR set to ${profile.config}.`,
    isError: true, isAdded: true,
  }
}

/**
 * Switch: this conversation moves to that account, resumed in a new terminal,
 * and this session ends once it runs there (accounts/moves.ts). An account not
 * signed in yet, or a session Afar can't end, gets a new terminal in this
 * folder instead, and this session keeps running.
 */
export async function switchAccount($: EngineInterface, name: string): Promise<Said> {
  const found = await profilesHere($)
  if (!found) return NO_HOME
  const profile = findProfile(found.profiles, name)
  if (!profile) return { text: `No account is called ${name.trim()}. /afar account lists them.`, isError: true }
  if (profile.isCurrent) return { text: `This session already runs on ${profile.label}.`, isError: false }
  if (profile.email) {
    const [me, sessions] = await Promise.all([$.session.id(), movableSessions($, found.roots, found.profiles).catch(() => [])])
    const mine = sessions.find(s => s.sessionId === me)
    if (mine?.isLive && mine.canStop && mine.cwd) {
      const queued = moves.start([mine], profile, true, moveDeps($, found.roots, found.profiles, OPEN_REFUSALS))
      if (queued) return { text: `Moving this conversation to ${profile.label}: it resumes in a new terminal, and this one ends.`, isError: false }
    }
  }
  const opened = await openUnder($, found.roots, profile, await $.session.cwd())
  if ('reason' in opened) return { text: `Couldn't switch to ${profile.label}: ${OPEN_REFUSALS[opened.reason]}.`, isError: true }
  return {
    text: profile.email
      ? `Opened ${profile.label} in a new terminal in this folder. This session keeps running until you end it.`
      : `Opened ${profile.label} in a new terminal. Sign in there with /login, then Switch again to bring this conversation.`,
    isError: false,
  }
}

/** Remove account: Afar forgets it, and never deletes its folder. */
export async function forgetAccount($: EngineInterface, id: string): Promise<Said> {
  if (id.startsWith(DESKTOP_ROW)) {
    const rows = await accountRows($)
    if (rows.find(r => r.id === id)?.isCurrent) return { text: "That account can't be removed here.", isError: true }
    const gone = await forgetDesktopAccount($, id.slice(DESKTOP_ROW.length))
    return gone ? { text: `${gone.label} removed from Afar. Its folder stays where it is: ${gone.folder}.`, isError: false }
      : { text: "That account can't be removed here.", isError: true }
  }
  const found = await profilesHere($)
  const profile = found?.profiles.find(p => p.id === id)
  if (!profile || profile.isDefault || profile.isCurrent) return { text: "That account can't be removed here.", isError: true }
  await forgetProfile($, id)
  return { text: `${profile.label} removed from Afar. Its folder stays in ${shortenFolder(profile.config, found?.roots.current.home)}.`, isError: false }
}

/** The sessions other accounts hold, newest first. */
export async function otherSessions($: EngineInterface): Promise<OtherSession[]> {
  const found = await profilesHere($)
  if (!found) return []
  const home = found.roots.current.home
  return (await otherConversations($, found.roots, found.profiles)).map(c => ({
    sessionId: c.sessionId, accountId: c.profile.id, account: c.profile.label,
    ...(c.profile.organization && { organization: c.profile.organization }), isOrganization: c.profile.isOrganization,
    title: c.title, folder: c.cwd ? shortenFolder(c.cwd, home) : '', ...(c.cwd && { cwd: c.cwd }), usedAt: c.usedAt,
  }))
}

const BRING_REFUSALS: Record<BringRefusal, (target: string) => string> = {
  'exists': target => `${target} already has this conversation.`,
  'running': () => 'That session is still running. End it first, or copy it instead.',
  'failed': () => "Afar couldn't copy the conversation, so nothing changed.",
}

/**
 * What a press of Copy, Move or the organization's yes starts from the pane's
 * `now`: the view to show at once and, unless it only asks first, the work.
 * Nothing while other work runs, so a second press never starts it twice.
 */
export function bringStart(now: AccountsView, mode: 'copy' | 'move' | undefined, isConfirmed: boolean):
  { view: AccountsView; work?: { session: OtherSession; mode: 'copy' | 'move' } } | undefined {
  if (now.step !== 'picked' && now.step !== 'confirm') return undefined
  const how = mode ?? (now.step === 'confirm' ? now.mode : 'copy')
  if (now.session.isOrganization && !isConfirmed) return { view: { step: 'confirm', session: now.session, mode: how } }
  return {
    view: { step: 'working', text: how === 'copy' ? 'Copying the conversation…' : 'Moving the conversation…' },
    work: { session: now.session, mode: how },
  }
}

/**
 * Copy or Move into this session's account. Out of an organization's account
 * only after `isConfirmed` (the pane asked, naming it). Then the offer to
 * restart it here.
 */
export async function bringHere($: EngineInterface, session: OtherSession, mode: 'copy' | 'move', isConfirmed: boolean): Promise<AccountsView> {
  if (session.isOrganization && !isConfirmed) return { step: 'confirm', session, mode }
  const found = await profilesHere($)
  const target = found?.profiles.find(p => p.isCurrent)
  if (!found || !target) return { step: 'sessions', isLoading: false, note: NO_HOME.text, isError: true }
  const source = found.profiles.filter(p => p.id === session.accountId)
  const conversation = await findConversation($, found.roots, source, session.sessionId)
  if (!conversation) return { step: 'sessions', isLoading: false, note: `${session.account} no longer has that session.`, isError: true }
  const brought = await bringOver($, found.roots, conversation, target, mode)
  if ('reason' in brought) return { step: 'sessions', isLoading: false, note: BRING_REFUSALS[brought.reason](target.label), isError: true }
  const home = found.roots.current.home
  const note = brought.outcome === 'copied' ? `Copied to ${target.label}. ${session.account} keeps it too.`
    : brought.outcome === 'moved' ? `Moved to ${target.label}. A backup is in ${shortenFolder(brought.backup ?? '', home)}.`
    : `Copied to ${target.label}, but it also stayed in ${session.account}: Afar couldn't keep a backup or remove it there.`
  const fork = await mayStillRun($, session.sessionId, brought.outcome)
  return { step: 'restart', session: { ...session, ...(conversation.cwd && { cwd: conversation.cwd }) }, note, fork, isError: brought.outcome === 'kept' }
}

/** Restart here: `claude --resume` in a new terminal under this session's account. */
export async function restartHere($: EngineInterface, view: Extract<AccountsView, { step: 'restart' }>): Promise<AccountsView> {
  const found = await profilesHere($)
  const target = found?.profiles.find(p => p.isCurrent)
  if (!found || !target) return { ...view, note: NO_HOME.text, isError: true }
  if (!view.session.cwd) return { ...view, note: "The conversation doesn't say which folder it ran in. Resume it with claude --resume.", isError: true }
  const from = found.profiles.find(p => p.id === view.session.accountId)
  const opened = await openUnder($, found.roots, target, view.session.cwd,
    { sessionId: view.session.sessionId, fork: view.fork, ...(from && { trustFrom: from }) })
  if ('reason' in opened) return { ...view, note: `Couldn't restart it: ${OPEN_REFUSALS[opened.reason]}.`, isError: true }
  return { ...view, note: `Resumed on ${target.label} in a new terminal.`, isOpened: true, isError: false }
}

/** New sessions from phones start on this account (accounts/board.ts); running ones stay where they are. */
export async function preferAccount($: EngineInterface, id: string): Promise<Said> {
  const found = await profilesHere($)
  if (!found) return NO_HOME
  const profile = await setPreferred($, found.profiles, id)
  if (!profile) return { text: 'That account is not signed in yet.', isError: true }
  return { text: `New sessions from your phones start on ${profile.label}.`, isError: false }
}

/** The conversations the Accounts page can move: live ones and the newest closed, of every account. */
export async function movable($: EngineInterface): Promise<MovableSession[]> {
  const found = await profilesHere($)
  return found ? movableSessions($, found.roots, found.profiles) : []
}

/** The dashboard's moves, one queue per session process: the page that started them reads their rows. */
const moves = createMoves()

export function moveRows(): { rows: MoveRow[]; isBusy: boolean } {
  return { rows: moves.rows(), isBusy: moves.isBusy() }
}

/** Move: each conversation copied to the signed-in `targetId` and resumed there, at most three at once (accounts/moves.ts). */
export async function moveSessions($: EngineInterface, sessions: readonly MovableSession[], targetId: string, stopOld: boolean): Promise<Said> {
  const found = await profilesHere($)
  if (!found) return NO_HOME
  const target = found.profiles.find(p => p.id === targetId && p.email)
  if (!target) return { text: 'That account is not signed in yet.', isError: true }
  const queued = moves.start(sessions, target, stopOld, moveDeps($, found.roots, found.profiles, OPEN_REFUSALS))
  if (!queued) return { text: 'Those sessions are already moving.', isError: false }
  return { text: `Moving ${queued === 1 ? 'one session' : queued + ' sessions'} to ${target.label}.`, isError: false }
}
