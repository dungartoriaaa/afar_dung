import type { EngineInterface } from 'claude-code'

import { relayBase } from '../bridge/http'
import { createRelayClient } from '../bridge/index'
import { createIdentity } from '../identity/index'
import { loadConfig } from '../config'
import { NET_TRIES, PUBLIC_GAP_MS, answers } from './here'
import { relayRunsHere, roomForIdentity } from './home'
import { expiryLine, netStep, publicBase, readNetStatus, waitForNet, type NetStatus } from './net'
import { obtainNet } from './net-download'
import { FIRST_IDENTITY, IDENTITY_NAME, installNetService, netBinary, netIsSetUp, netNames, netState, removeNetService } from './net-service'
import { relayOfPath, relayPaths } from './paths'
import { relayPlan, type RelayPlan } from './service'

// Several Tailscale accounts for the relay on this computer (docs/server.md):
// each account is an identity, its own afar-net node with its own state
// folder, machine name and service (net-service.ts), all publishing the one
// relay here at their own https://<name>.<tailnet>.ts.net. Every address
// reaches this computer's one room on that relay, so a pairing link on any of
// them works, and each becomes a path of this computer's (docs/relay-paths.md)
// once published. `/afar net add|list|remove` and the server script's
// `--tailscale` run these.

export type IdentityRow = { name: string; status?: NetStatus }

/**
 * What makes a published identity a path of this computer's and takes it
 * back: `addPath` and `removePath` (own-relay/paths.ts, docs/relay-paths.md),
 * the first address a relay, each other an alias of it (`same`). Each answers
 * the line to show.
 */
export type PathHooks = { add: (url: string, same?: string) => Promise<string>; remove: (url: string) => Promise<string> }

/** The relay's plan for reading identities: nothing is copied or started. */
async function planHere($: EngineInterface): Promise<RelayPlan | undefined> {
  return relayPlan($, '', (await loadConfig($)).appOrigin)
}

/** The name an identity's state folder stands for: `net` the first, `net-<name>` another. */
export function identityOf(folder: string): string | undefined {
  if (folder === 'net') return FIRST_IDENTITY
  const name = /^net-(.+)$/.exec(folder)?.[1]
  return name && name !== FIRST_IDENTITY && IDENTITY_NAME.test(name) ? name : undefined
}

/** Every identity set up here (its folder and what starts it), the first first. */
export async function identityNames($: EngineInterface, plan: RelayPlan): Promise<string[]> {
  const entries = await $.fs.list(plan.folder).catch(() => [])
  const names = entries.filter(entry => entry.kind === 'dir').map(entry => identityOf(entry.name)).filter((name): name is string => !!name)
  const kept = await Promise.all(names.map(name => netIsSetUp($, plan, name).catch(() => false)))
  return names.filter((_, i) => kept[i]).sort((a, b) => (a === FIRST_IDENTITY ? -1 : b === FIRST_IDENTITY ? 1 : a.localeCompare(b)))
}

/** Each identity with where its node stands now. */
export async function identityRows($: EngineInterface, plan?: RelayPlan): Promise<IdentityRow[]> {
  const at = plan ?? await planHere($)
  if (!at) return []
  const names = await identityNames($, at)
  const states = await Promise.all(names.map(name => readNetStatus($, at, name)))
  return names.map((name, i) => ({ name, ...(states[i] && { status: states[i] }) }))
}

/** The public address of each identity that publishes the relay now, in order. */
export async function identityUrls($: EngineInterface, plan?: RelayPlan): Promise<{ name: string; url: string }[]> {
  return (await identityRows($, plan)).flatMap(row => {
    const url = publicBase(row.status)
    return url ? [{ name: row.name, url }] : []
  })
}

/** A name for `/afar net add` without one: the first identity, then afar-2, afar-3 and on. */
export function nextName(taken: readonly string[]): string {
  if (!taken.includes(FIRST_IDENTITY)) return FIRST_IDENTITY
  for (let n = 2; ; n++) if (!taken.includes(`${FIRST_IDENTITY}-${n}`)) return `${FIRST_IDENTITY}-${n}`
}

export const NAME_PROBLEM = 'A name is up to 24 lowercase letters, digits or hyphens, such as work. It is public: never a person\'s name.'

/**
 * One identity's line, for `/afar net list` and doctor. `withSignIn` puts the
 * one-time sign-in page in it: only where the person reads it, never Claude.
 */
