import type { EngineInterface } from 'claude-code'

import { HTTPS_ONLY } from '../browser/core-download'
import { removeFile } from '../compat/files'
import { curlPath, exitCode, host, powershell, shell, systemTool } from '../compat/host'
import { clearVoice, isReady, programIsPinned, programPath, readyMark, systemSha256, type Place } from './place'
import { MODEL, MODEL_FILES, type Archive } from './release'

// Gets the program and the model onto this computer, only once the person
// turned voice typing on: fetched with curl, going on from where a cut
// download stopped, checked against their pins, then unpacked with the
// system's tar. Nothing is unpacked or run before its check.

/** Why voice typing could not be turned on: the words of `voice.step`. */
export type Reason = 'unsupported' | 'no-unpacker' | 'no-space' | 'offline' | 'failed'

/** The work under way: what it does now, and how to end it (`/afar voice off`), which stops the curl it runs. */
export type Job = { step: 'getting' | 'unpacking'; isStopped: boolean; end(): void }

/** Runs of curl in a row that brought nothing before the download counts as cut. */
const EMPTY_RUNS = 3
/** Both archives, unpacked beside the model's, with some room left. */
const NEEDED_BYTES = 2_300_000_000

const partName = (archive: Archive) => archive.folder + '.part'
const part = (place: Place, archive: Archive) => place.at(partName(archive))

async function sizeOf($: EngineInterface, path: string): Promise<number> {
  return (await $.fs.stat(path).catch(() => undefined))?.size ?? 0
}

/** What both downloads weigh, and how much of it is here. */
export const totalBytes = (place: Place) => place.engine.bytes + MODEL.bytes
export async function fetchedBytes($: EngineInterface, place: Place): Promise<number> {
  // The program comes first, and its archive goes once it is unpacked.
  return await sizeOf($, part(place, place.engine)) || place.engine.bytes + await sizeOf($, part(place, MODEL))
}

export async function fetchVoice($: EngineInterface, place: Place, job: Job): Promise<Reason | undefined> {
  if (await isReady($, place)) return undefined
  // What an earlier Afar's build left, a gigabyte of it.
  if (await $.fs.exists(place.at('ready')).catch(() => false)) await clearVoice($, place)
  const lacking = await whatIsLacking($, place, NEEDED_BYTES - await fetchedBytes($, place))
  if (lacking) return lacking
  const { engine } = place
  if (!(await programIsPinned($, place))) {
    const failed = await obtain($, place, engine, [engine.program, engine.library], job)
    if (failed) return failed
    if (!(await programIsPinned($, place))) return 'failed'
  }
  // A system it was not built for (an old or another C library) says so before the model is fetched.
  if (await exitCode($, [programPath(place), '--help'], 60_000) !== 0) return 'unsupported'
  const failed = await obtain($, place, MODEL, Object.values(MODEL_FILES), job)
  if (failed) return failed
  await $.fs.write(place.at('ready'), readyMark(engine))
}

const POSIX_CHECK = 'command -v tar && command -v bzip2 || exit 8; mkdir -p -m 700 "$1" && chmod 700 "$1"; ' +
  'free=$(df -Pk "$1" | awk \'NR==2{print $4}\'); [ -z "$free" ] || [ "$free" -ge "$2" ] || exit 7'
/** Windows has a tar that reads bzip2 since Windows 10 1803. */
const WINDOWS_CHECK = 'if (([IO.DriveInfo]$env:AFAR_FOLDER).AvailableFreeSpace -lt [long]$env:AFAR_BYTES) { exit 7 }'

/** What stands in the way before anything is fetched; on POSIX this also makes the folder, for this user alone. */
async function whatIsLacking($: EngineInterface, { dir }: Place, bytes: number): Promise<Reason | undefined> {
  const { isWindows } = await host($)
  const code = isWindows ? await powershell($, WINDOWS_CHECK, { AFAR_FOLDER: dir, AFAR_BYTES: String(bytes) }, 60_000)
    : await exitCode($, shell(POSIX_CHECK, dir, String(Math.ceil(bytes / 1024))))
  return code === 8 ? 'no-unpacker' : code === 7 ? 'no-space' : undefined
}

async function obtain($: EngineInterface, place: Place, archive: Archive, files: readonly string[], job: Job): Promise<Reason | undefined> {
  const path = part(place, archive)
  job.step = 'getting'
  const failed = await download($, archive, path, job)
  if (failed) return failed
  // The program takes a few seconds: only the model's share is worth a word of its own.
  if (archive === MODEL) job.step = 'unpacking'
  const tar = (await host($)).isWindows ? await systemTool($, 'tar.exe') : 'tar'
  // Named from its own folder: Windows' tar cannot open a path with letters outside the system's code page.
  const unpacked = await exitCode($, [tar, '-xjf', partName(archive), ...files.map(file => archive.folder + '/' + file)], 600_000, place.dir)
  // Kept when it could not be unpacked (a full disk): it is whole, and the next try starts with it.
  if (unpacked !== 0) return 'failed'
  await removeFile($, path)
}

/** The archive whole at `path` and matching its pin, else why not; one that does not match goes, and the next try starts over. */
async function download($: EngineInterface, archive: Archive, path: string, job: Job): Promise<Reason | undefined> {
  for (let empty = 0; empty < EMPTY_RUNS && !job.isStopped;) {
    const before = await sizeOf($, path)
    if (before >= archive.bytes) {
      if (await systemSha256($, path) === archive.sha256) return undefined
      await removeFile($, path)
      return 'failed'
    }
    const code = await curl($, archive.url, path, job)
    if (code === 22) return 'failed'
    // 23: curl could not write.
    if (code === 23) return 'no-space'
    if (await sizeOf($, path) > before) empty = 0
    else if (++empty < EMPTY_RUNS) await $.clock.sleep(3000)
  }
  return job.isStopped ? 'failed' : 'offline'
}

/** One run of curl, on from what is at `path`: its exit code. Spawned, so it lives no longer than this session and can be ended. */
async function curl($: EngineInterface, url: string, path: string, job: Job): Promise<number | undefined> {
  try {
    const run = $.process.spawn({ argv: [await curlPath($), ...HTTPS_ONLY, '--continue-at', '-', '--connect-timeout', '20', '--speed-limit', '1000', '--speed-time', '30', '--create-dirs', '--output', path, url] })
    job.end = () => void run.return(undefined as never).catch(() => {})
    for (;;) {
      const next = await run.next()
      if (next.done) return next.value?.code ?? undefined
    }
  } catch {
    return undefined
  }
}
