import type { EngineInterface } from 'claude-code'
import { pluginDataFolder } from '../browser/folders'
import { pathKey } from '../launch/places'
import { claudeHome, lastName, type ClaudeHome } from '../launch/projects'

// Every folder the accounts feature reads or writes, found once from this
// process's environment and passed down, so tests run on temp folders.

export type AccountRoots = {
  /** This process's Claude Code folder and settings file: its profile. */
  current: ClaudeHome
  /** The default profile: `~/.claude`, with its settings in `~/.claude.json`. */
  defaultConfig: string
  defaultSettings: string
  /** The folder Afar makes added profiles in, one folder each. */
  profiles: string
  /**
   * The plugins folder of this process (`CLAUDE_CODE_PLUGIN_CACHE_DIR`, else
   * `plugins` in its profile folder). Every session Afar opens under another
   * profile is pointed at it: Claude Code keeps installed plugins and each
   * plugin's `$.store` there, so Afar loads in that profile with its own data,
   * the profiles list and the paired phones included.
   */
  plugins: string
  /** Where a moved conversation's backup is kept: Afar's data folder, else beside the profiles. */
  backups: string
}

export async function accountRoots($: EngineInterface): Promise<AccountRoots | undefined> {
  const current = await claudeHome($)
  if (!current?.home) return undefined
  const [shared, data] = await Promise.all([
    $.env.get('CLAUDE_CODE_PLUGIN_CACHE_DIR').catch(() => undefined), pluginDataFolder($).catch(() => undefined),
  ])
  const { home, separator } = current
  const profiles = home + separator + '.claude-profiles'
  return {
    current,
    defaultConfig: home + separator + '.claude',
    defaultSettings: home + separator + '.claude.json',
    profiles,
    plugins: shared?.replace(/[\\/]+$/, '') || current.config + separator + 'plugins',
    backups: (data ?? profiles) + separator + 'backups',
  }
}

/**
 * The profile's folder name when this process keeps Afar data of its own: a
 * `CLAUDE_CONFIG_DIR` other than the default, started without Afar's shared
 * plugins folder (by hand, not from a phone or `/afar account`). Its `$.store`
 * is then its own, so it is a computer apart on the phones
 * (docs/environments.md). Undefined for the default profile and for every
 * session Afar opened under a profile, which share the default's data.
 */
export async function separateProfile($: EngineInterface): Promise<string | undefined> {
  // Most sessions have neither variable set: nothing more is read for them.
  if (!(await $.env.get('CLAUDE_CONFIG_DIR')) || await $.env.get('CLAUDE_CODE_PLUGIN_CACHE_DIR')) return undefined
  const current = await claudeHome($)
  if (!current?.configDir || !current.home) return undefined
  const { isWindows, separator } = current
  if (pathKey(current.configDir, isWindows) === pathKey(current.home + separator + '.claude', isWindows)) return undefined
  return lastName(current.configDir, isWindows)
}

/** What a per-computer service set up from a separate profile would take from the default's: refused with this. */
export const SEPARATE_PROFILE_TEXT = 'This Claude Code runs under its own profile folder, which Afar treats as a computer of its own. ' +
  'The background host and the relay on this computer belong to the default profile: run this from a Claude Code started ' +
  'without CLAUDE_CONFIG_DIR, or open this profile from Afar (/afar account) so it shares that computer.'
