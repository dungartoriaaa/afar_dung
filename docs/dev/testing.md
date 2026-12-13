# Testing

You need Node.js 22 or newer, pnpm (the version in `package.json`), Rust for `core/`, and Claude Code 2.1.287 or newer for the mod's tests.

## Everything

```sh
pnpm install
pnpm typecheck
pnpm test
```

## By part

| Part | Commands |
| --- | --- |
| Mod (`plugin/`) | `claude plugin validate plugin`, `claude plugin test plugin`, `pnpm --filter @afar/plugin typecheck` |
| Phone app (`web/`) | `cd web && npx vitest run && npx tsc --noEmit -p . && npx tsc --noEmit -p src/sw && npx vite build` |
| Protocol | `cd packages/protocol && npx vitest run --mode webcrypto && npx tsc --noEmit` |
| Relay (`relay/`) | The scripts in `relay/package.json` |
| Helper (`core/`) | `cargo test -p afar-core`, `cargo clippy -p afar-core --all-targets -- -D warnings` |
| Extension | `pnpm --filter @afar/extension test`, `pnpm --filter @afar/extension typecheck` |

## The mod on several Claude Code versions

CI runs the mod's tests on several builds from 2.1.287 up. To run them on one build yourself, install that version of `@anthropic-ai/claude-code` in a scratch folder and run its `claude plugin test plugin` with `DISABLE_AUTOUPDATER=1` set, so it does not update your own install.

After changing anything under `plugin/src`, run `pnpm build:plugin` and commit `plugin/hooks/register.js` and `plugin/src/vendor/deps.js` with the change. CI fails when they do not match the source.

## Running it locally

- `pnpm dev:relay` and `pnpm dev:web` start a local relay and phone app.
- `http://localhost:<port>/?demo` runs the app with scripted sessions and no computer, relay or keys. Named scenes (`/?demo&scene=approve`, `home`, `chrome`, `agents`) drive the README media ([web/scripts/record-demo.mjs](../../web/scripts/record-demo.mjs)).
- `pnpm -C web fake-computer` stands in for a computer against a real relay.

## End-to-end cases

The manual end-to-end checklist for a release candidate is in [e2e-cases.md](e2e-cases.md).
