## What changes

<!-- What this does and why. Link the issue it closes. -->

## How it was checked

<!-- Commands run, and where: OS, Claude Code version (`claude --version`), surface (terminal, Desktop app or VS Code), and the phone and browser for phone app changes. -->

- [ ] `pnpm typecheck` and `pnpm test` pass
- [ ] `claude plugin test plugin` passes (mod changes)
- [ ] `pnpm build:plugin` was run and `plugin/hooks/register.js` and `plugin/src/vendor/deps.js` are committed (mod changes)
- [ ] New visible text has a string in every language file in `web/src/i18n/` (phone app changes)
- [ ] No personal data, paths, session content or keys in code, tests or screenshots
