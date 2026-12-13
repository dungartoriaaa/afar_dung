import type { EngineInterface } from 'claude-code'

import { TOOL_PREFIX } from '../browser/tools'
import { loadConfig } from '../config'
import { askAnywhere } from '../mirror/asks'
import { currentRelay } from '../route'
import { relayHere } from './flow'
import { HERE_KEY } from './home'
import { currentNetStep, expiryLine, netStep, netStepAfter, netWaits, readNetStatus, type NetStep } from './net'
import { netBinary } from './net-service'
import { hereInUse, netSignedInHere, relayOff } from './off'
import { setUpRelay } from './pane'
import { relayPlan } from './service'
import { afarLines } from '../log-lines'

// No server at all, as Claude checks and sets it up when the person asks in
// plain words ("make Afar work without any server"): what net_status,
// net_setup and relay_setup_here do (declared and served with the other relay
// tools, tools.ts). The relay on this computer is published by Afar's
// built-in Tailscale node (net.ts) or the Tailscale app; net_setup asks the
// person on this computer before it changes anything.

type Reply = { result: string } | { deny: string }

/** How long net_setup waits for the person's yes and the first page to open before it answers. */
const ANSWER_WAIT_MS = 5 * 60_000
const LOOK_MS = 1000

/** net_status or net_setup, once Claude Code's rules let the call go on. */
export async function serveNetTool($: EngineInterface, request: Record<string, unknown> & { tool: string }): Promise<Reply> {
  try {
    if (request.tool === TOOL_PREFIX + 'net_status') return { result: await netStatusText($) }
    if (request.way === 'off') return await turnRelayOff($)
    return await setUpNet($, request.way !== 'app')
  } catch {
    return { deny: "Afar couldn't do that, so nothing changed." }
  }
}

/** The relay's folder as this computer has it, for reading the node; nothing is copied or started. */
async function planHere($: EngineInterface) {
  return relayPlan($, '', (await loadConfig($)).appOrigin)
}

/** What net_status answers: the node, the relay here, and which relay the phones use. */
export async function netStatusText($: EngineInterface): Promise<string> {
  const [now, here, plan] = await Promise.all([currentRelay($), $.store.get(HERE_KEY) as Promise<{ base?: string; builtIn?: boolean } | undefined>,
    planHere($)])
  const step = currentNetStep()
  const lines = step ? [`A setup is waiting on the person: ${stepForClaude(step)}`] : []
  const hasNode = plan !== undefined && await $.fs.exists(netBinary(plan)).catch(() => false)
  const status = hasNode ? await readNetStatus($, plan) : undefined
  if (!status || status.state === 'logged-out') {
    lines.push("Afar's built-in Tailscale node is not set up on this computer. net_setup sets it up; it asks the person first.")
  } else if (status.state === 'ready' || status.state === 'stopped') {
    const where = status.url ? ` at ${status.url}` : ''
    lines.push(status.running ? `Afar's built-in Tailscale node publishes the relay here${where}.`
      : `Afar's built-in Tailscale node is stopped${where}; it starts again at the next login, or with net_setup.`)
    const expiry = expiryLine(status.keyExpiry)
    if (expiry) lines.push(expiry)
  } else if (!step) {
    lines.push(`Afar's built-in Tailscale node: ${stepForClaude(netStep(status))}`)
  }
  if (here?.base && (!here.builtIn || status?.state === 'ready')) {
    lines.push(`The relay on this computer is published at ${here.base}${here.builtIn ? " by Afar's built-in Tailscale" : ' by the Tailscale app'}.`)
  }
  lines.push(`The phones use ${now.relayUrl}${here?.base === now.relayUrl ? ', the relay on this computer' : ''}.`)
  return lines.join('\n')
}

/**
 * A step as Claude reads it: the Funnel and admin pages by address, which
 * only a tailnet admin signed in can use; the one-time sign-in page never,
 * only where the person finds it.
 */
export function stepForClaude(step: NetStep): string {
  if (step.isSignIn) return `${step.text} The sign-in page is in the Afar pane on this computer, as a link and a QR code.`
  return step.link ? `${step.text} Page: ${step.link}` : step.text
}

