import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { versionedStore } from '../compat/store'
import { hostIsRunning } from '../mirror/host'
import { registry } from '../mirror/registry'
import { DEFAULT_ID } from '../accounts/profiles'
import { BUILD_ID } from '../build'
import { pathKey } from './places'
import type { HostKind } from './route'

// A new session a phone asks for in an environment the hub cannot start
// (docs/environments.md): Claude Desktop starts its sessions only from a
// session it runs, and a terminal (a resumed conversation too) only from a
// terminal Claude Code. The hub
// leaves the ask in the store, a live session of that kind takes it in its
// tick and starts the session itself, and the hub passes its answer back.
// None live: refused at once, never started somewhere else.

/** A new session, or a past conversation resumed (a terminal's alone). */
export type Start = Extract<Message, { type: 'session.new' | 'session.resume' }>
export type Answer = { sessionId: string; hasPrompt?: true; isOpen?: true } | { reason: string }
type Entry = { requestId: string; route: HostKind | 'account'; owners?: string[]; message: Start; until: number; takenBy?: string; answer?: Answer }

const QUEUE = 'launch.delegated'
/** How long the hub waits for a taker's answer: a Desktop start and its link take up to about 35 s. */
export const DELEGATE_WAIT_MS = 60_000
const POLL_MS = 500
/** An answered or abandoned entry is dropped this long after its wait ran out. */
const KEEP_MS = 60_000
const TRIES = 8

function entriesOf(value: unknown, now: number): Entry[] {
  return Array.isArray(value)
    ? (value as Entry[]).filter(e => e && typeof e.requestId === 'string' && typeof e.until === 'number' && e.until + KEEP_MS > now)
    : []
}

async function edit($: EngineInterface, change: (list: Entry[], now: number) => Entry[] | undefined): Promise<boolean> {
  for (let tries = 0; tries < TRIES; tries++) {
    const held = await versionedStore($).get(QUEUE, { isVersioned: true })
    const now = Date.now()
    const next = change(entriesOf(held.value, now), now)
    if (!next) return false
    if ((await versionedStore($).set(QUEUE, next, { ifVersion: held.version })).isSet) return true
  }
  return false
}

/** Whether a session of this surface starts sessions the `route` way (launch/route.ts hostKind). */
export function startsBy(surface: string | undefined, route: HostKind): boolean {
  return route === 'desktop' ? surface === 'desktop' : surface === 'cli' || surface === 'background' || surface === 'vscode'
}

/** Whether a live session (or the keep-on host, for a terminal) can take a start the `route` way. */
export async function canTake($: EngineInterface, route: HostKind): Promise<boolean> {
  const members = await registry($).read().catch(() => [])
  if (members.some(m => startsBy(m.summary.surface, route))) return true
  return route === 'cli' && await hostIsRunning($).catch(() => false)
}

/** The hub's side: the ask handed to a live session of `route`, and its answer; refused when none is live or none answers. */
export async function delegateStart($: EngineInterface, m: Start, route: HostKind,
  account?: { id: string; folder: string; windows: boolean }): Promise<Answer> {
  let owners: string[] | undefined
  if (account) {
    const members = await registry($).read().catch(() => [])
    owners = members.filter(({ build, summary }) => build === BUILD_ID && startsBy(summary.surface, 'cli') && (summary.account ?? DEFAULT_ID) === account.id &&
      summary.folder && pathKey(summary.folder, account.windows) === pathKey(account.folder, account.windows)).map(m => m.owner)
    if (!owners.length) return { reason: 'bad-setting' }
  } else if (!(await canTake($, route))) return { reason: route === 'desktop' ? 'no-desktop' : 'no-cli' }
  // An older process only understands cli/desktop entries. It must never claim an account-scoped check.
  const isQueued = await edit($, (list, now) => [...list.filter(e => e.requestId !== m.requestId),
    { requestId: m.requestId, route: owners ? 'account' : route, ...(owners && { owners }), message: m, until: now + DELEGATE_WAIT_MS }]).catch(() => false)
  if (!isQueued) return { reason: 'failed' }
  for (let waited = 0; waited < DELEGATE_WAIT_MS; waited += POLL_MS) {
    await $.clock.sleep(POLL_MS)
    const entry = entriesOf(await versionedStore($).get(QUEUE), Date.now()).find(e => e.requestId === m.requestId)
    if (!entry) return { reason: 'failed' }
    if (entry.answer) {
      await edit($, list => list.filter(e => e.requestId !== m.requestId)).catch(() => false)
      return entry.answer
    }
  }
  // Nobody took it, or its taker never answered: withdrawn, so no session starts after the phone heard no.
  await edit($, list => list.filter(e => e.requestId !== m.requestId)).catch(() => false)
  return { reason: 'no-answer' }
}

/**
 * A live session's side, from its tick: takes one waiting ask for its own
 * route, starts it with `start`, and leaves the answer for the hub.
 */
export async function serveDelegated($: EngineInterface, route: HostKind, taker: string,
  start: (m: Start) => Promise<Answer>): Promise<void> {
  const waiting = entriesOf(await versionedStore($).get(QUEUE), Date.now())
    .find(e => (e.route === route || (route === 'cli' && e.route === 'account' && e.owners?.includes(taker))) &&
      !e.takenBy && !e.answer && e.until > Date.now())
  if (!waiting) return
  const isTaken = await edit($, list => {
    if (!list.some(e => e.requestId === waiting.requestId && !e.takenBy)) return undefined
    return list.map(e => (e.requestId === waiting.requestId ? { ...e, takenBy: taker } : e))
  })
  if (!isTaken) return
  const answer = await start(waiting.message).catch((): Answer => ({ reason: 'failed' }))
  await edit($, list => list.some(e => e.requestId === waiting.requestId)
    ? list.map(e => (e.requestId === waiting.requestId ? { ...e, answer } : e))
    : undefined)
}
