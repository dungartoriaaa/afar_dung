import type { EngineInterface } from 'claude-code'

import { saveRelayKey } from '../bridge/relay-key'
import { removeFile } from '../compat/files'
import { fetchCompat } from '../compat/http'
import type { Os } from '../launch/login-item'
import { phoneOrigins } from './app-origin'
import { checkRelay } from './check'
import { existingDockerKey, KEY_FILE_LABEL, newDockerKeyFile } from './docker-key'
import { NET_WAIT_MS, startWait, tailscalePage } from './net'
import { DOCKER_STEPS, type Stage } from './steps'

// A relay of the person's own on this computer: the published image in Docker,
// opened to the internet with Tailscale Funnel when this computer is on a
// tailnet. Nothing here runs before the person said yes (own-relay/flow.ts).

export const RELAY_IMAGE = 'ghcr.io/nk-batman21/afar-relay:latest'
/** Where the container answers on this computer; Funnel publishes it on 443. */
export const RELAY_PORT = 8787
const CONTAINER = 'afar-relay'

/** The container, bound to this computer only: Funnel or a tunnel is what opens it to the phone. */
export function dockerRun(appOrigin: string, envFile: string, fileId?: string): string[] {
  return ['docker', 'run', '-d', '--name', CONTAINER, '--restart', 'unless-stopped', '--env-file', envFile,
    ...(fileId ? ['--label', KEY_FILE_LABEL + '=' + fileId] : []), '-p', `127.0.0.1:${RELAY_PORT}:8080`,
    '-e', `ALLOWED_APP_ORIGINS=${appOrigin}`, '-v', 'afar-relay:/app/data', RELAY_IMAGE]
}

export const funnelArgs = (cli: string) => [cli, 'funnel', '--bg', String(RELAY_PORT)]
export const FUNNEL_DOCS = 'https://tailscale.com/kb/1223/funnel'
/** How often a setup looks again at what the person does elsewhere: the Tailscale app, or Funnel's page. */
export const LOOK_MS = 2000
/**
 * How often a new public address is tried until it answers from the internet:
 * the first try is at once, and a new name can take a minute to reach every
 * DNS resolver, so each try after it is a short wait.
 */
export const PUBLIC_GAP_MS = 2000
/** Tries of a new public address, PUBLIC_GAP_MS apart: three minutes with the Tailscale app, ten with Afar's own node. */
export const APP_TRIES = 90
export const NET_TRIES = 300

/** What a setup shows while it waits on the person: the step with its page, the transcript line, and the person leaving it. */
export type Steps = {
  progress: (text: string, link?: string) => void
  log?: ((text: string) => void) | undefined
  signal?: AbortSignal | undefined
  /** Marks the step under way on the pane's checklist (steps.ts). */
  stage?: Stage | undefined
}

/**
 * What this computer has: Docker that answers, and a running Tailscale node's
 * public https address, or a Tailscale that is there but signed out or stopped.
 */
export type Here = { docker: boolean; tailnet?: { cli: string; address: string }; signedOut?: { cli: string } }

type Ran = { exitCode: number | null; stdout: string; stderr: string }

export async function run($: EngineInterface, argv: readonly string[], timeoutMs: number): Promise<Ran | undefined> {
  try {
    return await $.process.run(argv, { timeoutMs }) as Ran
  } catch {
    return undefined
  }
}

/** The node's own `https://<machine>.<tailnet>.ts.net`, from `tailscale status --json`; nothing else is read. */
export function tailnetAddress(json: string): string | undefined {
  try {
    const status = JSON.parse(json) as { BackendState?: unknown; Self?: { DNSName?: unknown } }
    const name = status.Self?.DNSName
    if (status.BackendState !== 'Running' || typeof name !== 'string') return undefined
    const host = name.replace(/\.$/, '').toLowerCase()
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(host) ? 'https://' + host : undefined
  } catch {
    return undefined
  }
}

/**
 * Where Tailscale's command line can be: on PATH, and where its installers put
 * it, since a Claude Code started before the install still has the old PATH.
 * The Mac App Store build keeps its command line inside the app.
 */
async function tailscaleClis($: EngineInterface): Promise<string[]> {
  const programFiles = await $.env.get('ProgramFiles').catch(() => undefined)
  return ['tailscale', ...(programFiles ? [programFiles + '\\Tailscale\\tailscale.exe'] : []),
    '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale']
}

/** The `BackendState` in what `status --json` printed, when it is Tailscale's status JSON. */
function backendState(stdout: string): string | undefined {
  try {
    const state = (JSON.parse(stdout) as { BackendState?: unknown }).BackendState
    return typeof state === 'string' ? state : undefined
  } catch {
    return undefined
  }
}

/** Lines only Tailscale's command line prints: signed out, stopped, or its service not running. */
const TAILSCALE_SAYS = /Logged out\.|NeedsLogin|Tailscale is stopped|failed to connect to local tailscale/i

