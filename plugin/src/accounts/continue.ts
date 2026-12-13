import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { openUnder, type OpenRefusal } from './open'
import { listProfiles } from './profiles'
import { accountRoots } from './roots'
import { bringOver, findConversation, mayBeRunning, SESSION_ID, type BringRefusal, type Outcome } from './transcripts'

// A phone's "Continue on another account": the conversation copied or moved to
// the profile it picked, then, when asked, resumed there in a new terminal.
// Only ever on the person's tap; nothing here runs on its own.

type HandOff = Extract<Message, { type: 'session.handoff' }>
type Answer = Extract<Message, { type: 'session.continued' } | { type: 'session.refused' }>

export type HandOffRefusal = 'bad-request' | 'unknown-account' | 'missing' | 'org-unconfirmed' | BringRefusal

/**
 * Whether the conversation may still run elsewhere once resumed here: a copy
 * leaves it where it was, and a session open in a terminal keeps running
 * until the person ends it. Then the resumed one is forked to a new id, so
 * two running sessions never share one.
 */
export async function mayStillRun($: EngineInterface, sessionId: string, outcome: Outcome): Promise<boolean> {
  return outcome !== 'moved' || mayBeRunning($, sessionId)
}

export async function continueOn($: EngineInterface, m: HandOff): Promise<Answer> {
  const refused = (reason: HandOffRefusal | OpenRefusal): Answer => ({ v: 1, type: 'session.refused', requestId: m.requestId, reason })
  if ((m.mode !== 'copy' && m.mode !== 'move') || !SESSION_ID.test(m.sessionId)) return refused('bad-request')
  const roots = await accountRoots($)
  if (!roots) return refused('bad-request')
  const profiles = await listProfiles($, roots)
  const target = profiles.find(p => p.id === m.accountId)
  if (!target) return refused('unknown-account')
  const conversation = await findConversation($, roots, profiles, m.sessionId, target.id)
  if (!conversation) return refused('missing')
  // Out of an organization's account only once the person said yes on the phone, which named it.
  if (conversation.profile.isOrganization && m.confirmed !== true) return refused('org-unconfirmed')
  const brought = await bringOver($, roots, conversation, target, m.mode)
  if ('reason' in brought) return refused(brought.reason)
  const done: Answer = { v: 1, type: 'session.continued', requestId: m.requestId, sessionId: m.sessionId, accountId: target.id }
  if (!m.restart || !conversation.cwd) return done
  // Brought over either way, even when the restart is refused or throws: the phone says so, never that
  // nothing changed, and the person can resume it at the computer.
  try {
    const fork = await mayStillRun($, m.sessionId, brought.outcome)
    const opened = await openUnder($, roots, target, conversation.cwd,
      { sessionId: m.sessionId, fork, trustFrom: conversation.profile }, true)
    return 'sessionId' in opened ? { ...done, sessionId: opened.sessionId, isRestarted: true } : done
  } catch {
    return done
  }
}
