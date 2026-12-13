import type { EngineInterface } from 'claude-code'

import type { PairFailure, PairView } from '../../types'
import { privateFolder, removeFile } from '../compat/files'
import { FAILURES } from '../ui/pair-pane'
import type { PairingSession } from './controller'

// Pairing links for a computer with no screen to scan from (docs/server.md).
// `afar-server pair-link`, run over SSH, drops an ask in the background host's
// private folder; the host (mirror/host.ts) answers it with a one-time link that
// pairs the first browser to open it within 10 minutes. `/afar pair link` makes
// one in a session the same way. Nothing but this user can ask: the folder is
// theirs alone, checked before each look.
//
// An ask may hold one JSON line: `{"via": <path>}` for a link on another of
// this computer's paths (a Tailscale identity's address, net-accounts.ts),
// `{"paths": true}` for the paths a link can use, `{"net": <name>}` to set
// up a Tailscale identity and answer its first page (`afar-server.sh --tailscale`),
// `{"path": "add" | "remove" | "list", "url": ..., "key": ...}` for
// `/afar relay add|remove` where nobody types into a session (`afar-server.sh path`),
// or `{"helper": <path>}` for the helper the admin named with `afar-server.sh --core-bin`
// (browser/helper-trust.ts, acceptAtSetup).

/** The folder under the host's, where asks and their answers meet. */
export const LINKS = 'links'
/** An ask: 32 lowercase hex characters, made by the script, answered under the same name with `.link`. */
const ASK = /^([0-9a-f]{32})\.ask$/
/** Link pairings open at once in one process per relay; the relay takes 3 tickets a computer, and a QR needs one. */
export const MOST_OPEN = 2
/** The most an ask may hold: one short JSON line. */
const ASK_MAX = 1024
/** How often the host looks for asks. */
export const ASK_POLL_MS = 2000

export type LinkAnswer =
  | { url: string; expiresAt: number; computer: string; fingerprint: string; relay?: string }
  | { error: PairFailure | 'too-many' | 'unknown-path' }

/** Makes a link pairing that tells `show` each step. */
export type MakeLink = (show: (view: PairView) => Promise<void>) => Promise<PairingSession>

/** What an ask asks for, read from its one line; an empty ask is a link on the relay in use. */
export type PathAsk = { verb: 'add' | 'remove' | 'list'; url?: string; key?: string }
export type Ask = { via?: string; paths?: true; net?: string; path?: PathAsk; helper?: string }

/** How the host answers each kind of ask; a kind it has no answer for is refused. */
export type Answers = {
  /** A link on `via`, a path of this computer's, or on the relay in use. */
  link: (via?: string) => Promise<LinkAnswer>
  paths?: () => Promise<string[]>
  net?: (name: string) => Promise<Record<string, unknown>>
  path?: (ask: PathAsk) => Promise<Record<string, unknown>>
  helper?: (path: string) => Promise<Record<string, unknown>>
}

const open = new Map<string, number>()

/** How many link pairings this process holds open now, on `relay` or on every relay. */
export function openLinks(relay?: string): number {
  return relay === undefined ? [...open.values()].reduce((a, b) => a + b, 0) : open.get(relay) ?? 0
}

/**
 * Starts one link pairing and resolves with its link once the ticket is open,
 * or with why none could be made. The pairing goes on after that, until the
 * link is used or expires. `relay` names the relay it holds a ticket on: the
 * addresses of one relay count together.
 */
export function openLink(make: MakeLink, relay = ''): Promise<LinkAnswer> {
  if (openLinks(relay) >= MOST_OPEN) return Promise.resolve({ error: 'too-many' })
  open.set(relay, openLinks(relay) + 1)
  let isEnded = false
  const end = () => {
    if (isEnded) return
    isEnded = true
    open.set(relay, openLinks(relay) - 1)
  }
  return new Promise<LinkAnswer>(resolve => {
    const show = async (view: PairView) => {
      if (view.step === 'scan') resolve({ url: view.url, expiresAt: view.expiresAt, computer: view.computer, fingerprint: view.fingerprint })
      if (view.step === 'failed') {
        resolve({ error: view.reason })
        end()
      }
      if (view.step === 'done') end()
    }
    void make(show).then(session => session.start()).catch(() => {
      resolve({ error: 'relay-unreachable' })
      end()
    })
  })
}