/**
 * Whether a command's answer is Tailscale's own. Only that counts: a missing
 * command can end with any code (1 under Claude Desktop on Windows, with the
 * shell's "not recognized" line), and another program can have its name.
 */
export function isTailscaleAnswer(ran: Ran): boolean {
  return backendState(ran.stdout) !== undefined || TAILSCALE_SAYS.test(ran.stdout + '\n' + ran.stderr)
}

/** Tailscale's command line where one is on this computer, with what `status --json` said; changes nothing. */
export async function findTailscale($: EngineInterface, timeoutMs = 10_000): Promise<{ cli: string; status: Ran } | undefined> {
  for (const cli of await tailscaleClis($)) {
    const status = await run($, [cli, 'status', '--json'], timeoutMs)
    if (status && isTailscaleAnswer(status)) return { cli, status }
  }
  return undefined
}

/** The Tailscale app as it stands: running with its public address, there but signed out or stopped, or not found. */
export async function lookTailscale($: EngineInterface, timeoutMs = 10_000): Promise<Omit<Here, 'docker'>> {
  const found = await findTailscale($, timeoutMs)
  if (!found) return {}
  const { cli, status } = found
  const address = status.exitCode === 0 ? tailnetAddress(status.stdout) : undefined
  return address ? { tailnet: { cli, address } } : { signedOut: { cli } }
}

/** Whether Docker answers here; a pane that waits on it gives a shorter `timeoutMs`. Changes nothing. */
export async function dockerAnswers($: EngineInterface, timeoutMs = 10_000): Promise<boolean> {
  const docker = await run($, ['docker', 'version', '--format', '{{.Server.Version}}'], timeoutMs)
  return docker?.exitCode === 0 && docker.stdout.trim() !== ''
}

/** Looks, without changing anything, for Docker and Tailscale. */
export async function lookHere($: EngineInterface): Promise<Here> {
  const hasDocker = await dockerAnswers($)
  return { docker: hasDocker, ...await lookTailscale($) }
}

/** What to tell the person when Funnel did not start; `isWaitable` when it is a step they take elsewhere, after which it starts. */
function funnelProblem(said: string, os: Os): { text: string; link?: string; isWaitable?: true } {
  // Tailscale prints the page that turns Funnel on, when it is off for the tailnet.
  const page = tailscalePage(/https:\/\/login\.tailscale\.com\/\S+/.exec(said)?.[0])
  if (page) return { text: "Turn on Funnel for your tailnet: one click on Tailscale's page. Afar goes on by itself.", link: page, isWaitable: true }
  if (/access denied|permission|operator/i.test(said)) {
    return { text: 'Let this user publish the relay: run sudo tailscale set --operator=$USER once. Afar goes on by itself.', isWaitable: true }
  }
  if (os === 'mac') {
    return { text: 'Tailscale Funnel did not start. On a Mac it needs the open-source tailscaled (brew install tailscale), not the App Store ' +
      'or standalone app: https://tailscale.com/kb/1065/macos-variants' }
  }
  return { text: `Tailscale Funnel did not start. It needs HTTPS and Funnel turned on for your tailnet: ${FUNNEL_DOCS}` }
}

/**
 * Publishes the port with Funnel; undefined once it is. A step the person
 * takes elsewhere (Funnel's page, the operator) is shown once with its page,
 * and Funnel is asked again every few seconds until it starts.
 */
export async function publishFunnel($: EngineInterface, cli: string, port: number, os: Os, deps: Steps,
  stage?: { names: readonly string[]; at: number }): Promise<{ text: string; isError?: true } | undefined> {
  let shown = ''
  const wait = startWait()
  try {
    for (let read = 0; read * LOOK_MS < NET_WAIT_MS; read++) {
      if (deps.signal?.aborted) return { text: 'Nothing changed.' }
      const ran = await run($, [cli, 'funnel', '--bg', String(port)], 20_000)
      if (ran?.exitCode === 0) return undefined
      const problem = funnelProblem((ran?.stdout ?? '') + (ran?.stderr ?? ''), os)
      if (!problem.isWaitable) return { text: problem.text, isError: true }
      if (problem.text !== shown) {
        shown = problem.text
        if (stage) deps.stage?.(stage.names, stage.at, 'yours')
        wait.show({ text: problem.text, ...(problem.link && { link: problem.link }) })
        deps.progress(problem.text, problem.link)
        deps.log?.(problem.text + (problem.link ? '\n' + problem.link : ''))
      }
      await $.clock.sleep(LOOK_MS)
    }
  } finally {
    wait.end()
  }
  return { text: `Tailscale Funnel did not start within 15 minutes, so Afar stopped waiting. ${shown.replace(' Afar goes on by itself.', '')}`, isError: true }
}

export type HereResult =
  | { base: string }
  /** Running here, not yet reachable from the internet: the person gives it an https address. */
  | { local: string }
  | { problem: string; noImage?: true }

const NO_KEY = 'This Docker relay has no access key. Remove the afar-relay container and pick Docker here again.'

