import type { EngineInterface } from 'claude-code'

import { features } from '../compat/features'
import { afarLines } from '../log-lines'

/**
 * Dim lines in the computer's transcript for the person at it, most saying
 * what a phone did (ux.md: "afar: sent from iPhone", "afar: allowed on
 * iPhone"). The model never reads them and the phones skip Afar's own rows
 * (stream.ts), so the line alone matters: a notice where the terminal draws
 * one, else (`noticesUndrawn`, compat/features.ts) a `$.ui.log` line, which
 * the engine puts after "afar: " itself. Never both, which an older build
 * would draw twice. A host that cannot say its version keeps the notice.
 */
export async function noteOnComputer($: EngineInterface, text: string): Promise<void> {
  afarLines.add(text)
  try {
    const engine = await features($)
    if (engine.isKnown && engine.noticesUndrawn) $.ui.log(text)
    else await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: 'afar: ' + text }] } })
  } catch { /* A note is a courtesy; the action it describes already happened. */ }
}

const WELCOMED = 'welcome.shown'
const WELCOME = 'ready. Type /afar to pair your phone.'

/**
 * The one line after install (ux.md, first run): shown in the first session
 * with no phone paired, once per computer. Two sessions starting together may
 * both show it; that costs a repeated line, not a missing one.
 */
export async function welcomeOnce($: EngineInterface, hasPhones: boolean): Promise<void> {
  if (hasPhones || (await $.store.get(WELCOMED)) === true) return
  await $.store.set(WELCOMED, true)
  await noteOnComputer($, WELCOME)
}

/** "iPhone" from a pairing label like "iPhone · Safari". */
export function phoneName(label: string | undefined): string {
  return label?.split(' · ')[0]?.trim() || 'your phone'
}

/** Prompts phones have submitted that Claude Code has not taken yet, oldest first. */
type Sender = { text: string; name: string; at: number }
const senders: Sender[] = []
const SENDERS_MAX = 20
// A prompt queued behind a long turn is taken when that turn ends; one never taken (it entered a
// running turn unheard) must not name a phone for the same words typed on the computer much later.
const SENDER_KEPT_MS = 30 * 60_000

export function rememberSender(text: string, name: string): Sender {
  const sender = { text, name, at: Date.now() }
  senders.push(sender)
  if (senders.length > SENDERS_MAX) senders.shift()
  return sender
}

/** The phone that sent this text, once and oldest first: two phones sending the same words each get their own. */
export function takeSender(text: string): string | undefined {
  const index = senders.findIndex(s => s.text === text && Date.now() - s.at < SENDER_KEPT_MS)
  return index < 0 ? undefined : senders.splice(index, 1)[0]!.name
}

/** A submission refused before Claude Code took it: its entry goes, and no other. */
export function dropSender(sender: Sender) {
  const index = senders.indexOf(sender)
  if (index >= 0) senders.splice(index, 1)
}
