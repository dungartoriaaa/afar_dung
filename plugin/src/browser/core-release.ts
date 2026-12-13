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

/** afar-core 0.1.0, pinned from its release's SHA256SUMS. */
export const CORE_RELEASE: CorePin = {
  version: '0.1.0',
  baseUrl: 'https://github.com/nk-batman21/afar/releases/download/core-v0.1.0/',
  sha256: {
    'x86_64-pc-windows-msvc': 'efc8527edffd0df011842bebe99bed8c4790a1d8ebf7f521e590ff4c5062ab07',
    'aarch64-pc-windows-msvc': '5a23e68ca7c7de28fd1cceb02371bb083cd216630cbd2e736ad86fcea67a40ca',
    'x86_64-apple-darwin': 'b6ed6b0052c45bbc0b458f022f4fee3c9177cb423ad6265ae6d1a1c4528ade0f',
    'aarch64-apple-darwin': '97828cb2df97b24b2597d31773ce73ea9c7adb15399fbc5f1a2921e64a6d2c23',
    'x86_64-unknown-linux-musl': 'ef59b377e10a7654aaba4f009770bfb4b1632708b898ec52da1169020b2eb98e',
    'aarch64-unknown-linux-musl': '3f34b391536fc2dfe12ad6b7ff0df974c53e3c6c38d5431ca7ccefb51031bf1e',
  },
  netSha256: {
    'x86_64-pc-windows-msvc': 'd2a2e2768c78f8efa5bcd393927d6ae6282646a0af4422848aa6b4156849316e',
    'aarch64-pc-windows-msvc': 'ff976d7cd72b582cec615beb247e47f6f4598e90d82eef1b05e2e738e367e912',
    'x86_64-apple-darwin': '4cd9349c601c5fab89d03ef4b57cbe3e99b5260ee7bf7b8977cfe0fd7c950ee6',
    'aarch64-apple-darwin': 'c2e66bac86746675a2ffbe473291a652238e300bf87c1494bd8d6dd643f0fca9',
    'x86_64-unknown-linux-musl': '327b48aa542b83a3fa78c1fb4764a9401b0de0ea5cc42d501bace280516bbe3d',
    'aarch64-unknown-linux-musl': 'dcdf5ca471500d98823cb91f20eb76b81900f4cb5f1c53926048991d12435d63',
  },
}