/**
 * Starts the same setup as /afar relay's "On this computer, no server", in
 * the background, and answers once the person has a page to open or the
 * setup ended (a no, a problem, or done). The setup goes on after the answer
 * and moves the phones by itself.
 */
export async function setUpNet($: EngineInterface, builtIn: boolean): Promise<Reply> {
  const end: { said?: { text: string } } = {}
  const before = netWaits()
  void setUpRelay($, deps => relayHere($, deps, undefined, { builtIn }))
    .then(said => { end.said = said }, () => { end.said = { text: "Afar couldn't set the relay up here." } })
  for (let looked = 0; looked * LOOK_MS < ANSWER_WAIT_MS; looked++) {
    // A problem is a result too, as relay_setup answers it: its words say what to do.
    if (end.said) return { result: end.said.text }
    const step = netStepAfter(before)
    if (step?.link) {
      const shown = step.isSignIn ? '' : '\nThe Afar pane on this computer shows the page as a link and a QR code.'
      return { result: `${stepForClaude(step)}${shown} Ask the person to open the page shown in the Afar pane and finish there; ` +
        'never ask them for its address, and do not sign in for them. Afar keeps waiting up to 15 minutes, then makes the room ' +
        'and moves the paired phones by itself. Call net_status to follow.' }
    }
    await $.clock.sleep(LOOK_MS)
  }
  return { result: 'Afar is still setting up the relay on this computer, or waiting for the person to answer its question there. Call net_status to follow.' }
}

/** The day the transcript last carried a reminder about the built-in node. */
const REMINDED = 'net.reminded'

/**
 * At a session's start, once a day at most: when the built-in node publishes
 * the relay here and needs the person again (its key expired, Funnel turned
 * off) or its key expires within a month, the transcript says so with the
 * page to open, so the relay never stops answering without a word.
 */
export async function remindAboutNet($: EngineInterface, now = Date.now()): Promise<void> {
  const here = await $.store.get(HERE_KEY) as { builtIn?: boolean } | undefined
  if (!here?.builtIn) return
  const day = new Date(now).toISOString().slice(0, 10)
  if (await $.store.get(REMINDED) === day) return
  const plan = await planHere($)
  const status = plan && await readNetStatus($, plan)
  if (!status) return
  const step = netStep(status)
  const line = status.state === 'ready' ? expiryLine(status.keyExpiry, now)
    : status.state.startsWith('needs-') ? step.text + (step.link ? `\n${step.link}` : '') : undefined
  if (!line) return
  await $.store.set(REMINDED, day)
  afarLines.add(`Afar's relay on this computer: ${line}`)
  $.ui.log(`Afar's relay on this computer: ${line}`)
}

export const OFF_QUESTION = 'Afar will turn off its relay on this computer: stop it and what publishes it with Tailscale ' +
  'Funnel, and remove what starts them at login. Its rooms stay in its folder. Go ahead?'
export const TURN_OFF = 'Turn it off'
export const TURN_OFF_SIGN_OUT = 'Turn it off and sign out'

/**
 * net_setup's off: the relay on this computer turned off as /afar relay off
 * does (off.ts), after the person's yes; never while the phones use it. The
 * built-in node signs out only when the person picks that answer.
 */
async function turnRelayOff($: EngineInterface): Promise<Reply> {
  if (await hereInUse($)) {
    const now = await currentRelay($)
    return { deny: `The phones use ${now.relayUrl}, the relay on this computer. Move them first (relay_setup, or /afar relay reset); ` +
      'it then turns off by itself once each phone has switched.' }
  }
  const options = ['No', TURN_OFF, ...(await netSignedInHere($) ? [TURN_OFF_SIGN_OUT] : [])]
  // It can sign the node out too, which only the computer decides (off.ts): the phones only show it.
  const yes = await askAnywhere($, OFF_QUESTION, { options, header: 'Relay', phone: 'show' }).catch(() => 'No')
  if (yes !== TURN_OFF && yes !== TURN_OFF_SIGN_OUT) return { deny: 'The person did not turn it off, so nothing changed.' }
  const said = await setUpRelay($, deps => relayOff($, deps, yes === TURN_OFF_SIGN_OUT))
  return said.isError ? { deny: said.text } : { result: said.text }
}
