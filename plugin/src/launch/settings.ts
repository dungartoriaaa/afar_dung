import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { engineMode } from '../compat/mode'
import { EFFORT_LEVELS, isListed } from '../mirror/controls'
import { modelChoices } from '../mirror/models'
import { desktopLaunchChoices, launchModeChoices, type LaunchState, type ModeChoice } from '../mirror/modes'
import { hostKind, type HostKind } from './route'

// What a new session from the phone may start with, as Claude Code's own
// flags take it (`--model`, `--effort`, `--permission-mode`, on 2.1.287 to
// 2.1.335): offered with the projects, checked again against what this
// computer offers when the ask comes, and passed at launch.

type Row = NonNullable<Extract<Message, { type: 'projects.list' }>['settings']>[number]
type NewSession = Extract<Message, { type: 'session.new' }>

/** The flags a new session starts with; no `--permission-mode` for the computer's default. */
export type LaunchSettings = { model?: string; effort?: string; permissionMode?: string }

/** `--effort` takes the levels `/effort` does, `auto` aside: no flag is the model's own default. */
const LAUNCH_EFFORT = EFFORT_LEVELS.filter(level => level !== 'auto')

/** One plain word on any command line: no space, quote or shell character. Model names such as `opus[1m]` pass. */
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9._:[\]-]{0,99}$/

/**
 * The rows a phone shows on its new-session screen: the models the engine's
 * own menu offers, effort where `/effort` is the built-in, and the permission
 * modes a new session may start in, one row for each place it may start
 * (`environment`), this host's own first for a phone that reads one row per
 * key. Rows the engine cannot say are left out.
 */
export async function newSessionRows($: EngineInterface): Promise<Row[]> {
  const [config, listed, settings, user, policy, own] = await Promise.all([
    tried(() => $.config.list(), []), tried(() => $.command.list(), []), readSettings($), readSettings($, 'user'), readSettings($, 'policy'),
    tried(() => hostKind($), 'cli' as HostKind),
  ])
  const rows: Row[] = []
  const model = config.find(row => row.key === 'model')
  if (model?.kind === 'choice' && typeof model.value === 'string' && !model.isLocked && model.options?.length) {
    const options = model.options.filter(o => PLAIN.test(o))
    // As Claude Code's /model menu groups them; which model each alias starts is the new session's to say.
    rows.push({ key: 'model', label: model.label, kind: 'choice', value: model.value, options, choices: modelChoices(options, model.value, undefined) })
  }
  if (isListed(listed, 'effort')) rows.push({ key: 'effort', label: 'Effort', kind: 'choice', value: '', options: LAUNCH_EFFORT })
  // Desktop's start tool caps the mode at the calling session's; only a Desktop host can say its own.
  const hostMode = own === 'desktop' ? await engineMode($) : undefined
  rows.push(...modeRows(own, defaultMode(settings), launchState(settings, user, policy), hostMode))
  return rows
}

/** The mode rows of a new session, one for each place it may start, this host's own first. */
export function modeRows(own: HostKind, fallback: string, state: LaunchState, hostMode: string | undefined): Row[] {
  const terminalChoices = launchModeChoices(fallback, state)
  const terminalDefault = terminalChoices.some(c => c.value === fallback && !c.disabled) ? fallback : 'default'
  const terminal = modeRow('terminal', terminalDefault, terminalChoices)
  const desktopChoices = desktopLaunchChoices(fallback, hostMode, state.isBypassOff)
  const desktop = modeRow('desktop', desktopDefault(desktopChoices, fallback, hostMode), desktopChoices)
  return own === 'desktop' ? [desktop, terminal] : [terminal, desktop]
}

/** One place's mode row: `options` the modes a phone may pick, all an older phone reads; `choices` every mode in order. */
function modeRow(environment: StartEnvironment, value: string, choices: ModeChoice[]): Row {
  return {
    key: 'permissionMode', label: 'Permission mode', kind: 'choice', value, environment,
    options: choices.filter(c => !c.disabled).map(c => c.value), choices,
  }
}

