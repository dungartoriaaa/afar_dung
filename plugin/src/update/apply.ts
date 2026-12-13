import type { EngineInterface } from 'claude-code'

import { host } from '../compat/host'
import { versionedStore } from '../compat/store'
import { claudeCommand, runningEngine, windowsProgram } from '../launch/terminal'
import { installedVersion, installKind, SWITCH_STEPS, type Install } from './install'
import { isNewer, latestRelease, runningVersion } from './release'
import { markReload } from './reload'

// `/afar update` and a phone's Update (docs/updating.md): Claude Code's
// own CLI updates the marketplace and the plugin, the same commands a person
// would type, run with the Claude Code this session runs on (else `claude` on
// PATH). Claude Code installs the new version beside the old one in its plugin
// cache and keeps the plugin's data folder and `$.store` (both live outside
// the versioned cache), so pairings, the computer's keys, sessions, settings,
// accounts and the relay choice stay. Then every open session picks up the new
// code when it is idle (reload.ts), and the first session on the new code
// brings the relay on this computer up to it (own-relay/upgrade.ts).
// Nothing here signs in, reads credentials or changes settings.

/** One update at a time on this computer, whichever session or phone asked. */
export const UPDATE_LEASE_KEY = 'update.lease'
/** Longer than both commands can take together. */
export const UPDATE_LEASE_MS = 5 * 60_000
const COMMAND_MS = 120_000
/** Added to the commands' environment: git and Git Credential Manager never prompt. */
const QUIET_GIT = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }

export type Outcome =
  | { step: 'reloading'; version: string }
  | { step: 'current'; version?: string }
  | { step: 'failed'; reason: 'no-claude' | 'not-github' | 'busy' | 'failed'; detail?: string }

/** The program and the words before `plugin ...` that run Claude Code's CLI; undefined when none is found. */
export async function cliCommand($: EngineInterface): Promise<string[] | undefined> {
  const running = await runningEngine($).catch(() => undefined)
  if (running) return [running]
  const claude = await claudeCommand($).catch(() => undefined)
  if (!claude) return undefined
  if (!(await host($)).isWindows || !/\.(cmd|bat)$/i.test(claude)) return [claude]
  // An npm install's .cmd wrapper: its executable where there is one, else cmd.exe, safe here as every word is fixed.
  const program = await windowsProgram($, claude, true)
  if (program) return [program]
  const root = (await $.env.get('SystemRoot').catch(() => undefined)) || 'C:\\Windows'
  return [root + '\\System32\\cmd.exe', '/d', '/c', claude]
}

type Lease = { owner: string; until: number }

async function take($: EngineInterface, owner: string, now = Date.now()): Promise<boolean> {
  const held = await versionedStore($).get(UPDATE_LEASE_KEY, { isVersioned: true })
  const lease = held.value as Lease | undefined
  if (lease && lease.until > now) return false
  return (await versionedStore($).set(UPDATE_LEASE_KEY, { owner, until: now + UPDATE_LEASE_MS }, { ifVersion: held.version })).isSet
}

async function release($: EngineInterface, owner: string): Promise<void> {
  const held = await versionedStore($).get(UPDATE_LEASE_KEY, { isVersioned: true })
  if ((held.value as Lease | undefined)?.owner === owner) await versionedStore($).delete(UPDATE_LEASE_KEY, { ifVersion: held.version })
}

/** The last lines a command wrote, for the person: never more than a few hundred characters. */
function said(ran: { stdout: string; stderr: string }): string {
  const text = (ran.stderr.trim() || ran.stdout.trim()).split(/\r?\n/).slice(-3).join(' ').trim()
  return text.length > 300 ? text.slice(0, 297) + '...' : text
}

/** Updates Afar on this computer and asks every session to reload; what happened. */
export async function updateAfar($: EngineInterface): Promise<Outcome> {
  const install = await installKind($)
  if (install.kind !== 'github') return { step: 'failed', reason: 'not-github' }
  const owner = crypto.randomUUID()
  if (!(await take($, owner).catch(() => false))) return { step: 'failed', reason: 'busy' }
  try {
    return await updateHeld($, install)
  } finally {
    await release($, owner).catch(() => {})
  }
}

async function updateHeld($: EngineInterface, install: Extract<Install, { kind: 'github' }>): Promise<Outcome> {
  const cli = await cliCommand($)
  if (!cli) return { step: 'failed', reason: 'no-claude' }
  const id = `${install.plugin}@${install.marketplace}`
  for (const words of [['plugin', 'marketplace', 'update', install.marketplace], ['plugin', 'update', id]]) {
    // No prompt may wait on a person nobody shows it to: git fails instead of asking for a sign-in.
    const ran = await $.process.run([...cli, ...words], { timeoutMs: COMMAND_MS, env: QUIET_GIT }).catch((error: unknown) => ({
      exitCode: -1, stdout: '', stderr: error instanceof Error ? error.message : String(error),
    }))
    if (ran.exitCode !== 0) return { step: 'failed', reason: 'failed', detail: `claude ${words.join(' ')}: ${said(ran) || 'exit ' + ran.exitCode}` }
  }
  const [installed, running] = await Promise.all([installedVersion($, install, isNewer), runningVersion($)])
  if (!installed || !isNewer(installed, running)) return { step: 'current', ...(running && { version: running }) }
  await markReload($, installed)
  return { step: 'reloading', version: installed }
}

/** What `/afar update` says for an outcome; `latest` the release GitHub serves, when known. */
export function outcomeText(outcome: Outcome): string {
  switch (outcome.step) {
    case 'reloading':
      return `Updated Afar to ${outcome.version}. Each open session picks it up when it is idle, and the relay on this computer follows; ` +
        'pairings, sessions and settings stay.'
    case 'current':
      return `Afar is up to date${outcome.version ? ` (${outcome.version})` : ''}.`
    case 'failed':
      return failedText(outcome.reason, outcome.detail)
  }
}

const MANUAL = 'To update by hand: claude plugin marketplace update afar, then claude plugin update afar@afar, ' +
  'then /reload-plugins in each open session.'

function failedText(reason: Extract<Outcome, { step: 'failed' }>['reason'], detail?: string): string {
  switch (reason) {
    case 'not-github':
      return `This Afar was not installed from the GitHub marketplace, so it cannot update itself. To switch and keep your pairings: ${SWITCH_STEPS}.`
    case 'busy':
      return 'Afar is already updating on this computer; the session that started it says when it is done.'
    case 'no-claude':
      return `Afar couldn't find Claude Code's command on this computer, so nothing changed. ${MANUAL}`
    case 'failed':
      return `Afar couldn't update${detail ? ` (${detail})` : ''}, so it runs as before. ${MANUAL}`
  }
}

/** Whether a newer Afar is released than this process runs; the versions, else undefined. Looks again past `gapMs`. */
export async function newerRelease($: EngineInterface, gapMs?: number): Promise<{ running: string; latest: string } | undefined> {
  const [latest, running] = await Promise.all([latestRelease($, gapMs).catch(() => undefined), runningVersion($)])
  return latest && running && isNewer(latest, running) ? { running, latest } : undefined
}
