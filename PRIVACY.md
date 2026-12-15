# Privacy policy

Last updated: 2026-12-15.

This policy covers Afar: the plugin for Claude Code, Afar's helper program (`afar-core`), the Afar Browser Link extension for Chrome and Edge, the phone app at `https://afar-app.afarhq.workers.dev` and the public relay at `https://afar-relay.afarhq.workers.dev`. Afar is a free, open-source project (MIT license), not a company. It is not made, sponsored or endorsed by Anthropic.

**In short:** Afar has no accounts, no analytics, no ads and no tracking. The project never receives your prompts, your code, your sessions or the pages you browse. Everything below can be checked in this repository.

## Afar Browser Link (the browser extension)

The extension does something only when a Claude Code session on your computer asks it to, through Afar's helper. It then reads:

- the list of tabs in that browser profile: each tab's title, and its address if it is a web page (settings, file and extension pages are listed without one);
- from a tab the session is using: the page's accessibility tree (its structure, names and visible text), element positions, the page's text, scroll position and window size through three fixed expressions, screenshots, and the other read-only page details allowed in [`extension/src/background/policy.ts`](extension/src/background/policy.ts);
- whether you clicked or typed in a tab Claude is using (only that it happened, not what or where), so that Claude pauses there;
- with **Full DevTools access** on (a switch in the extension's popup, on unless you turn it off): from a tab the session is using, what Chrome's DevTools shows for it. That is its console messages and errors, its network requests (addresses, status, timing, sizes and headers, with the values of credential headers such as cookies and authorization left out), a response body when Claude asks for one, the results of scripts Claude runs in the page, and anything else a DevTools command on that page returns, which can include data of the site you are signed in to there and that page's own cookies.

**Where it goes.** Only to Afar's helper on the same computer, through the browser's native messaging. The extension makes no network requests of its own and has no server.

**What it stores.** In `chrome.storage.local`: a random ID for the browser profile, so the helper can tell your profiles apart; your Full DevTools access and Careful mode settings; the sites and kinds of click you answered **Always allow** to in Careful mode; and the build it last reloaded to. Its working state (the sessions using the profile, their tab group colours, which tabs Claude opened or was handed, which tabs it is attached to) is in `chrome.storage.session`, which the browser keeps in memory and clears when it quits. With Full DevTools access on, it also keeps in memory the recent console messages and network requests of the tabs Claude is using (at most the last 500 of each per tab, for 8 tabs; no response bodies), forgotten when a tab loads a new page, closes or is let go at the end of a turn, and when you turn the setting off. Nothing is synced.

**What it cannot do.** Read your saved passwords or other sites' cookies and storage; read your files; use settings, file or extension pages of yours; act on the whole browser; move your own tabs; let the helper or a web page change its Full DevTools access or Careful mode setting. With Full DevTools access off, it also cannot run scripts sent to it or read a page's cookies, storage or network data.

**What Claude can do when your request needs it.** Attach a file from this computer to a page's file field, such as a picture you asked it to upload, once you have turned on "Allow access to file URLs" for the extension: the page then gets the file, the extension never reads it, and files that hold keys or sign-ins are refused. Close a tab of yours when you ask, never one you are using or used in the last 10 seconds.

**Passwords and codes.** Claude is told never to type into password, one-time code and card number fields and to leave them to you. In Careful mode Afar also refuses those fields itself.

The use of information received through Afar Browser Link adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements: it is used only to let your own Claude Code session work in your browser, never sold, never used for advertising, and never transferred to anyone except as described here.

## Afar's helper (`afar-core`)

The helper runs on your computer. When you connect a browser profile, the browser starts it, and it:

- reads that profile's name, the email address it is signed in with, and its colour from the browser's own `Local State` file, so Claude Code can call the profile by name and tell two profiles apart;
- writes them, with a random token and a local port number, to a file in Afar's folder inside your user profile (owner-only on macOS and Linux), and deletes the file when it exits;
- listens only on `127.0.0.1`, answers only requests that carry that token, and refuses requests that come from web pages.

The plugin downloads the helper from this project's GitHub releases over HTTPS the first time it needs it, for Chrome, the direct link to your phone, the dashboard or a relay on this computer, and checks its SHA-256 against the value pinned in the plugin before running it. GitHub sees that download as it sees any other.

## The plugin on your computer

The plugin runs inside Claude Code on your computer. It reads:

- the conversation of your Claude Code sessions, the session files Claude Code keeps on the computer and the project files a session shows, so that the devices you paired can show them;
- the email and organization Claude Code recorded for each of your accounts, to label them. It never reads the sign-in itself.

It keeps its keys, the list of paired devices and its settings in Claude Code's plugin storage on the computer.

Once a day, and when you open `/afar`, it reads Afar's latest version number from this repository on `raw.githubusercontent.com`. The request carries nothing about you or your sessions; GitHub sees your IP address, as with any web request.

## Claude Code and your model provider

What Claude reads through Afar (page text, screenshots, tab titles and addresses, the profile's name and email, and with Full DevTools access on, console, network and script results) becomes part of your Claude Code conversation, like anything else Claude reads. Claude Code sends the conversation to the model provider you have set up (for example Anthropic, Amazon Bedrock, Google Vertex AI or Microsoft Foundry), under that provider's terms. Afar never calls a model itself and never sees your Claude credentials.

## Your phone and the relay

If you pair a phone, your sessions are mirrored to it end-to-end encrypted: messages are encrypted on one device and decrypted only on the other.

- **The relay** forwards the encrypted messages and keeps the routing details it needs: which computer and phone a message is for, its sequence number and time, sizes, your IP address while a request is in flight, a SHA-256 of the time window and your IP address to limit pairing attempts (deleted when the window ends), and a hash of each device's relay token. Waiting messages are deleted once read or after 24 hours, a waiting decision and its answer after a week. The full list is in [SECURITY.md](SECURITY.md#what-each-part-sees). Request logging is turned off for the relay and the app (`observability` in their `wrangler.toml`). Cloudflare, which runs them, handles IP addresses and traffic under its own privacy policy. You can run your own relay instead.
- **The direct link.** When the network allows, the phone and the computer connect to each other directly, still end-to-end encrypted. For that, each asks a public STUN server (`stun.cloudflare.com`, or Google's `stun.l.google.com`) for its own public IP address, and the two learn each other's IP addresses. The STUN server sees that address and nothing else. You can turn the direct link off ([how](docs/direct-link.md)).
- **Notifications** go from your computer straight to your phone's push service (Apple's, Google's or Mozilla's), encrypted. The push service sees the encrypted notification, its size and timing.
- **The phone app** is static files. Its keys stay in your phone's browser. It contains no analytics and loads no code, fonts or images from other sites; the only other address it talks to is the relay.

## The stores

When you install Afar Browser Link from the Chrome Web Store or Microsoft Edge Add-ons, Google or Microsoft handle that install under their own privacy policies. The Afar project sees only the install counts the stores show every publisher.

## What Afar does not do

Afar does not sell, rent or share personal data; it has none to share, since nothing you do reaches the project. It does no advertising, tracking or profiling, and it is not directed at children.

## Your choices

- Remove the extension from the browser at any time; Stop in its popup detaches Claude from every tab at once.
- Turn Full DevTools access off in the extension's popup to keep Claude to reading and using pages without page scripts, console or network data.
- `afar-core register-native-host --unregister` removes the helper's registration from your browsers.
- Remove a paired phone from the computer or from the phone, and uninstall the plugin from Claude Code's `/plugin` menu.

## Changes and contact

Changes to this policy are made in this file, and its history in the repository shows each change and its date. Questions: open an issue at `https://github.com/nk-batman21/afar/issues`. Security problems: report them privately as [SECURITY.md](SECURITY.md) explains.
