# Releasing

What ships, and how people get it:

| Piece | Ships as | People get it by |
| --- | --- | --- |
| The mod (`plugin/`) | The repository is its own marketplace (`.claude-plugin/marketplace.json` points at `./plugin`) | `claude plugin marketplace add nk-batman21/afar`, then `claude plugin install afar@afar` |
| The helper `afar-core`, with the extension inside | GitHub release `core-v<version>`: six `afar-core-<target>` builds and `SHA256SUMS`, built by `.github/workflows/release-core.yml` | Afar downloads the build pinned in `plugin/src/browser/core-release.ts` and checks its SHA-256 |
| Afar Browser Link | A zip from `pnpm --filter @afar/extension pack:store` | The Chrome Web Store, or Load unpacked from the folder the helper writes |
| Phone app | `pnpm deploy:web` | Scanning the pairing QR |
| Shared relay | `pnpm deploy:relay` | The mod's built-in address |

## Steps

1. **Versions.** Raise `plugin/.claude-plugin/plugin.json` in every release meant to reach installed copies; Claude Code compares it to tell an installed copy is out of date. Keep `extension/manifest.json` and `extension/package.json` equal. `core/Cargo.toml` must match the `core-v<version>` tag; run `cargo check -p afar-core` after changing it so `Cargo.lock` follows.
2. **Checks.** Run everything in [Testing](testing.md) on the release commit, and wait for CI to pass on `main`.
3. **Helper.** Tag `core-v<version>` and push the tag. The workflow builds six targets and publishes them with `SHA256SUMS`.
4. **Pin the helper.** Download `SHA256SUMS`, then in `plugin/`: `node scripts/pin-core.mjs <version> <path>/SHA256SUMS` and `node scripts/build.mjs`. Commit `core-release.ts` and `hooks/register.js` together.
5. **Extension.** `pnpm --filter @afar/extension pack:store` from the same commit as the helper tag, so the store copy and the copy inside the helper are the same build.
6. **Deploy.** `pnpm deploy:relay`, then `pnpm deploy:web` ([maintainer deploy steps](../deploy.md#the-shared-relay-and-the-phone-app-maintainer)).
7. **Tag and notes.** Tag `v<version>` on the pinned commit and publish release notes.

**Store IDs.** A store copy of the extension has its own ID. Add each store ID beside the development ID in `plugin/src/browser/extension.ts` and register it with the native host in `plugin/src/browser/register-host.ts`, so Chrome lets that copy connect.
