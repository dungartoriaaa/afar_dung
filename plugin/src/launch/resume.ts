import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { described, locate, SESSION_ID } from '../accounts/transcripts'
import { versionedStore } from '../compat/store'
import { isHiddenId } from '../mirror/hidden'
import { registry } from '../mirror/registry'
import { closedLanding } from './folders'
import { openHeadless, openTerminalOrWindowless } from './headless'
import { afarThere } from './afar-here'
import { isPlainAbsolute, normalPath } from './places'
import { claudeHome, isFolder, knownFolder } from './projects'
import { firstPrompt, type Launched } from './terminal'
import { canTake, delegateStart } from './delegate'
import { keptDesktopId, wakeDesktopSession, type WakeRefusal } from './desktop-wake'
import { hostKind } from './route'
import { namedByProcess } from './running'
import { recordTrust } from './trust'

// A phone picks up a conversation no session has open (launch/conversations.ts
// lists them): resumed with `claude --resume` in a new terminal in the folder
// it ran in, refused and asked about as a new session is. One in the home
// folder resumes with no window (launch/headless.ts), after the person's yes
// on the phone each time, as Claude Code asks there at every start. A Claude
// Desktop conversation is woken in Desktop instead, by its link
// (launch/desktop-wake.ts), from a session Desktop runs.

type Resume = Extract<Message, { type: 'session.resume' }>
export type ResumeRefusal = 'bad-request' | 'no-cli' | 'no-answer' | 'gone' | 'bad-path' | 'root' | 'missing' |
  'not-trusted' | 'running' | 'afar-off' | WakeRefusal |
  Exclude<Launched, 'opened'>

/** How Claude Code names a conversation Claude Desktop ran (its transcript's `entrypoint`). */
const DESKTOP_ENTRYPOINT = 'claude-desktop'

/**
 * Conversations a resume is starting, each with when its hold ends. The new
 * process joins the registry only seconds after its terminal opens, and an
 * idle computer reads the phone's asks once a minute, so two taps can arrive
 * together; the second is answered as opened instead of starting a second process.
 */
const RESUMING = 'launch.resuming'
/** Long enough for the new terminal's Claude Code to join the registry. */
export const RESUME_HOLD_MS = 60_000
/** Conditional writes tried while other resumes write the same key. */
const TRIES = 8
/**
 * A transcript written this recently by a session Afar does not know may be
 * one a Claude Code without Afar runs now: resumed only once the person says so.
 */
export const RUNNING_MS = 5 * 60_000

/**
 * The sessions in Afar's registry: those open now (on the phone's home screen
 * already), and every one it knows, those whose process it saw go or that it
 * closed lately included.
 */
async function registered($: EngineInterface): Promise<{ open: Set<string>; known: Set<string> }> {
  const book = registry($)
  const [alive, listed, closed] = await Promise.all([book.read(), book.list(), book.closed().catch(() => new Set<string>())])
  return { open: new Set(alive.map(m => m.summary.sessionId)), known: new Set([...listed.map(s => s.sessionId), ...closed]) }
}

/** The holds not over yet. */
function liveHolds(value: unknown, now: number): Record<string, number> {
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(Object.entries(value).filter(([, until]) => typeof until === 'number' && until > now))
}

/** Holds the conversation for this resume: false while another resume holds it, undefined when the store would not say. */
async function holdResume($: EngineInterface, sessionId: string): Promise<boolean | undefined> {
  for (let tries = 0; tries < TRIES; tries++) {
    const held = await versionedStore($).get(RESUMING, { isVersioned: true })
    const now = Date.now()
    const holds = liveHolds(held.value, now)
    if (holds[sessionId] !== undefined) return false
    if ((await versionedStore($).set(RESUMING, { ...holds, [sessionId]: now + RESUME_HOLD_MS }, { ifVersion: held.version })).isSet) return true
  }
  return undefined
}

/** Lets go after a launch that failed, so the phone can try again at once. */
async function releaseResume($: EngineInterface, sessionId: string): Promise<void> {
  for (let tries = 0; tries < TRIES; tries++) {
    const held = await versionedStore($).get(RESUMING, { isVersioned: true })
    const holds = liveHolds(held.value, Date.now())
    if (holds[sessionId] === undefined) return
    delete holds[sessionId]
    if ((await versionedStore($).set(RESUMING, holds, { ifVersion: held.version })).isSet) return
  }
}

/**
 * Resumes the conversation under its own id in a new terminal, in the folder
 * it ran in, found again here: the phone names only the id. One open in Afar
 * already, or being resumed now, is answered as opened, so the phone shows it
 * rather than a second process running under the same id; `isOpen` says it was
 * open, where a prompt the phone sent with the ask goes to it as a message.
 * `hasPrompt` when the new process starts with that prompt; without it (being
 * resumed by another ask, or too long to start with) the phone sends it once
 * the session is listed. One written lately that Afar does not know, or one
 * whose id a process here names (launch/running.ts), is refused as `running`
 * unless the person said to go on (`anyway`). One in the home folder needs the
 * person's yes (`trust`) every time, which is never recorded, and starts with
 * no window, taking the prompt at once (launch/headless.ts).
 */
