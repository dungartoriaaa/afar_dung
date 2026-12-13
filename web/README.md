# web

The phone app: an installable PWA built with SolidJS and Vite. Holds the device key in IndexedDB as a non-extractable WebCrypto key, renders sessions, threads and the decision dock, receives Web Push.

What each screen does: [docs/phone-app.md](../docs/phone-app.md). Visual tokens live in [src/styles/tokens.css](src/styles/tokens.css).

```
pnpm install
pnpm dev        # http://localhost:5174, demo data
pnpm typecheck
pnpm build
```

## Browser tests

Run these commands from the repository root. The browser installation is needed once.

```sh
pnpm --filter @afar/web exec playwright install chromium webkit
pnpm --filter @afar/web e2e
```

The command builds the protocol and web app, then runs headless Chromium and WebKit against a temporary loopback server. The tests use disposable browser contexts and simulated computers. The transport test pairs a fresh browser and exchanges sealed messages with a scripted peer through the production web client.

The runner can also use an existing build and select a browser, a suite or a group. On a fresh checkout with a prebuilt web directory, run `pnpm --filter @afar/protocol build` once for the scripted peer.

```sh
node web/e2e/run.mjs --engine webkit history/fold
node web/e2e/run.mjs --dist web/dist settings transport
```

| Previous scratch checks | Suite identifiers |
| --- | --- |
| `e2e-desk`, `e2e-shell` | `layout/desktop`, `layout/shell` |
| `shoot` and overflow, `steady` | `layout/responsive`, `layout/steady` |
| `e2e-scroll`, `e2e-history`, `e2e-open` | `history/scroll`, `history/paging`, `history/opening` |
| `e2e-composer`, `e2e-agents`, `queue-check` | `turn/composer`, `turn/agents`, `turn/queue` |
| `e2e-route`, `e2e-new-attach` | `settings/routes`, `settings/new-session` |
| `e2e-private`, startup guard | `session/profiles`, `session/startup` |
| `e2e-parity` | `decisions/parity`, `decisions/gesture` |

Each browser runs one suite at a time. A failure leaves a nonzero exit status after the remaining suites finish. The responsive tests cover 320, 375, 390, 430, 1440 and 1920 CSS pixels in both color schemes and in English and Vietnamese.

The sidebar retains its 50 ms budget. At least two of up to three warmed interaction samples must stay within budget. Chromium reports long tasks through the browser API. WebKit measures the synchronous session update because its engine does not expose long-task entries. The phone steadiness check samples the visible row through all 24 updates and at least 21 painted frames, with at most 1 CSS pixel of movement while reading.

## Layout

| Path | Contents |
| --- | --- |
| `src/model/types.ts` | View models the screens render |
| `src/remote/client.ts` | `RemoteClient`, the only boundary to pairing, relay and crypto |
| `src/remote/demo.ts` | Demo client with scripted sessions, decisions and hand-off |
| `src/i18n/` | Strings in nine languages (English defines the keys), language detection; every visible string has a key |
| `src/styles/` | Tokens and component CSS, no UI kit |
| `src/ui/` | Primitives: button, sheet, app bar, markdown (no `innerHTML`) |
| `src/screens/` | Pairing, home, thread, settings, revoked |
| `src/thread/`, `src/decisions/`, `src/sessions/` | Thread items, composer, slash palette, decision dock kinds, session sheet, hand-off flow |
