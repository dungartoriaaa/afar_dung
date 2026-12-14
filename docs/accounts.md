# Several Claude Code accounts

<sub>**English** · [Tiếng Việt](vi/accounts.md) · [简体中文](zh-CN/accounts.md) · [日本語](ja/accounts.md) · [한국어](ko/accounts.md) · [Español](es/accounts.md) · [Português (Brasil)](pt-BR/accounts.md) · [Deutsch](de/accounts.md) · [Français](fr/accounts.md)</sub>

Keep more than one Claude Code account on a computer, for example work and personal, and open sessions under either one. Each account has its own profile folder, so sign-ins and settings never mix.

## Commands

| Type in Claude Code | What it does |
| --- | --- |
| `/afar account` | Lists your accounts with their label, email and organization; the current one is marked |
| `/afar account add Personal` | Adds an account and opens a terminal on its new profile, where you sign in with `/login` |
| `/afar account Personal` | Moves this conversation to that account: it resumes in a new terminal in this project, and this session ends once it runs there. An account not signed in yet opens a terminal for `/login` instead |
| `/afar sessions` | Lists conversations from your other accounts so you can bring one here |

The `/afar` pane has an accounts tab, and you can also ask in plain words: "open this project under my personal account".

## Hand a session over

`/afar sessions` lists conversations from your other accounts. Pick one, then:

- **Copy** it: the original stays where it is.
- **Move** it: the original goes once the copy is checked, and a backup is kept.

Moving a conversation out of an organization's account asks first. The conversation then resumes under the account you are using.

From the phone, **Continue on another account** in a session's options does the same: the computer opens a new terminal in the project and resumes the conversation there.

## Claude Desktop

Claude Desktop holds one sign-in at a time, in its data folder. In a Claude Desktop session the accounts tab lists Claude Desktop's own accounts:

- **Switch**: Claude Desktop closes and opens again on the other account, and this conversation reopens there.
- **Add account**: Claude Desktop opens again signed out, for you to sign in to the new account. The account you were on is kept.

Afar sets the current account's data folder aside under its name and puts the other account's folder in its place. Nothing is deleted, and Afar never opens the sign-in inside those folders. Folders already set aside next to Claude Desktop's own, by a script of yours for example, are listed too.

A small window shows each step. It waits for you to quit Claude Desktop (on Windows, right-click the Claude icon by the clock and choose Quit; on macOS, Afar asks it to quit), renames the two folders and opens Claude Desktop again. Press Enter there later to go back to the account you were on.

The conversation reopens by itself when Claude Code in a terminal is signed in to a Claude account. Otherwise start a session in Claude Desktop, type `/resume` and pick it. If that account has used Code in Claude Desktop before, the conversation shows in its sidebar too.

On Linux, Claude Desktop may keep its sign-in in the system keyring (GNOME Keyring or KDE Wallet) instead of its folder. There a switch can leave Claude Desktop on the same account.

## What Afar touches

Afar never reads, copies or sends your Claude credentials. Each account signs in with Claude Code's own `/login` in its own profile folder. More: [privacy and security](privacy-security.md).

For developers: [environments and accounts](dev/environments.md).
