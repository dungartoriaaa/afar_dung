# Contributing to Afar

Thanks for helping. Bug reports, fixes and tests are the most useful contributions right now.

Security problems do not go in issues: follow [SECURITY.md](SECURITY.md).

## Before you start

- For a bug, open an issue with the steps that show it, unless the fix is small and obvious.
- For a new feature or a change in behaviour, open an issue first and wait for a reply. Afar keeps a narrow scope on purpose, so a pull request for something not agreed may be closed.

## Set up

You need Node.js 22 or newer, pnpm (the version in `package.json`, for example through `corepack enable`) and Claude Code 2.1.287 or newer for the mod's tests.

```sh
pnpm install
pnpm typecheck
pnpm test
claude plugin test plugin
```

`pnpm dev:relay` and `pnpm dev:web` start a local relay and phone app.

## The mod

`plugin/` is a Claude Code mod: its hooks module runs inside every Claude Code session. A few things differ from ordinary TypeScript:

- **The bundle is committed.** After changing anything under `plugin/src`, run `pnpm build:plugin` and commit `plugin/hooks/register.js` and `plugin/src/vendor/deps.js` with your change. CI fails when they do not match the source.
- **No Node.js.** The module has no Node APIs, timers or sockets. Everything outside it goes through `$` (`$.clock`, `$.http.fetch`, `$.fs`, `$.store` and so on). Spell each call in full at the call site, `$.store.get(key)`, and never keep part of `$` in a variable: the engine reads the source and refuses the module otherwise.
- **Check names against the types.** Claude Code writes the mods API declarations for the installed build into `plugin/.claude-plugin/types/` when it loads the mod: start it once with `claude --plugin-dir plugin`. Until then `pnpm typecheck` skips the mod. Use the event names, methods and elements found there; do not guess.
- **Older Claude Code builds.** Afar supports Claude Code 2.1.287 and newer. Anything newer than that goes through `plugin/src/compat/`, gated in `features.ts` on the first build that has it, with a fallback for older builds. CI runs the mod's tests on several builds from 2.1.287 up; to run them on one yourself, install that version of `@anthropic-ai/claude-code` in a scratch folder and run its `claude plugin test plugin` with `DISABLE_AUTOUPDATER=1` set, so it does not update your own install.

## Rules a change has to keep

Every change keeps these:

- **Privacy.** Titles, prompts, output, file paths and images leave the computer only encrypted. The relay never receives plaintext or keys. No analytics or telemetry that carries content.
- **Never loosen permissions.** Afar only answers decisions Claude Code would ask the person about. On any error, timeout or lost connection, Claude Code's own prompt appears. A failure may delay a decision, never approve one.
- **The phone never widens what Claude may do.** Commands and settings from the phone pass an allowlist.
- **No Claude credentials.** Never read, send or proxy OAuth tokens or API keys, and never call claude.ai or a model directly.
- **Claude's output is untrusted on the phone.** No `innerHTML`, no raw HTML from markdown.
- **WebCrypto only** in `packages/protocol`, so the same code runs in the mod and in browsers.

## Style

- TypeScript strict, small modules, tests for the behaviour you change.
- Phone app: SolidJS and hand-written CSS with the tokens in `web/src/styles/tokens.css`. Every visible string goes behind an i18n key in `web/src/i18n/`: English in `en.ts`, then the same key in every other language file (the type check fails if one is missing).
- No em dashes in UI text or docs.

## Pull requests

- Branch names: `feat/<topic>`, `fix/<topic>` or `docs/<topic>`.
- One change per pull request. Say what you verified and where: the OS, the Claude Code version (`claude --version`) and the surface (terminal, Desktop app or VS Code), plus the phone and browser for phone app changes.
- Leave out personal data: no real names, paths, session content or keys in code, tests, screenshots or logs.

By contributing you agree that your work is released under the [MIT License](LICENSE).
