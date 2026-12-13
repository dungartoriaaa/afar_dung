import type { EngineInterface } from 'claude-code'

import { coreTarget, machineOf } from '../browser/core-download'
import { pluginDataFolder } from '../browser/folders'
import { exitCode, host, powershell, shell, systemTool } from '../compat/host'
import { ENGINES, MODEL, type Engine } from './release'

// Where voice typing lives: `voice` in the plugin's data folder, holding the
// program, its model, what is still being fetched and, for the seconds it
// takes, a recording. Turning voice typing off removes the folder.

export type Place = { engine: Engine; dir: string; at(...names: string[]): string }

let known: Place | undefined

/** This computer's folder and build; undefined where there is no build for it or Claude Code does not say what it is. */
export async function voicePlace($: EngineInterface): Promise<Place | undefined> {
  if (known) return known
  const [machine, data, { separator }] = await Promise.all([machineOf($), pluginDataFolder($), host($)])
  const target = machine && coreTarget(machine.sysname, machine.machine)
  if (!target || !data) return undefined
  const dir = data + separator + 'voice'
  return known = { engine: ENGINES[target], dir, at: (...names) => [dir, ...names].join(separator) }
}

/** The program, by its full path. */
export const programPath = ({ engine, at }: Place) => at(engine.folder, ...engine.program.split('/'))

/** What `ready` holds once everything is in place: another build or model of a later Afar is fetched anew. */
export const readyMark = (engine: Engine) => engine.sha256 + '\n' + MODEL.sha256

export async function isReady($: EngineInterface, place: Place): Promise<boolean> {
  return (await $.fs.read(place.at('ready')).catch(() => undefined)) === readyMark(place.engine)
}

/** Removes the folder with everything in it; true once it is gone. */
export async function clearVoice($: EngineInterface, place: Place): Promise<boolean> {
  const { isWindows } = await host($)
  if (isWindows) await powershell($, 'Remove-Item -LiteralPath $env:AFAR_FOLDER -Recurse -Force', { AFAR_FOLDER: place.dir }, 120_000)
  else await exitCode($, ['rm', '-rf', '--', place.dir], 120_000)
  return !(await $.fs.exists(place.dir).catch(() => false))
}

const HASH = 'sha256sum "$1" 2>/dev/null || shasum -a 256 "$1"'

/** A file's SHA-256 by the system's own tool, for files too large to read here. */
export async function systemSha256($: EngineInterface, path: string): Promise<string | undefined> {
  const { isWindows } = await host($)
  const argv = isWindows ? [await systemTool($, 'certutil.exe'), '-hashfile', path, 'SHA256'] : shell(HASH, path)
  const ran = await $.process.run(argv, { timeoutMs: 300_000 }).catch(() => undefined)
  return ran?.exitCode === 0 ? /^\\?([0-9a-f]{64})\b/im.exec(ran.stdout)?.[1]?.toLowerCase() : undefined
}

/** Whether the program and the library it loads are the pinned ones, read again each time before it runs. */
export async function programIsPinned($: EngineInterface, place: Place): Promise<boolean> {
  const { engine } = place
  return await systemSha256($, programPath(place)) === engine.programSha256 &&
    await systemSha256($, place.at(engine.folder, ...engine.library.split('/'))) === engine.librarySha256
}
