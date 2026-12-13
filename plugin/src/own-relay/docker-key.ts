import type { EngineInterface } from 'claude-code'

import { isLocalAbsolute } from '../browser/folders'
import { privateFolder, removeFile } from '../compat/files'
import { exitCode, powershell } from '../compat/host'
import { WINDOWS_PRIVATE } from '../launch/login-item'
import { claudeHome } from '../launch/projects'
import { b64urlEncode } from '../vendor/deps.js'

/** A container label names its file, so simultaneous starts and restarts find the winning container's key. */
export const KEY_FILE_LABEL = 'dev.afar.key-file'

export async function newDockerKeyFile($: EngineInterface) {
  const where = await claudeHome($)
  if (!where?.home || !isLocalAbsolute(where.home)) return undefined
  const folder = where.home + where.separator + '.afar-docker-relay'
  const secured = where.isWindows
    ? await powershell($, WINDOWS_PRIVATE, { AFAR_LAUNCH_DIR: folder }) === 0
    : await privateFolder($, folder, 'required')
  if (!secured) return undefined

  const id = crypto.randomUUID()
  const prefix = folder + where.separator
  const path = prefix + id + '.env'
  const key = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)))
  try {
    await $.fs.write(path, 'RELAY_ACCESS_KEY=' + key + '\n')
    if (!where.isWindows && await exitCode($, ['chmod', '600', path]) !== 0) throw new Error()
    return { id, key, path, prefix }
  } catch {
    await removeFile($, path)
    return undefined
  }
}

/** Only read Afar's own env file. A label on an existing container is untrusted. */
export async function existingDockerKey($: EngineInterface, prefix: string, id: string): Promise<string | undefined> {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return undefined
  const text = await $.fs.read(prefix + id + '.env').catch(() => '')
  return /^RELAY_ACCESS_KEY=([A-Za-z0-9_-]{43})\r?\n?$/.exec(text)?.[1]
}
