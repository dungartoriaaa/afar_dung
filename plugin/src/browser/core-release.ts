// Written by plugin/scripts/pin-core.mjs from a core-v* release's SHA256SUMS
// (docs/deploy.md, "Releasing afar-core"). Do not edit by hand.

/** The helper builds a release carries, one per OS and CPU. */
export type CoreTarget =
  | 'x86_64-pc-windows-msvc'
  | 'aarch64-pc-windows-msvc'
  | 'x86_64-apple-darwin'
  | 'aarch64-apple-darwin'
  | 'x86_64-unknown-linux-musl'
  | 'aarch64-unknown-linux-musl'

/** The afar-core release this mod downloads: where its files are and the SHA-256 of each. */
export type CorePin = {
  version: string
  /** https only, ending in `/`; each file is `afar-core-<target>[.exe]` under it. */
  baseUrl: string
  sha256: Partial<Record<CoreTarget, string>>
  /**
   * The same release's `afar-net-<target>[.exe]`, the built-in Tailscale node
   * for the relay with no server (own-relay/net-download.ts), fetched only when
   * the person picks it.
   */
  netSha256?: Partial<Record<CoreTarget, string>>
}

/** Empty until the first release: /afar chrome connect then asks for AFAR_CORE_BIN. */
export const CORE_RELEASE: CorePin = {
  version: '',
  baseUrl: '',
  sha256: {},
}
