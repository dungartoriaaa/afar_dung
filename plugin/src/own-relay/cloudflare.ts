import type { EngineInterface } from 'claude-code'

import { forgetRelayKey, relayKey, saveRelayKey } from '../bridge/relay-key'
import { obtainHelper } from '../browser/core-download'
import { dataFolder } from '../browser/folders'
import { host } from '../compat/host'
import { b64urlEncode } from '../vendor/deps.js'
import { phoneOrigins } from './app-origin'
import { checkRelay, type RelayCheck } from './check'
import { findNode, runNode, WRANGLER_NPX, type Ran, type Via } from './node'
import { CLOUDFLARE_STEPS, type Stage } from './steps'

// A relay on the person's own free Cloudflare account, set up by Afar after
// their yes (flow.ts): the relay bundled into the plugin (relay-bundle/, made
// by scripts/build.mjs) is written to the plugin's data folder and deployed
// from there with Wrangler. Wrangler signs the person in in their browser and
// keeps its own token; Afar never reads, prints or stores it. The phone app
// goes up with it (written by afar-core into app/ beside the Worker), so the
// relay serves the app on its own address; without the helper it goes up
// without the app and phones keep using the hosted one.

/** What Afar keeps of the person's Cloudflare relay, so setting it up again updates the same one. */
const KEPT = 'relay.cloudflare'
type Kept = { name: string; accountId?: string }

const BUNDLE = 'relay-bundle'
/** Fetching Wrangler the first time, then the upload. */
const DEPLOY_MS = 300_000
/** The person signs in, or makes an account, in the browser. */
const LOGIN_MS = 600_000
/** afar-core writing the app's files, a few MB, beside the Worker. */
const APP_WRITE_MS = 60_000
/** A new workers.dev name can take a few minutes to answer. */
const ANSWER_TRIES = 60
const ANSWER_GAP_MS = 2000

/**
 * What Wrangler is told. No colors, so its output reads plainly; no usage
 * reports. CLAUDECODE empty: Wrangler acts on its own when it sees an agent
 * (it names the account's workers.dev subdomain after the folder), and that
 * account-wide name is the person's to choose.
 */
const WRANGLER_ENV = { NO_COLOR: '1', FORCE_COLOR: '0', WRANGLER_SEND_METRICS: 'false', CLAUDECODE: '' }

/**
 * Said after a deploy: Wrangler's sign-in gives it the whole Cloudflare
 * account and stays on this computer, and Afar needs it again only to update
 * the relay, so the person is told how to end it.
 */
export const WRANGLER_SIGN_OUT = "Wrangler, Cloudflare's tool, stays signed in to your Cloudflare account on this computer; " +
  `Afar needs it again only to update this relay. To sign it out: npx ${WRANGLER_NPX.join(' ')} logout`

/** A Worker name of the person's own: `afar-relay-` and six letters or digits. */
export function workerName(random: Uint8Array = crypto.getRandomValues(new Uint8Array(6))): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return 'afar-relay-' + Array.from(random, n => letters[n % letters.length]).join('')
}

const isName = (name: unknown): name is string => typeof name === 'string' && /^afar-relay-[a-z0-9]{6}$/.test(name)

/**
 * The bundle's wrangler.toml with this relay's name and the phone app it lets
 * in; only the top-level name changes. Without the app's files its [assets]
 * section goes, as Wrangler refuses a missing folder.
 */
