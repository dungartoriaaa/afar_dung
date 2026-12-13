# Several environments and accounts on one computer

People run Claude Code in several places on one computer at the same time, often signed in to different accounts: Claude Desktop (its own sign-in), the CLI in a terminal (the sign-in of its configuration folder, `~/.claude` or a `CLAUDE_CONFIG_DIR` profile), the VS Code extension, and the CLI in VS Code's terminal. This page says how Afar keeps them apart and together.

## One computer per Afar store

Everything Afar keeps (the computer's keys, paired phones, the session list, the hub's claim, mailboxes, the Chrome profile picked last) is in the mod's `$.store`, a file in the plugin data folder: `<plugins folder>/data/<plugin>`, where the plugins folder is `CLAUDE_CODE_PLUGIN_CACHE_DIR` when set, else `plugins` in Claude Code's configuration folder. One store is one computer on the phones.

- **Desktop, terminals and VS Code on `~/.claude`** share one store: one computer, one session list, one hub (whichever session holds the claim). Each session's row says where it runs.
- **A profile Afar opens** (from the phone's new-session screen or `/afar account`) starts with `CLAUDE_CODE_PLUGIN_CACHE_DIR` set to the default plugins folder, so it shares the default store: same computer, same list, same phones.
- **A profile started by hand** (`CLAUDE_CONFIG_DIR=~/.claude-work claude`, with Afar installed there) has a store of its own, so it is a separate computer: its own keys and room on the relay, its own paired phones and hub. Its name on the phones is the host name with the profile folder's name, `DEVBOX (claude-work)`, so the two are told apart. Pair the phone with it once like any computer, or open the profile from Afar instead so it joins the default computer.

Two stores never fight: their rooms are keyed by different computer keys, and the helper's local ports (direct link, socket, dashboard) are picked free each time. The two services Afar installs for the whole user, the background host (`/afar keep-on`) and the relay on this computer (`/afar relay`, a fixed port), belong to the default profile: a separate profile refuses to install them, with a line that says to run it from a Claude Code without `CLAUDE_CONFIG_DIR`.

## What each session shows

Each session's summary carries `surface` (`desktop`, `cli`, `vscode`, or `background` for one Afar started with no window) from `CLAUDE_CODE_ENTRYPOINT` (`claude-desktop`, `claude-vscode`, anything else is a terminal), and `email`, the account it runs on:

- a terminal or VS Code session: the email Claude Code recorded at its profile's sign-in (`oauthAccount` in that profile's `.claude.json`), never a credential;
- a Claude Desktop session: Desktop signs in by itself, so the profile's email would be the CLI's. Only what the engine says of the session's own sign-in counts (`$.session.identity()`, 2.1.335): its email, or the profile whose recorded `accountUuid` is that account. Where the engine says nothing (older builds, or the privacy mod refuses), no account is shown for it.

The phone and the desktop app show a quiet badge on each row (Desktop, Terminal, VS Code, with the account's name when the computer has several) and the account in the session's sheet.

## Starting a new session

`accounts.list` offers `environments` whenever there is a choice:

| Environment | Listed | Can start when | Otherwise |
| --- | --- | --- | --- |
| Claude Desktop | a Desktop session is live, or one ran on this computer | a Desktop session is live | `no-desktop`: open Claude Desktop first |
| Terminal, per account | always | a terminal (or VS Code, or windowless) session is live, or the keep-on host runs | `no-cli`: open Claude Code in a terminal first, or turn on keep-on |
| VS Code | a VS Code session ran on this computer | never from a phone | start it in VS Code |

The default is the environment last started from a phone on this computer, else Desktop when it can start, else the terminal under the default account. The terminal's account is the one New sessions use names on the dashboard's Accounts page (`isPreferred` in `accounts.list`, kept in the store as `accounts.preferred`), else the default profile; setting it also makes the terminal the environment preselected next. Running sessions are untouched.

## The dashboard's Accounts page

`/afar dashboard` lists one card per sign-in: Claude Desktop's (read only, its email only where its engine reports it), the default profile and each profile Afar added, with the email and organization Claude Code recorded in its `.claude.json` and the sessions live on it now (Afar's registry: a Desktop session by its `surface`, any other by its summary's `account`). Add account makes the profile and opens `claude` in a terminal under it; its card says Waiting for sign-in until Claude Code records the sign-in. Remove forgets an added profile and never deletes its folder.

Move sessions carries live and recent closed conversations of every profile, Desktop's included (kept in `~/.claude/projects`, told apart by their transcript's `entrypoint`), to a signed-in profile: each is copied there (`bringOver` in copy mode, the original kept), or resumed where it is when it is already in that profile's folder, then resumed in a new terminal under the target, forked to a new id. At most three run at once, each row with its own progress. Only once Afar's registry shows the new session running, and only when the person ticked Stop the old session after it moves, does the old terminal session get an ask in the store (`accounts.stopAsks`), which it takes at its next tick and ends itself as `/exit` would. Desktop and VS Code sessions are ended by the person.

`session.new` carries the pick as `environment` (`desktop` or `terminal`, with `account` for a terminal). The hub starts it itself when it is of that kind; otherwise it leaves the ask in the store (`launch.delegated`), a live session of that kind takes it at its next tick and starts it, and the hub passes the answer back (`plugin/src/launch/delegate.ts`). So a Desktop start always runs in a Desktop session, through Desktop's own `ccd_session` tool and sign-in, and a terminal start always runs in a terminal Claude Code, whichever session is the hub. With none live the ask is refused at once with `no-desktop` or `no-cli`; it is never started in another environment or under another account. A phone that sends no `environment` gets the old behaviour: the hub's own kind decides.

Settings a session changes for itself (mode, effort, model) always run in that session's own process, through Desktop's tools in Desktop and slash commands in a terminal, so they need no routing.

## Chrome

The browser link is per user, not per store: each Chrome profile's native host writes a discovery file to the Afar folder (`%LOCALAPPDATA%\Afar`, `~/Library/Application Support/Afar`, `~/.local/state/afar`) and answers any local caller holding its token, and the extension groups tabs per session. So Desktop, terminal and VS Code sessions use the same profiles at the same time, and no session takes the link from another. VS Code sessions start as not interactive, like Desktop's, and get the browser tools because a person is there.

A session uses the profile named in the call, else the one picked last on this computer while it is connected, else the connected profile whose tab the person switched to last, else the newest connected one, all with no question ([Choosing a profile](architecture.md#choosing-a-profile)). Sites, risky clicks and uploads are asked about only in Careful mode.