export function identityLine(row: IdentityRow, withSignIn: boolean, now = Date.now()): string {
  const status = row.status
  const url = publicBase(status)
  if (url) {
    const soon = expiryLine(status?.keyExpiry, now) ? ' (soon: sign in again, or turn key expiry off)' : ''
    return `- ${row.name}: ${url}, ${status?.running === false ? 'stopped' : 'published'}, key ` +
      (status?.keyExpiry ? `expires ${status.keyExpiry.slice(0, 10)}${soon}` : 'never expires')
  }
  if (!status || status.state === 'logged-out') return `- ${row.name}: signed out. /afar net add ${row.name} signs it in.`
  const step = netStep(status)
  const link = step.link && (withSignIn || !step.isSignIn) ? ` ${step.link}` : step.isSignIn ? ' Its page: /afar net list.' : ''
  return `- ${row.name}: ${step.text}${link}`
}

/** `/afar net list`: each identity, its address, health and key expiry; the sign-in pages too, for the person. */
export async function identitiesText($: EngineInterface): Promise<string> {
  const rows = await identityRows($)
  if (!rows.length) return 'No Tailscale identity here. /afar net add [name] starts one.'
  return ['Tailscale identities:', ...rows.map(row => identityLine(row, true))].join('\n')
}

export type AddDeps = {
  /** Shows a step in the pane, its link drawn as a link and a QR code. */
  progress?: (text: string, link?: string) => void
  /** Puts a line in the transcript. */
  log?: (text: string) => void
  paths?: PathHooks
  /** Told the last word once the setup ended: published, or why not. */
  done?: (text: string) => void
}

/** How long `/afar net add` waits for the first page to open before it answers; the setup goes on after. */
const FIRST_STEP_MS = 60_000
const LOOK_MS = 1000

/**
 * `/afar net add [name]`: the identity's node set up and started beside the
 * relay here (the relay set up first when it is not), answered once the
 * person has a page to open or it publishes. The wait for the sign-in goes
 * on after the answer, up to 15 minutes, then makes the address reach this
 * computer's room and a path of this computer's (`publishIdentity`).
 */
export async function addIdentity($: EngineInterface, wanted: string, deps: AddDeps = {}): Promise<string> {
  const ended: { text?: string } = {}
  const end = (text: string) => {
    ended.text ??= text
    deps.done?.(text)
    return text
  }
  if (wanted && !IDENTITY_NAME.test(wanted)) return end(NAME_PROBLEM)
  const config = await loadConfig($)
  const running = await relayRunsHere($, config.appOrigin)
  if ('text' in running) return end(running.text)
  const { plan, local } = running
  const taken = await identityNames($, plan)
  const name = wanted || nextName(taken)
  const net = await obtainNet($)
  if ('problem' in net) return end(net.problem)
  const others = taken.filter(other => other !== name)
  // Run again (a second setup, the script again), one set up already keeps running as it is.
  const isSetUp = taken.includes(name)
  const url = isSetUp ? publicBase(await readNetStatus($, plan, name)) : undefined
  // Its room and path made again where they are missing; each step keeps what is there.
  if (url) return end(await publishIdentity($, plan, local, url, deps.paths))
  void waitAndPublish($, plan, local, isSetUp ? undefined : net.binary, name, others, deps).then(end,
    () => end(`Afar couldn't set up ${name}.`))
  for (let looked = 0; looked * LOOK_MS < FIRST_STEP_MS; looked++) {
    if (ended.text) return ended.text
    const status = await readNetStatus($, plan, name)
    const step = status && status.state !== 'starting' && status.state !== 'stopped' ? netStep(status) : undefined
    if (step?.link) return `${name}: ${step.text}\n${step.link}${step.isSignIn ? '\nOpen it yourself: whoever opens it first owns this node.' : ''}`
    await $.clock.sleep(LOOK_MS)
  }
  return `${name} is starting. /afar net list shows its sign-in page.`
}

/** Starts the node (unless `binary` is undefined: it runs already) and waits for it to publish, then makes its address reach this computer (publishIdentity). */
async function waitAndPublish($: EngineInterface, plan: RelayPlan, local: string, binary: string | undefined, name: string,
  others: readonly string[], deps: AddDeps): Promise<string> {
  if (binary && await installNetService($, plan, binary, name, others) !== 'started') {
    return `Afar couldn't start ${name}.`
  }
  const published = await waitForNet($, plan, {
    name,
    progress: (text, link) => deps.progress?.(`${name}: ${text}`, link),
    log: text => deps.log?.(`${name}: ${text}`),
  })
  if ('text' in published) return published.text
  const said = await publishIdentity($, plan, local, published.base, deps.paths)
  deps.log?.(said)
  return said
}

/**
 * A published address made to reach this computer: its room there, then a
 * path (the first address a relay, each other an alias of it).
 */