export async function resumeSession($: EngineInterface, m: Resume): Promise<{ sessionId: string; isOpen?: true; hasPrompt?: true } |
  { reason: ResumeRefusal }> {
  const prompt = firstPrompt(m.prompt)
  if (!SESSION_ID.test(m.sessionId) || prompt === false) return { reason: 'bad-request' }
  const where = await claudeHome($)
  const book = await registered($).catch(() => undefined)
  if (!where || !book) return { reason: 'failed' }
  if (book.open.has(m.sessionId)) return { sessionId: m.sessionId, isOpen: true }
  if (await isHiddenId($, m.sessionId).catch(() => true)) return { reason: 'gone' }
  const kept = await locate($, where, where.separator, m.sessionId)
  const [found] = kept ? await described($, [kept], where.isWindows) : []
  if (!found) return { reason: 'gone' }
  const host = await hostKind($)
  if (found.entrypoint === DESKTOP_ENTRYPOINT) {
    // Desktop's own conversation: woken in Desktop by its link, whatever folder it is in (Desktop asks its own questions).
    if (host === 'desktop') return wakeHeld($, m.sessionId, where)
    // A terminal hub hands it to a live Desktop session, which wakes it the same way.
    if (await canTake($, 'desktop').catch(() => false)) return await delegateStart($, m, 'desktop') as Awaited<ReturnType<typeof resumeSession>>
    // None live (Desktop restarted; the keep-on host is the hub): Desktop's id kept from before opens it all the same.
    // Without one, it resumes as below.
    if (await keptDesktopId($, m.sessionId)) return wakeHeld($, m.sessionId, where)
  }
  // Desktop's session tool starts no past conversation, and the CLI on PATH is never its stand-in (launch/route.ts):
  // a live terminal Claude Code resumes it, as it would on a computer without Desktop (launch/delegate.ts).
  if (host === 'desktop') return await delegateStart($, m, 'cli') as Awaited<ReturnType<typeof resumeSession>>
  if (!found.cwd || !isPlainAbsolute(found.cwd, where.isWindows)) return { reason: 'bad-path' }
  const path = normalPath(found.cwd, where.isWindows)
  const closed = await closedLanding($, path, where)
  const isHome = closed === 'home-folder'
  if (closed && !isHome) return { reason: closed }
  if (!(await isFolder($, path))) return { reason: 'missing' }
  const known = await knownFolder($, where, path)
  // Claude Code would ask in a terminal nobody is at: the phone asks the person first, about the home folder each time.
  if ((isHome || !known.isTrusted) && m.trust !== true) return { reason: 'not-trusted' }
  const isHeld = await holdResume($, m.sessionId).catch(() => undefined)
  if (isHeld === undefined) return { reason: 'failed' }
  // Another ask is starting it: this one's prompt follows from the phone once it is listed.
  if (!isHeld) return { sessionId: m.sessionId }
  // Written lately with no Afar session on it, or named by a process here: a Claude Code outside Afar may run it now.
  const mayRun = (!book.known.has(m.sessionId) && Date.now() - found.usedAt < RUNNING_MS) ||
    (m.anyway !== true && await namedByProcess($, m.sessionId, where.isWindows) === true)
  const launched = await (async () => {
    if (mayRun && m.anyway !== true) return 'running' as const
    // Afar on there too, where it was installed for another project only (launch/afar-here.ts).
    const there = await afarThere($, where, known.path).catch(() => 'on' as const)
    if (there === 'off') return 'afar-off' as const
    const options = { resume: m.sessionId, ...(prompt && { prompt }), ...(there !== 'on' && { afar: there.turnOn }) }
    // The home folder's yes holds for this session only: nothing is recorded.
    if (isHome) return openHeadless($, known.path, m.sessionId, options).catch(() => 'failed' as const)
    if (!(await recordTrust($, where, known.path).catch(() => false))) return 'failed' as const
    // No window can open on a server reached over SSH: it starts with none, taking the prompt at once where it can.
    return openTerminalOrWindowless($, known.path, m.sessionId, where.configDir, options).catch(() => 'failed' as const)
  })()
  if (launched === 'windowless') return { sessionId: m.sessionId }
  if (launched === 'prompted') return { sessionId: m.sessionId, hasPrompt: true }
  if (launched === 'opened') return { sessionId: m.sessionId, ...(prompt && !isHome && { hasPrompt: true as const }) }
  await releaseResume($, m.sessionId).catch(() => {})
  return { reason: launched }
}

/**
 * Wakes a Desktop conversation once: a second ask while the first wakes it is
 * answered as opened, and its prompt follows from the phone once the session
 * is listed, as every prompt to a woken session does (no `hasPrompt`: the
 * phone sends the prompt and its files to the live session, word for word).
 */
async function wakeHeld($: EngineInterface, sessionId: string, where: NonNullable<Awaited<ReturnType<typeof claudeHome>>>):
  Promise<{ sessionId: string } | { reason: ResumeRefusal }> {
  const isHeld = await holdResume($, sessionId).catch(() => undefined)
  if (isHeld === undefined) return { reason: 'failed' }
  if (!isHeld) return { sessionId }
  const woke = await wakeDesktopSession($, sessionId, where).catch(() => 'failed' as const)
  if (woke === 'woken') return { sessionId }
  await releaseResume($, sessionId).catch(() => {})
  return { reason: woke }
}
