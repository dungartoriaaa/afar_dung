import type { EngineInterface } from 'claude-code'
import { assetName, bundledCopy, clearLeftovers, coreTarget, download, installBundled, isMacTarget, machineOf, matchesPin, notBundled } from '../browser/core-download'
import { CORE_RELEASE, type CorePin, type CoreTarget } from '../browser/core-release'
import { isLocalAbsolute, namedHelper, pluginDataFolder } from '../browser/folders'
import { features } from '../compat/features'
import { host } from '../compat/host'

// Gets afar-net, the built-in Tailscale node for the relay with no server
// (docs/no-server-embedded.md), onto this computer only when the person picks
// it: the same release as afar-core, checked against its own pinned SHA-256
// before it ever runs, and again each time, as browser/core-download.ts does.

/** The most an afar-net download may be: Tailscale's node is about 22 MB per build. */
export const MAX_NET_BYTES = 40 * 1024 * 1024

export const NO_NET = "Afar's built-in Tailscale node (afar-net) is not in this release of Afar yet. Set AFAR_NET_BIN to its full " +
  'path, update Afar, or install the Tailscale app, then choose this again.'

export type NetBinary = { binary: string; downloaded?: string; fromBundle?: string } | { problem: string }

/**
 * `AFAR_NET_BIN` when it is a full path on this computer: a developer's own
 * build, run as it is, with no pin to match, so the question before it runs
 * names it (home.ts). A network path is refused (browser/folders.ts).
 */
export async function namedNet($: EngineInterface): Promise<string | undefined> {
  const named = await $.env.get('AFAR_NET_BIN').catch(() => undefined)
  return named && isLocalAbsolute(named) ? named : undefined
}

/** Where Afar keeps the afar-net it downloads, `<plugin data>/bin/afar-net[.exe]`, beside afar-core. */
export async function netPath($: EngineInterface): Promise<string | undefined> {
  const data = await pluginDataFolder($)
  if (!data) return undefined
  const { isWindows, separator } = await host($)
  return [data, 'bin', isWindows ? 'afar-net.exe' : 'afar-net'].join(separator)
}

/** This release's build target for this computer, where it has one and Claude Code says which computer this is. */
async function pinnedTarget($: EngineInterface, pin: CorePin): Promise<CoreTarget | undefined> {
  if (!pin.version || !(await features($)).machineInfo) return undefined
  const machine = await machineOf($)
  return (machine && coreTarget(machine.sysname, machine.machine)) || undefined
}

/** Whether afar-net can be had here, AFAR_NET_BIN's or this release's build for this computer, without fetching anything. */
export async function netIsAvailable($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<boolean> {
  if (await namedNet($)) return true
  const target = await pinnedTarget($, pin)
  return Boolean(target && pin.netSha256?.[target])
}

/**
 * Whether afar-core, which runs the relay here, can be had: AFAR_CORE_BIN's or
 * this release's build for this computer, without fetching anything.
 */
export async function helperIsAvailable($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<boolean> {
  if (await namedHelper($)) return true
  const target = await pinnedTarget($, pin)
  return Boolean(target && pin.sha256[target])
}

/**
 * afar-net to run: AFAR_NET_BIN's as it is, else the one beside afar-core
 * while it matches this mod's pin, else the build in the plugin folder when
 * that matches (browser/core-download.ts), else a fresh download that does.
 */
export async function obtainNet($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<NetBinary> {
  const named = await namedNet($)
  if (named) return { binary: named }
  if (!pin.version) return { problem: NO_NET }
  if (!(await features($)).machineInfo) {
    return { problem: "Afar downloads its built-in Tailscale node on Claude Code 2.1.328 or later. Update Claude Code, or install the Tailscale app." }
  }
  const machine = await machineOf($)
  const target = machine && coreTarget(machine.sysname, machine.machine)
  if (!target) return { problem: `Afar has no built-in Tailscale node for ${machine ? `${machine.sysname} on ${machine.machine}` : 'this computer'}.` }
  const sha256 = pin.netSha256?.[target]?.toLowerCase()
  if (!sha256) return { problem: NO_NET }
  const path = await netPath($)
  if (!path) return { problem: "Afar couldn't download its built-in Tailscale node: Claude Code gave it no data folder to keep it in." }
  await clearLeftovers($, path)
  if (await matchesPin($, path, sha256, MAX_NET_BYTES)) return { binary: path }
  const bundle = await bundledCopy($, 'afar-net', target, sha256, MAX_NET_BYTES)
  if (bundle?.matches) {
    const failure = await installBundled($, bundle.file, sha256, path, MAX_NET_BYTES, isMacTarget(target))
    return failure ? { problem: `Afar couldn't set up the built-in Tailscale node it came with: ${failure}.` } : { binary: path, fromBundle: pin.version }
  }
  if (!pin.baseUrl) return { problem: notBundled("Afar's built-in Tailscale node", bundle, 'AFAR_NET_BIN', 'afar-net') }
  const failure = await download($, pin.baseUrl + assetName('afar-net', target), sha256, path, MAX_NET_BYTES)
  return failure ? { problem: `Afar couldn't download its built-in Tailscale node: ${failure}.` } : { binary: path, downloaded: pin.version }
}
