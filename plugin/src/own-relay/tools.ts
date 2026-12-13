import type { EngineInterface, On, ToolSpec } from 'claude-code'

import { TOOL_PREFIX } from '../browser/tools'
import { features } from '../compat/features'
import { createIdentity } from '../identity/index'
import { currentRelay, relayStatusText } from '../route'
import { askToUse, ownCloudflare, relayFlow } from './flow'
import { serveNetTool, setUpNet } from './net-tool'
import { setUpRelay } from './pane'
import { NOBODY_HERE } from '../setup/serve'
import { deniedByRules } from '../tool-rules'

// The relay as Claude can ask about it and set it up when the person asks in
// plain words ("set up my own Afar relay", "is the shared relay busy"). Served
// at tool.call after Claude Code's deny rules (src/tool-rules.ts), as the
// browser tools are; relay_setup, relay_setup_here and net_setup ask the
// person themselves before they change anything (net-tool.ts serves the
// no-server ones), the safe answer first, and refuse where nobody can answer:
// an SDK program or another mod that picks a question's first option must not
// install a login item or open a public port.

export type RelayToolName = 'relay_status' | 'relay_setup' | 'relay_setup_here' | 'net_status' | 'net_setup'

function input(properties: Record<string, unknown>): Record<string, unknown> {
  return { type: 'object', properties, required: [], additionalProperties: false }
}

export const RELAY_TOOLS: readonly { name: RelayToolName; description: string; inputSchema: Record<string, unknown> }[] = [
  {
    name: 'relay_status',
    description: "Check Afar's relay on this computer, the server the phone and the computer meet through: its address, whether " +
      "it is Afar's shared relay (the quick start, whose free day everyone shares), the person's own, or set by AFAR_RELAY_URL, how " +
      "full its day is and this computer's share of it, and whether live updates to open phones are paused. Changes nothing and " +
      'asks nothing.',
    inputSchema: input({}),
  },
  {
    name: 'relay_setup',
    description: "Set up a relay of the person's own for Afar, free and with a whole day to itself, and move the paired phones to " +
      'it with no new scan. It asks the person on this computer before it changes anything. Without arguments it asks where the ' +
      'relay should run: on this computer with no server (Tailscale Funnel, what relay_setup_here sets up), their own free ' +
      'Cloudflare account (Afar signs them in in the browser and deploys it, about 2 minutes), Docker on this computer or a ' +
      'server, or an address they have. way "cloudflare" goes straight to the Cloudflare setup. address moves to a relay that ' +
      'already runs (one they deployed on a server: give its https address, or its plain http address on a private network such as ' +
      'http://10.0.0.5:8080 inside a company network without a domain). A relay that asks for an access key gets it from the ' +
      'person in a question on this computer: never ask for the key, pass it or repeat it. Use it when the person asks for ' +
      'their own relay or says the shared relay is busy, full or slow.',
    inputSchema: input({
      way: { type: 'string', enum: ['choose', 'cloudflare'], description: 'choose (the default) asks where; cloudflare sets up their own Cloudflare relay.' },
      address: { type: 'string', description: "A relay's https address, such as https://relay.example.com, or its plain http address " +
        'on a private network, such as http://10.0.0.5:8080, to move to.' },
    }),
  },
  {
    name: 'relay_setup_here',
    description: "Set up Afar's relay on this computer, with no server: it runs Afar's relay in the background here (started again at " +
      "each login), publishes it at this computer's own https://<machine>.<tailnet>.ts.net address with Tailscale Funnel, and moves " +
      'the paired phones there without a new scan. It asks the person before changing anything. Without the Tailscale app it uses ' +
      'the Tailscale node built into Afar, as net_setup does, and answers once the Afar pane shows the person the Tailscale page ' +
      'to open. When Funnel is off for ' +
      'the tailnet, or Tailscale must be installed or signed in, it answers with the one link or command that fixes it: run a ' +
      'command only once the person agrees, and leave signing in and approving Funnel to them. Afar goes on by itself once that ' +
      'is done; net_status follows it.',
    inputSchema: input({}),
  },
  {
    name: 'net_status',
    description: "Check Afar's no-server mode on this computer: whether the relay here is published by Afar's built-in " +
      'Tailscale node (no Tailscale app needed), its stable public https://<name>.<tailnet>.ts.net address, a Tailscale sign-in or ' +
      'Funnel page still waiting for the person, when Tailscale will ask this computer to sign in again, and which relay the ' +
      'phones use now. Changes nothing and asks nothing.',
    inputSchema: input({}),
  },
  {
    name: 'net_setup',
    description: 'Make Afar work with no server at all: Afar runs its relay on this computer, starts it again at each login, ' +
      'publishes it at a stable public https address with a Tailscale node built into Afar (a free Tailscale account, no Tailscale ' +
      'app), and moves the paired phones there with no new scan. Use it when the person asks to make Afar work without any server, ' +
      'without the shared relay or Cloudflare, or for the most stable connection. It asks the person on this computer first. The ' +
      'Afar pane on this computer then shows the Tailscale sign-in page as a link and a QR code (the result never carries its ' +
      "address, which is the person's alone): ask the person to open it there and sign in, " +
      'and if Tailscale then asks to turn on HTTPS and Funnel, that is one click on its page. Signing in is theirs to do. Afar ' +
      'finishes and moves the phones by itself; call net_status to follow. way "app" uses the Tailscale app on this computer ' +
      'instead. way "off" turns the relay on this computer off once the phones use another relay: it stops the relay and what ' +
      "publishes it (the built-in node, or the Tailscale app's Funnel for it), removes what starts them at login, and signs the " +
      'built-in node out only if the person chooses that.',
    inputSchema: input({
      way: { type: 'string', enum: ['built-in', 'app', 'off'], description: 'built-in (the default), app, or off.' },
    }),
  },
]

