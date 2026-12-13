# extension

Afar Browser Link: the small Chrome extension that connects one Chrome profile to Afar on the same computer through native messaging. No sign-in, no server, no host permissions.

Design: [docs/architecture.md](../docs/dev/architecture.md#local-chrome-control). Wire contract: [docs/chrome-link.md](../docs/dev/chrome-link.md).

## What it does

- Connects to the native host `dev.afar.chrome` (`afar-core`, started by Chrome) and says hello with a random `instanceId` made once per profile and kept in `chrome.storage.local`, so the host can find the profile and its name. When the host exits it reconnects (1 s, 2 s, 4 s ... capped at 30 s). The open port keeps the service worker awake; what must survive a worker restart is kept in `chrome.storage.session`.
- Opens tabs for a Claude Code session in that session's tab group, "Claude · <title>", one colour per session.
- Relays Chrome DevTools Protocol commands to any tab of the profile the person is not using right now (a tab of theirs only on an `http:`/`https:` page), as the person's **Full DevTools access** switch allows ([`src/background/policy.ts`](src/background/policy.ts), [docs/chrome-link.md](../docs/dev/chrome-link.md#full-devtools-access)). On (the default): any method on the page, page script included, except what acts on the whole browser or profile (`Browser`, `Target`, `Storage` and a few more domains, other sites' cookies), reaches files, closes the person's tab or would blind the input listener. Off: only the allowlist, with `Runtime.evaluate` for the fixed expressions in [`src/expressions.ts`](src/expressions.ts) alone, by exact match (the mod keeps the same strings); `Browser`, `Target`, `Storage` and `Fetch` are never relayed, nor cookie methods, nor anything that writes markup, reaches files or adds page script.
- With the switch on, keeps a bounded console and network log per attached tab ([`src/background/monitor.ts`](src/background/monitor.ts)) for `devtools.console`, `devtools.network` and `devtools.request`: the last 500 of each, for 8 tabs, credential header values left out, bodies asked of Chrome on demand.
- Detaches after 30 s without a call and at the end of each turn, so Chrome's debugging bar and the toolbar dot mean "Claude is acting right now".
- Pauses Claude in a tab the person types or clicks in (event `userInput`) until they hand it back from the popup. Without content scripts, the only view of page input is from inside the page, so on each attach the extension itself adds a listener in an isolated world (the page's scripts cannot see or call it) that reports trusted `pointerdown` and `keydown` through a CDP binding ([`src/background/user-input.ts`](src/background/user-input.ts)). That needs `Runtime.enable` and `Page.enable` on the attached tab; some bot checks can notice `Runtime.enable`. Input within 500 ms of Claude's own `Input.*` command counts as Claude's.
- Opens and navigates only `http:` and `https:` URLs (localhost included). Closes only tabs Claude opened, and never moves the person's tabs: one a session uses is marked as that session's in `chrome.storage.session` (`borrowed`), so the popup and Stop cover it, and the session's end lets it go where it is.
- Toolbar popup: whether the native port to Afar's helper is open (when it is not, a panel with the fix, `/afar chrome connect`, and a copy button; opening the popup tries again at once), this tab and **Let Claude use this tab** (with several sessions, which one gets it), the profile's session groups in Chrome's group colours and how many of the person's tabs Claude is using, the **Full DevTools access** switch with what it lets Claude do (kept in `chrome.storage.local`; only the popup changes it, and flipping it lets go of every tab), and **Stop** (detaches every tab at once and tells Afar). It follows the phone app's look, light and dark, in the phone's nine languages (`_locales/`).

Error codes in `{"type":"error"}` answers: `not-allowed` (a rule above), `devtools-off` (needs Full DevTools access, which is off), `bad-request` (missing or malformed params), `unknown-method`, `not-found` (no such tab), `failed` (Chrome or CDP refused; the message says why).

## Permissions and why

| Permission | Why |
| --- | --- |
| `nativeMessaging` | Talk to `afar-core` on this computer; nothing goes over the network |
| `debugger` | Read and act on the pages Claude uses (Chrome shows its debugging bar while attached) |
| `tabs` | List the profile's tabs with titles and URLs, open and navigate tabs |
| `tabGroups` | Name and colour each session's group |
| `storage` | Keep the profile's `instanceId` and the worker's state across restarts |

No host permissions and no content scripts. Because of `debugger`, Chrome's install prompt warns that the extension can read and change all your data: Afar acts only while a Claude Code session uses this profile, asks before Claude first uses each site in a session, never closes or moves your own tabs, and the code is open.

## Development extension ID

`gcfojioapkaibnapagkmcmnhkikojpjf`

It comes from the public key in `manifest.json` (`key`), so every unpacked copy gets the same ID and the native host can list it in `allowed_origins`. The private key is kept outside the repository and is only needed to pack a `.crx` with this ID. Store builds drop `key` (`scripts/pack.mjs` writes `release/afar-browser-link-<version>.zip`); the store assigns its own ID, which goes into `allowed_origins` when published ([releasing](../docs/dev/releasing.md)).

## Build, test, load

```sh
pnpm --filter @afar/extension test        # vitest, with a fake chrome API
pnpm --filter @afar/extension typecheck
pnpm --filter @afar/extension build       # writes extension/dist
pnpm --filter @afar/extension icons       # after design/brand/afar-app-icon.svg changes
pnpm --filter @afar/extension pack:store  # builds, then zips dist without `key` for the stores
```

To load it for development: open `chrome://extensions`, turn on **Developer mode**, **Load unpacked**, pick `extension/dist`. Then register the native host for that ID:

```sh
afar-core register-native-host --extension-id gcfojioapkaibnapagkmcmnhkikojpjf
```

It writes the host manifest for every installed Chromium browser, for the current user, no admin (`--unregister` removes it). Until then the popup says "Not connected" and shows the fix, and the worker keeps retrying.
