import type { EngineInterface } from 'claude-code'
import type { DesktopPaths } from './folders'

// Claude Desktop's own program, found from this session: the Claude Code a
// Desktop session runs is started by Desktop, so walking up from this process
// reaches Desktop's main process. Its path tells the switch what to wait for
// and how to open Desktop again: the Start menu's entry for a Windows Store
// install, the app bundle on macOS, the program itself elsewhere.

export type ProcessStep = { pid: number; path: string }

export type DesktopApp = {
  pid: number
  /** Desktop's program: every one of its processes runs it. */
  exe: string
  /** What opens Desktop again, as argv. */
  launch: string[]
  /** macOS: the app bundle, which the switch asks to quit as Cmd+Q does. */
  bundle?: string
}

const WINDOWS_CHAIN = [
  '$step = (Get-CimInstance Win32_Process -Filter ("ProcessId=" + $PID)).ParentProcessId; $out = @()',
  'for ($i = 0; $i -lt 12 -and $step; $i++) {',
  '  $x = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $step); if (-not $x) { break }',
  '  $out += [pscustomobject]@{ pid = [int]$x.ProcessId; path = [string]$x.ExecutablePath }; $step = $x.ParentProcessId',
  '}',
  'ConvertTo-Json -Compress -InputObject @($out)',
].join('\n')

// Each ancestor of the shell, nearest first: its pid, a tab, and its program (Linux's /proc, else ps, which macOS gives in full).
const POSIX_CHAIN = 'p=$PPID; i=0; while [ "${p:-0}" -gt 1 ] && [ $i -lt 12 ]; do ' +
  'if [ -r /proc/$p/exe ]; then e=$(readlink /proc/$p/exe); else e=$(ps -o comm= -p $p); fi; ' +
  'printf "%s\\t%s\\n" "$p" "$e"; p=$(ps -o ppid= -p $p | tr -d " "); i=$((i + 1)); done'

/** The ancestors of this session's Claude Code, nearest first. */
export async function processChain($: EngineInterface, isWindows: boolean): Promise<ProcessStep[]> {
  try {
    if (isWindows) {
      const root = (await $.env.get('SystemRoot')) || 'C:\\Windows'
      const ran = await $.process.run([root + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive',
        '-Command', WINDOWS_CHAIN], { timeoutMs: 30_000 })
      const parsed = JSON.parse(ran.stdout.trim() || '[]') as unknown
      return (Array.isArray(parsed) ? parsed : [parsed]).flatMap((s: { pid?: unknown; path?: unknown }) =>
        typeof s?.pid === 'number' && typeof s.path === 'string' && s.path ? [{ pid: s.pid, path: s.path }] : [])
    }
    const ran = await $.process.run(['sh', '-c', POSIX_CHAIN], { timeoutMs: 15_000 })
    return ran.stdout.split('\n').flatMap(line => {
      const [pid, path] = line.split('\t')
      return pid && path && /^\d+$/.test(pid.trim()) ? [{ pid: Number(pid.trim()), path: path.trim() }] : []
    })
  } catch {
    return []
  }
}

function inside(path: string, folder: string, isWindows: boolean): boolean {
  const key = (p: string) => (isWindows ? p.replace(/\//g, '\\').toLowerCase() : p)
  return key(path).startsWith(key(folder) + (isWindows ? '\\' : '/'))
}

/** Desktop's program by its path: `Claude.exe`, the `Claude` of an app bundle, `claude-desktop` on Linux. */
function isDesktopProgram(path: string): boolean {
  const name = path.split(/[\\/]/).pop() ?? ''
  return /^claude([ -]desktop)?(\.exe)?$/i.test(name) || /[\\/]Claude\.app[\\/]/.test(path) || /[\\/]claude-desktop[\\/]/i.test(path)
}

/** Desktop's main process in the chain: the furthest Desktop program, outside its data folder (where Claude Code runs from). */
export function desktopInChain(chain: readonly ProcessStep[], paths: DesktopPaths): ProcessStep | undefined {
  const found = chain.filter(s => isDesktopProgram(s.path) && !inside(s.path, paths.data, paths.isWindows))
  return found[found.length - 1]
}

/**
 * How Desktop opens again. A Windows Store install runs from WindowsApps,
 * where its program may not be started directly: its Start menu entry is
 * `shell:AppsFolder\<family>!<app>`, the family from the package folder's name
 * (`<name>_<version>_<arch>__<publisher>`) and the app from its manifest.
 */
export function launchOf(exe: string, isWindows: boolean, manifest?: string, systemRoot = 'C:\\Windows'): { launch: string[]; bundle?: string } | undefined {
  if (isWindows) {
    const store = /[\\/]WindowsApps[\\/]([^\\/_]+)_[^\\/]*__([a-z0-9]+)[\\/]/i.exec(exe)
    if (!store) return { launch: [exe] }
    const app = manifest && /<Application\b[^>]*\bId="([^"]+)"/.exec(manifest)?.[1]
    if (!app) return undefined
    return { launch: [systemRoot + '\\explorer.exe', 'shell:AppsFolder\\' + store[1] + '_' + store[2] + '!' + app] }
  }
  const at = exe.indexOf('.app/')
  if (at > 0) {
    const bundle = exe.slice(0, at + 4)
    return { launch: ['open', bundle], bundle }
  }
  return { launch: [exe] }
}

/** Desktop's program and how to open it again, or undefined where this session is not Desktop's or it cannot tell. */
export async function findDesktopApp($: EngineInterface, paths: DesktopPaths): Promise<DesktopApp | undefined> {
  const main = desktopInChain(await processChain($, paths.isWindows), paths)
  if (!main) return undefined
  let manifest: string | undefined
  const store = paths.isWindows ? /^(.*[\\/]WindowsApps[\\/][^\\/]+)[\\/]/i.exec(main.path) : null
  if (store) manifest = await $.fs.read(store[1] + '\\AppxManifest.xml').catch(() => undefined)
  const root = paths.isWindows ? (await $.env.get('SystemRoot')) || 'C:\\Windows' : undefined
  const how = launchOf(main.path, paths.isWindows, manifest, root)
  return how && { pid: main.pid, exe: main.path, launch: how.launch, ...(how.bundle && { bundle: how.bundle }) }
}
