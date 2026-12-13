import type { EngineInterface } from 'claude-code'
import { versionedStore } from '../compat/store'
import { canTake } from './delegate'
import { hostKind, type Environment, type StartEnvironment } from './route'

// The environments a phone may start a new session in (`accounts.list`
// `environments`, docs/environments.md): Claude Desktop where this computer
// has it, the terminal always, and VS Code, listed so the phone can say why
// not. The default is the one last started from a phone here, else Desktop.

const SEEN = 'launch.environments'
const LAST = 'launch.lastEnvironment'

export type StartChoice = { id: StartEnvironment | 'vscode'; canStart: boolean; reason?: string; isDefault?: boolean }

/** Notes that a session of this environment ran here: Desktop and VS Code are then listed even with none open. */
export async function noteEnvironment($: EngineInterface, environment: Environment): Promise<void> {
  if (environment === 'cli') return
  for (let tries = 0; tries < 4; tries++) {
    const held = await versionedStore($).get(SEEN, { isVersioned: true })
    const seen = (held.value && typeof held.value === 'object' ? held.value : {}) as Record<string, number>
    if (seen[environment]) return
    if ((await versionedStore($).set(SEEN, { ...seen, [environment]: Date.now() }, { ifVersion: held.version })).isSet) return
  }
}

/** The environments a session ran in on this computer, Desktop and VS Code, each with when Afar first saw it. */
export async function seenEnvironments($: EngineInterface): Promise<Record<string, number>> {
  const value = await versionedStore($).get(SEEN)
  return (value && typeof value === 'object' ? value : {}) as Record<string, number>
}

/** The environment a phone started a session in, preselected next time. */
export async function keepLastEnvironment($: EngineInterface, environment: StartEnvironment): Promise<void> {
  await versionedStore($).set(LAST, environment).catch(() => undefined)
}

export async function startChoices($: EngineInterface): Promise<StartChoice[]> {
  const [own, seenValue, last, desktopLive, cliLive] = await Promise.all([
    hostKind($), versionedStore($).get(SEEN).catch(() => undefined), versionedStore($).get(LAST).catch(() => undefined),
    canTake($, 'desktop'), canTake($, 'cli'),
  ])
  const seen = (seenValue && typeof seenValue === 'object' ? seenValue : {}) as Record<string, number>
  const desktop = own === 'desktop' || desktopLive
  const terminal = own === 'cli' || cliLive
  const choices: StartChoice[] = []
  if (desktop || seen.desktop) choices.push({ id: 'desktop', canStart: desktop, ...(!desktop && { reason: 'no-desktop' }) })
  choices.push({ id: 'terminal', canStart: terminal, ...(!terminal && { reason: 'no-cli' }) })
  if (seen.vscode) choices.push({ id: 'vscode', canStart: false, reason: 'vscode' })
  const preferred = choices.find(c => c.id === last && c.canStart) ?? choices.find(c => c.id === 'desktop' && c.canStart)
    ?? choices.find(c => c.canStart)
  return choices.map(c => (c === preferred ? { ...c, isDefault: true } : c))
}