export const RELAY_TOOL_NAMES = RELAY_TOOLS.map(tool => `${TOOL_PREFIX}${tool.name}` as const)

/** The tools that change this computer or the phones' relay, each after the person's answer. */
const CHANGING: readonly string[] = ['relay_setup', 'relay_setup_here', 'net_setup'].map(name => TOOL_PREFIX + name)

/** Whether someone can answer on this computer in this process's session (browser/index.ts, canAsk); set at each session.start. */
const session: { isPersonHere: boolean } = { isPersonHere: false }

/** What relay_status answers: the relay, its day and this computer's share of it. */
async function statusText($: EngineInterface): Promise<string> {
  const devices = await createIdentity($).devices().catch(() => [])
  return relayStatusText({ ...await currentRelay($), phoneCount: devices.length })
}

/** Serves the relay tools at tool.call, after the person's deny rules. */
export function installRelayTools(on: On): void {
  on('tool.call', { tool: [...RELAY_TOOL_NAMES] }, async ($, e) => {
    const request = e as unknown as Record<string, unknown> & { tool: string }
    return (await deniedByRules($, request, session.isPersonHere) ?? await serveRelayTool($, request, session.isPersonHere)) as never
  })
}

/**
 * At a session's start (not the background host's): notes whether someone
 * can answer here and, if so, declares the tools.
 */
export async function startRelayTools($: EngineInterface, isPersonHere: boolean): Promise<void> {
  session.isPersonHere = isPersonHere
  if (isPersonHere) await registerRelayTools($)
}

/**
 * Serves a relay tool once Claude Code's rules let the call go on.
 * relay_setup runs the same setup `/afar relay` and the pane's Setup row
 * start, and relay_setup_here that setup's first answer, answering as soon as
 * the person has a Tailscale page to open (net-tool.ts); each asks the person first.
 */
export async function serveRelayTool($: EngineInterface, request: Record<string, unknown> & { tool: string }, isPersonHere: boolean):
  Promise<{ result: string } | { deny: string }> {
  try {
    if (CHANGING.includes(request.tool) && !isPersonHere) {
      const command = request.way === 'off' ? '/afar relay off' : '/afar relay'
      return { deny: `${NOBODY_HERE}, and the relay changes only after the person answers on this computer. Ask them to type ` +
        `${command} in Claude Code in a terminal or in Claude Desktop.` }
    }
    if (request.tool === TOOL_PREFIX + 'relay_status') return { result: await statusText($) }
    if (request.tool === TOOL_PREFIX + 'relay_setup_here') return await setUpNet($, false)
    if (request.tool === TOOL_PREFIX + 'net_status' || request.tool === TOOL_PREFIX + 'net_setup') return await serveNetTool($, request)
    const address = typeof request.address === 'string' && request.address.trim() ? request.address.trim() : undefined
    const isCloudflare = request.way === 'cloudflare'
    const said = await setUpRelay($, deps => address ? askToUse($, deps, address)
      : isCloudflare ? ownCloudflare($, deps) : relayFlow($, deps))
    return { result: said.text }
  } catch {
    return { deny: "Afar couldn't do that, so nothing changed." }
  }
}

/** Declares the relay tools for this session, from 2.1.328 as the browser tools are. */
export async function registerRelayTools($: EngineInterface): Promise<boolean> {
  if (!(await features($)).toolRun) return false
  try {
    for (const tool of RELAY_TOOLS) {
      await $.tool.register({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema } as ToolSpec)
    }
    return true
  } catch {
    return false
  }
}