export function relayToml(template: string, name: string, appOrigin: string, hasApp = true): string {
  const sections = template.split(/\n(?=\[)/)
  const kept = hasApp ? sections : sections.filter(section => !section.startsWith('[assets]'))
  return kept.join('\n').replace(/^name = .*$/m, `name = "${name}"`)
    .replace(/^ALLOWED_APP_ORIGINS = .*$/m, () => `ALLOWED_APP_ORIGINS = ${JSON.stringify(appOrigin)}`)
}

/** What one `wrangler deploy` came to. */
export type Deployed =
  | { url: string }
  | { login: true }
  | { accounts: { name: string; id: string }[] }
  /** The account has no workers.dev name yet: the page that picks one. */
  | { subdomain: string }
  | { problem: string }

/** Reads Wrangler's output; only the address, the account list or the first error line is taken from it. */
export function readDeploy(ran: Ran | undefined, name: string): Deployed {
  if (!ran) return { problem: "Afar couldn't start npx, so nothing changed." }
  const text = (ran.stdout + '\n' + ran.stderr).replace(/\x1b\[[0-9;]*m/g, '')
  if (ran.exitCode === 0) {
    const url = new RegExp(`https://${name}\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.workers\\.dev`).exec(text)?.[0]
    return url ? { url } : { problem: 'Cloudflare took the relay but gave no workers.dev address for it.' }
  }
  if (/Not logged in|You are not authenticated/i.test(text)) return { login: true }
  if (/More than one account available/i.test(text)) {
    const accounts = [...text.matchAll(/^\s*`(.+?)`: `([0-9a-f]{32})`\s*$/gm)].map(m => ({ name: m[1]!, id: m[2]! }))
    if (accounts.length) return { accounts }
  }
  const onboarding = /https:\/\/dash\.cloudflare\.com\/[0-9a-f]{32}\/workers\/onboarding/.exec(text)?.[0]
  if (onboarding && /workers\.dev subdomain/i.test(text)) return { subdomain: onboarding }
  const error = /\[ERROR\]\s*(.+)/.exec(text)?.[1]?.trim() ?? text.trim().split('\n').at(-1)?.trim()
  return { problem: 'Cloudflare did not take the relay' + (error ? ': ' + error.slice(0, 200) : '.') }
}

type Ask = (question: string, options: string[]) => Promise<string>
export type CloudflareDeps = {
  /** One line for the pane while a step runs. */
  progress: (text: string) => void
  ask: Ask
  appOrigin: string
  /** Aborts once the person left the setup (own-relay/first.ts): no deploy starts after it. */
  signal?: AbortSignal
  /** Marks the step under way on the pane's checklist (steps.ts). */
  stage?: Stage
}
export type CloudflareResult = { base: string } | { problem: string; noNode?: true }

/** The folder the relay is deployed from: the plugin's data folder, else this install's private temp folder. */
async function bundleFolder($: EngineInterface): Promise<string | undefined> {
  const data = await dataFolder($).catch(() => undefined)
  return data && data + (await host($)).separator + 'own-relay'
}

/** Writes the Worker and its wrangler.toml there; false when they could not be read or written. */
async function writeBundle($: EngineInterface, folder: string, name: string, appOrigin: string, hasApp: boolean): Promise<boolean> {
  const { separator } = await host($)
  const from = $.plugin.root + separator + BUNDLE + separator
  try {
    const [worker, toml] = await Promise.all([$.fs.read(from + 'worker.js'), $.fs.read(from + 'wrangler.toml')])
    await $.fs.write(folder + separator + 'worker.js', worker)
    // Every app origin this computer's phones may use, the hosted app first (app-origin.ts).
    const origins = (await phoneOrigins($, appOrigin)).join(',')
    await $.fs.write(folder + separator + 'wrangler.toml', relayToml(toml, name, origins, hasApp))
    return true
  } catch {
    return false
  }
}

/** Whether afar-core said it wrote the app: `{"type":"written","files":N}` on a line of its own. */
export function wroteApp(stdout: string): boolean {
  return stdout.split(/\r?\n/).some(line => {
    try {
      const said = JSON.parse(line) as { type?: unknown; files?: unknown }
      return said.type === 'written' && typeof said.files === 'number' && said.files > 0
    } catch {
      return false
    }
  })
}

/** Writes the phone app into `<folder>/app` with afar-core (downloaded when it is not here yet); false when it could not. */
async function writeApp($: EngineInterface, folder: string): Promise<boolean> {
  const helper = await obtainHelper($).catch(() => undefined)
  if (!helper || 'problem' in helper) return false
  const { separator } = await host($)
  const ran = await $.process.run([helper.binary, 'app', 'write', folder + separator + 'app'], { timeoutMs: APP_WRITE_MS })
    .catch(() => undefined)
  return ran?.exitCode === 0 && wroteApp(ran.stdout)
}

async function keptRelay($: EngineInterface): Promise<Kept> {
  const kept = await $.store.get(KEPT).catch(() => undefined) as Kept | undefined
  if (!isName(kept?.name)) return { name: workerName() }
  return { name: kept.name, ...(typeof kept.accountId === 'string' && /^[0-9a-f]{32}$/.test(kept.accountId) && { accountId: kept.accountId }) }
}

/** Deploy and secret put must address the same Worker in the same account. */
async function wrangler($: EngineInterface, via: Via, folder: string, relay: Kept, args: string[], stdin?: string): Promise<Ran | undefined> {
  const env = { ...WRANGLER_ENV, ...(relay.accountId && { CLOUDFLARE_ACCOUNT_ID: relay.accountId }),
    ...(stdin && { WRANGLER_LOG_SANITIZE: 'true' }) }
  return runNode($, via, 'npx', [...WRANGLER_NPX, ...args], { cwd: folder, env, timeoutMs: DEPLOY_MS, ...(stdin && { stdin }) })
}

/** Wait for the deployment, or for its new access key to take effect. */
async function answering($: EngineInterface, url: string, appOrigin: string, requireKey = false): Promise<Extract<RelayCheck, { base: string }> | undefined> {
  for (let i = 0; i < ANSWER_TRIES; i++) {
    const checked = await checkRelay($, url, appOrigin)
    if ('base' in checked && (!requireKey || checked.isKeyNeeded)) return checked
    await $.clock.sleep(ANSWER_GAP_MS)
  }
  return undefined
}

/**
 * Deploys the relay to the person's Cloudflare account: signs them in when
 * Wrangler says so, asks which account when they have several and sends them
 * to pick a workers.dev name when the account has none, then waits for the
 * relay to answer. Asked for, never on its own (flow.ts asks first).
 */
export async function deployCloudflare($: EngineInterface, deps: CloudflareDeps): Promise<CloudflareResult> {
  deps.progress('Looking for Node on this computer…')
  const node = await findNode($)
  if ('problem' in node) return { problem: node.problem, noNode: true }
  const folder = await bundleFolder($)
  if (!folder) return { problem: "Afar couldn't write the relay's files, so nothing changed." }
  deps.progress('Getting the phone app ready to go up with your relay…')
  const hasApp = await writeApp($, folder)
  if (!hasApp) deps.progress('Your relay goes up without its own copy of the phone app; phones keep opening the hosted app, and the relay works the same.')
  const relay = await keptRelay($)
  if (!(await writeBundle($, folder, relay.name, deps.appOrigin, hasApp))) {
    return { problem: "Afar couldn't write the relay's files, so nothing changed." }
  }
  await $.store.set(KEPT, relay)
  let url: string | undefined
  for (let step = 0; step < 6 && !url; step++) {
    // A sign-in left in the browser runs out by itself (LOGIN_MS); nothing is deployed after it.
    if (deps.signal?.aborted) return { problem: 'Nothing changed.' }
    deps.stage?.(CLOUDFLARE_STEPS, 1, 'network')
    deps.progress(step ? 'Deploying your relay…' : 'Deploying your relay to Cloudflare. The first time takes a minute to fetch Wrangler, Cloudflare\'s tool…')
    const got = readDeploy(await wrangler($, node.via, folder, relay, ['deploy']), relay.name)
    if ('url' in got) url = got.url
    else if ('login' in got) {
      deps.stage?.(CLOUDFLARE_STEPS, 0, 'yours')
      deps.progress('Sign in to Cloudflare in the browser window that opened. No account yet? Make a free one there.')
      const login = await runNode($, node.via, 'npx', [...WRANGLER_NPX, 'login'], { cwd: folder, env: WRANGLER_ENV, timeoutMs: LOGIN_MS })
      if (login?.exitCode !== 0) return { problem: 'The Cloudflare sign-in did not finish, so nothing changed.' }
    } else if ('accounts' in got) {
      const answer = await deps.ask('Which Cloudflare account should hold your relay?', got.accounts.slice(0, 4).map(a => a.name))
        .catch(() => '')
      const account = got.accounts.find(a => a.name === answer.trim() || a.id === answer.trim())
      if (!account) return { problem: 'No Cloudflare account was chosen, so nothing changed.' }
      relay.accountId = account.id
      await $.store.set(KEPT, relay)
    } else if ('subdomain' in got) {
      const answer = await deps.ask(`Your Cloudflare account needs its free workers.dev name first. Pick one at ${got.subdomain}, ` +
        'then choose Try again.', ['Not now', 'Try again']).catch(() => 'Not now')
      if (answer !== 'Try again') return { problem: 'Nothing changed. Pick the workers.dev name, then set up the relay again.' }
    } else return got
  }
  if (!url) return { problem: 'Cloudflare did not take the relay, so nothing changed.' }
  if (deps.signal?.aborted) return { problem: 'Nothing changed.' }
  deps.stage?.(CLOUDFLARE_STEPS, 2, 'network')
  deps.progress(`Waiting for your relay at ${url} to answer…`)
  const checked = await answering($, url, deps.appOrigin)
  if (!checked) return {
    problem: `Your relay is deployed at ${url} but does not answer yet; a new workers.dev name can take a few minutes. ` +
      'Set it up again then: it updates the same relay.',
  }
  const { base } = checked
  const keptKey = await relayKey($, base)
  if (checked.isKeyNeeded && keptKey) return { base }
  if (deps.signal?.aborted) return { problem: 'Nothing changed.' }
  deps.progress('Setting the access key for your relay…')
  const key = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)))
  // Wrangler's output may echo its input. Only use the exit code.
  const put = await wrangler($, node.via, folder, relay, ['secret', 'put', 'RELAY_ACCESS_KEY', '--name', relay.name], key)
  if (put?.exitCode !== 0) return { problem: "Cloudflare did not take your relay's access key. Set up the same relay again." }
  // A retry after a propagation timeout must not mistake the obsolete key for the one just uploaded.
  if (keptKey) await forgetRelayKey($, base)
  if (!await answering($, base, deps.appOrigin, true)) return { problem: 'Your relay has not confirmed its access key yet. Set it up again.' }
  try {
    await saveRelayKey($, base, key)
  } catch {
    return { problem: "Afar couldn't save your relay's access key on this computer. Set it up again." }
  }
  return { base }
}
