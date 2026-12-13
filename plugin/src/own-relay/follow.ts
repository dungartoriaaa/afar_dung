import type { EngineInterface } from 'claude-code'

import type { ComputerRoom } from '../bridge/http'
import { relayBase } from '../bridge/http'
import { versionedStore } from '../compat/store'
import { holdRelay, isSharedRelay, loadConfig, PUBLIC, savedRelay, saveRelay } from '../config'
import type { Identity } from '../contracts/identity'
import { askAnywhere } from '../mirror/asks'
import { checkRelay } from './check'
import { movedText, type Said } from './flow'
import { movePhones } from './move'
import { leftHere } from './off'

// `AFAR_RELAY_URL` set to a relay: in the shell or in Claude Code's settings
// (`env`), by the person or by an agent that deployed it (docs/deploy.md,
// "Set up with an AI agent"), but also by a repository's checked-in
// .claude/settings.json, which is anyone's to write. So the paired phones
// never move there on their own: at start this computer stays on the relay
// they use (holdEnvRelay), and in a session where someone can answer, the
// person is asked on the computer, with the address named. The phones show
// the question, and no answer of theirs counts. Only a yes moves them and
// saves it; a no is kept for that address; with nobody there to answer,
// nothing moves.

/** A process asking holds this for the question's time; another asks nothing meanwhile. */
const LEASE_MS = 10 * 60_000
const LEASE = 'relay.follow'
/** The named relay the person said no to: not asked again while it stays named. */
const DECLINED = 'relay.follow.declined'

const STAY = 'No'
const MOVE = 'Yes, move'

/** The relay `AFAR_RELAY_URL` names when it is one the phones could follow to: https, and not the shared one. */
async function namedRelay($: EngineInterface): Promise<string | undefined> {
  const named = relayBase((await $.env.get('AFAR_RELAY_URL').catch(() => undefined)) ?? '')
  return named.startsWith('https://') && !isSharedRelay(named) ? named : undefined
}

type Move = { from: string; to: string }

/**
 * Where the phones are now and where they would go, when a move is due: the
 * computer has a room where its phones are (the relay saved, or the shared
 * one), none of its own on the named relay yet (or the same room, from an
 * earlier move), and a phone paired. A named relay with another room of this
 * computer's had phones paired there directly and is left as it is.
 */
async function due($: EngineInterface, identity: Identity): Promise<Move | undefined> {
  const to = await namedRelay($)
  if (!to) return undefined
  const from = relayBase((await savedRelay($)) ?? PUBLIC.relayUrl)
  if (to === from) return undefined
  const [old, there] = await Promise.all([
    versionedStore($).get('relay.room.' + from) as Promise<ComputerRoom | undefined>,
    versionedStore($).get('relay.room.' + to) as Promise<ComputerRoom | undefined>,
  ])
  if (!old?.room || (there?.room && there.room !== old.room)) return undefined
  return (await identity.devices()).length ? { from, to } : undefined
}

/**
 * At start, before the mirror connects, in every process (the background
 * host's too): while a move to the named relay is due, this computer stays on
 * the relay its phones use (config.ts, holdRelay). The move, when one is due.
 */
export async function holdEnvRelay($: EngineInterface, identity: Identity): Promise<Move | undefined> {
  const move = await due($, identity)
  holdRelay(move?.to)
  return move
}

/** Takes the question for this process; false while another holds it. */
async function claim($: EngineInterface): Promise<boolean> {
  const held = await versionedStore($).get(LEASE, { isVersioned: true })
  const until = (held.value as { until?: number } | undefined)?.until ?? 0
  if (until > Date.now()) return false
  return (await versionedStore($).set(LEASE, { until: Date.now() + LEASE_MS }, { ifVersion: held.version })).isSet
}

const relayName = (base: string) => (base === PUBLIC.relayUrl ? "Afar's shared relay" : base)

/** The question, naming the address, answered on the computer only: the phones only show it (mirror/asks.ts). */
export function followQuestion(move: Move): string {
  return `AFAR_RELAY_URL names the relay at ${move.to}. It can come from your shell, your Claude Code settings or a project's ` +
    `.claude/settings.json. Move this computer and your paired phones there from ${relayName(move.from)}? They would stay ` +
    'there in every project until you move them back.'
}

/**
 * Asks the person, in a session where someone can answer (browser/index.ts,
 * canAsk), whether the phones move to the relay `AFAR_RELAY_URL` names; after
 * a yes, moves them when it answers as Afar and lets the phone app in, and
 * saves it. The line to show, or nothing when nothing was due or the question
 * was dismissed. Until a yes this computer stays where its phones are.
 */
export async function followEnvRelay($: EngineInterface, identity: Identity): Promise<Said | undefined> {
  const move = await holdEnvRelay($, identity)
  if (!move || (await $.store.get(DECLINED)) === move.to) return undefined
  if (!(await claim($))) return undefined
  const { from, to } = move
  try {
    const answer = await askAnywhere($, followQuestion(move), { options: [STAY, MOVE], header: 'Relay', phone: 'show' })
      .catch(() => undefined)
    if (answer === STAY) {
      await $.store.set(DECLINED, to)
      return { text: `Your phones stay on ${relayName(from)}, and so does this computer. To move them to ${to} later: /afar relay use ${to}` }
    }
    // Dismissed: asked again at the next start. Changed meanwhile (another terminal moved them): nothing more to do.
    const now = answer === MOVE ? await due($, identity) : undefined
    if (now?.from !== from || now.to !== to) return undefined
    const stay = (problem: string): Said => ({ text: `AFAR_RELAY_URL names ${to}, but your phones could not move there: ${problem} ` +
      `Afar stays on ${relayName(from)} for now and asks again at the next start.`, isError: true })
    const checked = await checkRelay($, to, (await loadConfig($)).appOrigin)
    if ('problem' in checked) return stay(checked.problem)
    const moved = await movePhones($, identity, from, to)
    if ('problem' in moved) return stay(moved.problem)
    await saveRelay($, to)
    holdRelay(undefined)
    // Leaving the relay on this computer turns it off once no phone still has to read the move there (off.ts).
    const off = await leftHere($, identity, from, moved.moved).catch(() => undefined)
    return { text: movedText(`${to}, the relay AFAR_RELAY_URL names`, moved.moved, moved.left) + (off ? ' ' + off : ''), isMoved: true }
  } finally {
    await versionedStore($).delete(LEASE).catch(() => {})
  }
}
