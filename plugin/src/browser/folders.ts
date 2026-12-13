import type { EngineInterface } from 'claude-code'
import { features } from '../compat/features'
import { host } from '../compat/host'
import { photoFolders } from '../mirror/media'

// Where the Chrome link's files live (docs/chrome-link.md, "Names"): the
// per-user Afar folder the native hosts write their discovery files to, and
// the plugin's own data folder for screenshots and the helper binary.

/** `$.process.hookEnv()` as 2.1.328 declares it, so this compiles against older declarations. */
type HookEnv = { hookEnv(): Promise<Record<string, string>> }

/**
 * The per-user Afar folders to look in, most likely first. Windows has one.
 * On macOS and Linux both places are listed rather than asking the OS which
 * it is: the other one simply does not exist.
 */
export async function afarFolders($: EngineInterface): Promise<{ folders: string[]; separator: '\\' | '/' }> {
  const { isWindows, separator } = await host($)
  try {
    if (isWindows) {
      const local = await $.env.get('LOCALAPPDATA')
      return { folders: local ? [trimmed(local) + '\\Afar'] : [], separator }
    }
    const [home, state] = await Promise.all([$.env.get('HOME'), $.env.get('XDG_STATE_HOME')])
    const folders: string[] = []
    if (home) folders.push(trimmed(home) + '/Library/Application Support/Afar')
    const base = state ? trimmed(state) : home ? trimmed(home) + '/.local/state' : undefined
    if (base) folders.push(base + '/afar')
    return { folders, separator }
  } catch {
    return { folders: [], separator } // A host without environment access finds no profiles.
  }
}

function trimmed(path: string): string {
  return path.replace(/[\\/]+$/, '')
}

/**
 * The plugin's data folder (`CLAUDE_PLUGIN_DATA`, 2.1.328 on), else this
 * install's private temp folder where phone photos go (mirror/media.ts).
 * Undefined when neither can be had.
 */
export async function dataFolder($: EngineInterface): Promise<string | undefined> {
  const own = await pluginDataFolder($)
  return own ?? (await photoFolders($))?.photos
}

/** `CLAUDE_PLUGIN_DATA`, on a build that says it. */
export async function pluginDataFolder($: EngineInterface): Promise<string | undefined> {
  const env = await hookEnvironment($)
  return env?.CLAUDE_PLUGIN_DATA ? trimmed(env.CLAUDE_PLUGIN_DATA) : undefined
}

/** Some hosts expose no hook environment, including while checking whether a helper is available. */
export async function hookEnvironment($: EngineInterface): Promise<Record<string, string> | undefined> {
  if (!(await features($)).pluginData) return undefined
  try { return await ($.process as unknown as HookEnv).hookEnv() } catch { return undefined }
}

/**
 * The helper binary, by absolute path: `AFAR_CORE_BIN` when set, else
 * `<plugin data>/bin/afar-core[.exe]` when it is there (checked against the
 * pin only when it is run, core-download.ts).
 */
export async function helperBinary($: EngineInterface): Promise<string | undefined> {
  const named = await $.env.get('AFAR_CORE_BIN').catch(() => undefined)
  if (named) return isLocalAbsolute(named) ? named : undefined
  const path = await helperPath($)
  if (!path) return undefined
  return (await $.fs.exists(path).catch(() => false)) ? path : undefined
}

/** `AFAR_CORE_BIN` when it is a full path: a developer's own build, run as it is, with no pin to match. */
export async function namedHelper($: EngineInterface): Promise<string | undefined> {
  const named = await $.env.get('AFAR_CORE_BIN').catch(() => undefined)
  return named && isLocalAbsolute(named) ? named : undefined
}

/**
 * A program Afar runs by a path from the environment (AFAR_CORE_BIN,
 * AFAR_NET_BIN): never by a bare name, so a program of that name in the
 * project folder cannot run, and never from the network, so a UNC path such as
 * `//host/share/x.exe` or `\\host\share\x.exe` cannot hand the choice to
 * whoever holds that share.
 */
export function isLocalAbsolute(path: string): boolean {
  return /^(?:[A-Za-z]:[\\/]|\/)/.test(path) && !/^[\\/]{2}/.test(path)
}

/** Where Afar keeps the helper it downloads, `<plugin data>/bin/afar-core[.exe]`, there or not. */
export async function helperPath($: EngineInterface): Promise<string | undefined> {
  const data = await pluginDataFolder($)
  if (!data) return undefined
  const { isWindows, separator } = await host($)
  return [data, 'bin', isWindows ? 'afar-core.exe' : 'afar-core'].join(separator)
}