export async function publishIdentity($: EngineInterface, plan: RelayPlan, local: string, base: string, paths?: PathHooks): Promise<string> {
  const config = await loadConfig($)
  const from = relayBase(config.relayUrl)
  const here = await $.store.get('relay.here').catch(() => undefined) as { base?: string } | undefined
  // The room id the phones know, made on the relay in use first when no phone paired yet: the room here takes the same id.
  await createRelayClient($, createIdentity($), config.relayUrl).ensureRoom().catch(() => undefined)
  const room = await roomForIdentity($, plan, local, base, from)
  if (room !== true) return room.text
  if (!(await answers($, base, config.appOrigin, NET_TRIES, PUBLIC_GAP_MS))) {
    return `${base} does not answer from the internet yet. /afar net list shows it once it does.`
  }
  const same = here?.base && here.base !== base ? here.base : undefined
  const path = paths && base !== from ? ' ' + await paths.add(base, same) : ''
  return `Published at ${base}.${path} A pairing link through it: /afar pair link ${base}`
}

/**
 * Publishes every identity whose node signed in while nobody waited (after
 * the 15 minutes, or a restart): the background host looks now and then.
 */
export async function settleIdentities($: EngineInterface, paths?: PathHooks): Promise<string[]> {
  const config = await loadConfig($)
  const plan = await planHere($)
  const kept = [relayBase(config.relayUrl), ...(await relayPaths($).catch(() => [])).map(entry => entry.url)]
  const said: string[] = []
  for (const { url } of plan ? await identityUrls($, plan) : []) {
    // Published: its room is here, and it is a path once hooks make paths.
    if (await $.store.get('relay.room.' + url) !== undefined && (!paths || kept.includes(url))) continue
    const running = await relayRunsHere($, config.appOrigin)
    if ('text' in running) break
    said.push(await publishIdentity($, plan!, running.local, url, paths))
  }
  return said
}

/** Signs an identity's stopped node out of its tailnet, which deletes its keys here; whether it did. */
async function signOut($: EngineInterface, plan: RelayPlan, name: string): Promise<boolean> {
  const out = await $.process.run([netBinary(plan), 'logout', '--state', netState(plan, name)], { timeoutMs: 60_000 }).catch(() => undefined)
  return out?.exitCode === 0
}

/**
 * `/afar net remove <name>`: its node stopped, what starts it removed, and
 * signed out of its tailnet, so its keys leave this computer. Its address
 * stops answering and stops being a path; the relay here and other identities stay.
 */
export async function removeIdentity($: EngineInterface, name: string, paths?: PathHooks): Promise<string> {
  const plan = await planHere($)
  if (!plan || !IDENTITY_NAME.test(name) || !(await identityNames($, plan)).includes(name)) {
    return `No identity ${name}. /afar net list shows them.`
  }
  const url = publicBase(await readNetStatus($, plan, name))
  // Phones are told first, over a path that still answers.
  const told = url && paths ? ' ' + await paths.remove(url).catch(() => '') : ''
  if (!(await removeNetService($, plan, name))) return `Afar couldn't stop ${name}.`
  const out = await signOut($, plan, name) ? ' Signed out.' : ` Remove the "${netNames(name).hostname}" machine in its tailnet.`
  return `${name} is off${url ? ` (${url})` : ''}.${out}${told.trimEnd()}`
}

/** A link's path: where it pairs, and the relay its ticket counts on (every identity's address is the relay here). */
export type LinkPath = { url: string; relay: string }

/** The paths a pairing link can use: the relay in use, each path of this computer's, then each identity's address not one yet. */
export async function linkPaths($: EngineInterface): Promise<LinkPath[]> {
  const primary = relayBase((await loadConfig($)).relayUrl)
  const [kept, identities] = await Promise.all([relayPaths($).catch(() => []), identityUrls($)])
  const urls = [...new Set([...kept.map(entry => entry.url), ...identities.map(({ url }) => url)])].filter(url => url !== primary)
  const isIdentity = (url: string) => identities.some(row => row.url === url)
  return [{ url: primary, relay: primary }, ...urls.map(url => {
    const relay = relayOfPath(kept, url)
    return { url, relay: isIdentity(relay) ? 'here' : relay }
  })]
}

/** The path `via` names, by its address or its identity's name; the relay in use when it names none. */
export async function linkPath($: EngineInterface, via?: string): Promise<LinkPath | undefined> {
  const paths = await linkPaths($)
  if (!via) return paths[0]
  const named = IDENTITY_NAME.test(via) ? (await identityUrls($)).find(row => row.name === via)?.url : undefined
  const url = named ?? relayBase(via)
  return paths.find(path => path.url === url)
}
