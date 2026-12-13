import type { EngineInterface } from 'claude-code'
import { removeEmptyFolder, removeFile } from '../compat/files'
import { exitCode, host, powershell, shell, systemTool } from '../compat/host'

/** Entries taken back in reverse creation order if their launch fails. Only an exclusive create adds one. */
export type CreatedPath = { real: string; file?: { size: number; mtimeMs: number; version?: number } }

/** Make exactly one directory. An existing directory, including one another launch just made, is never ours. */
export async function createFolder($: EngineInterface, path: string, created: CreatedPath[]): Promise<boolean> {
  let code: number | undefined
  if ((await host($)).isWindows) {
    // No parent creation. Expand the quoted path after cmd parses metacharacters, even with %, ! or & in a name.
    const cmd = await systemTool($, 'cmd.exe')
    code = await $.process.run([cmd, '/d', '/e:off', '/v:on', '/c', 'mkdir', '!AFAR_FOLDER!'],
      { env: { AFAR_FOLDER: '"' + path + '"' }, timeoutMs: 15_000 }).then(r => r.exitCode, () => undefined)
  } else {
    code = await exitCode($, shell('mkdir -- "$1"', path))
  }
  if (code !== 0) return false
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (!stat?.realPath || stat.kind !== 'dir' || stat.isLink) return false
  created.push({ real: stat.realPath })
  return true
}

export async function removeCreated($: EngineInterface, created: CreatedPath[]): Promise<void> {
  for (const { real, file } of created.reverse()) {
    const stat = await $.fs.stat(real, { resolve: true }).catch(() => undefined)
    if (!stat || stat.realPath !== real || stat.isLink) continue
    if (file && stat.kind === 'file' && stat.size === file.size && stat.mtimeMs === file.mtimeMs) {
      if (file.version !== undefined) {
        // New engines compare the recorded version again at the removal itself.
        await ($.fs as unknown as { remove(path: string, condition: { ifVersion: number }): Promise<unknown> })
          .remove(real, { ifVersion: file.version }).catch(() => {})
      } else if ((await host($)).isWindows) await powershell($, '[IO.File]::Delete($env:AFAR_PATH)', { AFAR_PATH: real })
      else await removeFile($, real)
    } else if (!file && stat.kind === 'dir') {
      await removeEmptyFolder($, real)
    }
  }
}