/** The mode a Desktop start shows first: the computer's default where Desktop takes it, else the one Desktop inherits. */
function desktopDefault(choices: readonly ModeChoice[], fallback: string, hostMode: string | undefined): string {
  const offered = (value: string | undefined) => choices.some(c => c.value === value && !c.disabled)
  if (offered(fallback)) return fallback
  if (offered(hostMode)) return hostMode!
  return choices.find(c => !c.disabled)?.value ?? fallback
}

/** Where a phone asks a new session to start, as `session.new` names it. */
type StartEnvironment = 'terminal' | 'desktop'

type Settings = { permissions?: { defaultMode?: unknown; disableAutoMode?: unknown; disableBypassPermissionsMode?: unknown };
  disableAutoMode?: unknown; skipAutoPermissionPrompt?: unknown; skipDangerousModePermissionPrompt?: unknown }

async function readSettings($: EngineInterface, source?: 'user' | 'policy'): Promise<Settings | undefined> {
  const value = await tried(() => source ? $.settings.read({ source } as never) : $.settings.read(), undefined)
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Settings : undefined
}

/**
 * What the settings allow a new session to start in. Claude Code counts the
 * person's yes to Bypass permissions in the user or policy settings alone
 * (2.1.335), and to Auto in the user settings. A failed source read cannot establish consent.
 */
function launchState(effective: Settings | undefined, user: Settings | undefined, policy: Settings | undefined): LaunchState {
  return {
    isBypassOff: !effective || effective.permissions?.disableBypassPermissionsMode === 'disable',
    isAutoOff: !effective || effective.disableAutoMode === 'disable' || effective.permissions?.disableAutoMode === 'disable',
    isBypassAccepted: user?.skipDangerousModePermissionPrompt === true || policy?.skipDangerousModePermissionPrompt === true,
    isAutoAccepted: user?.skipAutoPermissionPrompt === true,
  }
}

/** What the engine read, or `fallback` where this process cannot read it (a host without the call). */
async function tried<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read()
  } catch {
    return fallback
  }
}

/** The mode Claude Code starts a session in here without the flag: the settings' `permissions.defaultMode`, else `default`. */
function defaultMode(settings: unknown): string {
  const mode = (settings as { permissions?: { defaultMode?: unknown } } | undefined)?.permissions?.defaultMode
  return typeof mode === 'string' && PLAIN.test(mode) ? mode : 'default'
}

/**
 * The phone's choices checked against what this computer offers now, never
 * the phone's idea of it: false when one is not offered (a stale phone), else
 * the flags to pass.
 */
export async function launchSettings($: EngineInterface, m: Pick<NewSession, 'model' | 'effort' | 'permissionMode'>,
  route?: HostKind): Promise<LaunchSettings | false> {
  if (m.model === undefined && m.effort === undefined && m.permissionMode === undefined) return {}
  const rows = await newSessionRows($)
  const environment: StartEnvironment = (route ?? await hostKind($)) === 'desktop' ? 'desktop' : 'terminal'
  const picked: LaunchSettings = {}
  for (const key of ['model', 'effort', 'permissionMode'] as const) {
    const value = m[key]
    if (value === undefined) continue
    const row = rows.find(r => r.key === key && (r.environment === undefined || r.environment === environment))
    if (!row || !PLAIN.test(value) || !row.options?.includes(value)) return false
    // A terminal inherits the target folder's mode and Desktop inherits its caller's unless we pass the pick.
    picked[key] = value
  }
  return picked
}

/** Claude Code's flags for the settings, plain words only. */
export function settingArguments(settings: LaunchSettings | undefined): string[] {
  if (!settings) return []
  return [
    ...(settings.model !== undefined ? ['--model', settings.model] : []),
    ...(settings.effort !== undefined ? ['--effort', settings.effort] : []),
    ...(settings.permissionMode !== undefined ? ['--permission-mode', settings.permissionMode] : []),
  ]
}