/** An ask's one line, read as plain fields; anything else is an empty ask. */
export function readAsk(text: string): Ask {
  try {
    const value = JSON.parse(text.trim() || '{}') as Record<string, unknown>
    if (typeof value.via === 'string' && value.via.length < 300) return { via: value.via }
    if (value.paths === true) return { paths: true }
    if (typeof value.net === 'string' && value.net.length < 64) return { net: value.net }
    if (typeof value.helper === 'string' && value.helper.length < 300) return { helper: value.helper }
    const verb = value.path
    if (verb === 'add' || verb === 'remove' || verb === 'list') {
      const text = (key: string) => (typeof value[key] === 'string' && (value[key] as string).length < 300 ? { [key]: value[key] as string } : {})
      return { path: { verb, ...text('url'), ...text('key') } }
    }
  } catch { /* An empty ask. */ }
  return {}
}

async function answerOne(ask: Ask, answers: Answers): Promise<unknown> {
  if (ask.paths) return answers.paths ? { paths: await answers.paths() } : { error: 'unknown-ask' }
  if (ask.net !== undefined) return answers.net ? await answers.net(ask.net) : { error: 'unknown-ask' }
  if (ask.path) return answers.path ? await answers.path(ask.path) : { error: 'unknown-ask' }
  if (ask.helper !== undefined) return answers.helper ? await answers.helper(ask.helper) : { error: 'unknown-ask' }
  return answers.link(ask.via)
}

/**
 * Answers every ask waiting in `<folder>/links`: each is read and taken
 * (removed) first, so it is answered once, then its answer is written beside
 * it for the script to read and remove. Nothing is read from a folder others
 * could write in. `answers` is the host's, or a MakeLink for links alone.
 */
export async function answerAsks($: EngineInterface, folder: string, separator: string, answers: MakeLink | Answers): Promise<number> {
  const how: Answers = typeof answers === 'function' ? { link: () => openLink(answers) } : answers
  const links = folder + separator + LINKS
  if (!(await $.fs.exists(links).catch(() => false))) return 0
  if (!(await privateFolder($, links, true))) return 0
  let answered = 0
  for (const entry of await $.fs.list(links).catch(() => [])) {
    const id = ASK.exec(entry.name)?.[1]
    if (!id || entry.kind !== 'file') continue
    const ask = links + separator + entry.name
    const text = (entry.size ?? 0) <= ASK_MAX ? await $.fs.read(ask).catch(() => '') : ''
    await removeFile($, ask)
    if (await $.fs.exists(ask).catch(() => true)) continue
    const answer = await answerOne(readAsk(text), how).catch(() => ({ error: 'relay-unreachable' }))
    await $.fs.write(links + separator + id + '.link', JSON.stringify(answer) + '\n')
    answered++
  }
  return answered
}

/** The host's look for asks every ASK_POLL_MS, one look at a time. */
export function serveAsks($: EngineInterface, folder: string, separator: string, make: MakeLink | Answers): { cancel(): void } {
  let isLooking = false
  return $.clock.every(ASK_POLL_MS, () => {
    if (isLooking) return
    isLooking = true
    void answerAsks($, folder, separator, make).catch(() => 0).finally(() => { isLooking = false })
  })
}

/** What `/afar pair link` says: the link, how long it lasts, and the computer it pairs with. */
export function linkText(answer: LinkAnswer, now: number): string {
  if ('error' in answer) {
    if (answer.error === 'too-many') return 'Two pairing links are already open. Use one, or wait until they expire.'
    if (answer.error === 'relay-busy') return "The relay is busy right now, so Afar couldn't make a pairing link. Try again later."
    if (answer.error === 'relay-unreachable') return "Afar couldn't reach the relay, so no pairing link was made. Check the connection and try again."
    if (answer.error === 'unknown-path') return 'That is not one of the ways to this computer. /afar net list shows its Tailscale addresses.'
    return 'No pairing link was made. ' + FAILURES[answer.error]
  }
  const minutes = Math.max(1, Math.round((answer.expiresAt - now) / 60_000))
  return [
    `Pairing link for ${answer.computer} (${answer.fingerprint}). It works once, within ${minutes} minutes, ` +
      'while this session stays open. Send it only over a private channel: whoever opens it first controls this computer.',
    answer.url,
  ].join('\n')
}