async function startContainer($: EngineInterface, appOrigin: string): Promise<{ problem: string; noImage?: true } | { key: string | undefined }> {
  const file = await newDockerKeyFile($).catch(() => undefined)
  if (!file) return { problem: "Afar couldn't make a private key file for the Docker relay." }
  // Every app origin this computer's phones may use, the hosted app first (app-origin.ts).
  const started = await run($, dockerRun((await phoneOrigins($, appOrigin)).join(','), file.path, file.id), 300_000)
  if (started?.exitCode === 0) return { key: file.key }
  const said = (started?.stderr ?? '') + (started?.stdout ?? '')
  // Made by an earlier run: it keeps its volume, and starts again.
  if (/already in use/i.test(said)) {
    await removeFile($, file.path)
    const again = await run($, ['docker', 'start', CONTAINER], 60_000)
    if (again?.exitCode === 0) {
      const label = await run($, ['docker', 'inspect', '--type', 'container', '--format', `{{index .Config.Labels "${KEY_FILE_LABEL}"}}`, CONTAINER], 10_000)
      return { key: label?.exitCode === 0 ? await existingDockerKey($, file.prefix, label.stdout.trim()) : undefined }
    }
  }
  if (/manifest unknown|not found|pull access denied|denied/i.test(said)) {
    await removeFile($, file.path)
    return { problem: `The relay image ${RELAY_IMAGE} is not published yet.`, noImage: true }
  }
  // A timeout can leave a container running with this file. Keep it for the next try.
  // Docker diagnostics can quote an invalid env line, including its secret.
  return { problem: 'Docker could not start the relay.' }
}

/** Waits for the relay to answer, `tries` times a few seconds apart; no longer once `signal` aborts. */
export async function answers($: EngineInterface, address: string, appOrigin: string, tries: number, gapMs: number, signal?: AbortSignal) {
  const checked = await waitForRelay($, address, appOrigin, tries, gapMs, signal)
  return checked && 'base' in checked ? checked.base : undefined
}

async function waitForRelay($: EngineInterface, address: string, appOrigin: string, tries: number, gapMs: number, signal?: AbortSignal, requireKey = false) {
  for (let i = 0; i < tries && !signal?.aborted; i++) {
    const checked = await checkRelay($, address, appOrigin)
    if ('base' in checked || (requireKey && checked.isKeyNeeded === false)) return checked
    await $.clock.sleep(gapMs)
  }
  return undefined
}

/**
 * Starts the relay here; with Tailscale, publishes it with Funnel and waits
 * for its stable address to answer. Asked for, never on its own.
 */
export async function runHere($: EngineInterface, here: Here, appOrigin: string, os: Os, steps: Steps): Promise<HereResult> {
  steps.stage?.(DOCKER_STEPS, 0, 'network')
  const container = await startContainer($, appOrigin)
  if ('problem' in container) return container
  const local = `http://127.0.0.1:${RELAY_PORT}`
  const checked = await waitForRelay($, local, appOrigin, 40, 250, steps.signal, true)
  if (checked?.isKeyNeeded === false) return { problem: NO_KEY }
  if (!checked || !('base' in checked)) {
    // A plain probe says whether it runs at all, apart from the origin check.
    const probe = await fetchCompat($, local + '/v1/info', { timeoutMs: 5000 }).catch(() => undefined)
    return { problem: probe?.ok ? 'The relay runs, but does not let the phone app in.' : 'The relay did not start answering here.' }
  }
  if (!checked.isKeyNeeded) return { problem: 'This Docker relay did not confirm that it requires an access key. Check the relay image and try again.' }
  if (!container.key) return { problem: "Afar couldn't recover this container's key file. Restore it or remove the afar-relay container and pick Docker here again." }
  let base = local
  if (here.tailnet) {
    steps.stage?.(DOCKER_STEPS, 1)
    const funnel = await publishFunnel($, here.tailnet.cli, RELAY_PORT, os, steps, { names: DOCKER_STEPS, at: 1 })
    if (funnel) return { problem: funnel.text }
    // A new certificate can take a minute or two.
    steps.stage?.(DOCKER_STEPS, 2, 'network')
    steps.progress(`Waiting for ${here.tailnet.address} to answer…`)
    const publicRelay = await waitForRelay($, here.tailnet.address, appOrigin, APP_TRIES, PUBLIC_GAP_MS, steps.signal, true)
    if (publicRelay && !publicRelay.isKeyNeeded) return { problem: 'The Funnel address does not confirm an access key. Check that it points to this Docker relay.' }
    if (!publicRelay || !('base' in publicRelay)) return { problem: `The relay runs here, but ${here.tailnet.address} does not answer yet. Pick this again in a few minutes.` }
    base = publicRelay.base
  }
  try {
    await saveRelayKey($, base, container.key)
  } catch {
    return { problem: "Afar couldn't save the Docker relay's access key on this computer. Pick Docker here again." }
  }
  return here.tailnet ? { base } : { local }
}
