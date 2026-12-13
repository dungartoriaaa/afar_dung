# Several Claude Code accounts

<sub>**English** · [Tiếng Việt](vi/accounts.md) · [简体中文](zh-CN/accounts.md) · [日本語](ja/accounts.md) · [한국어](ko/accounts.md) · [Español](es/accounts.md) · [Português (Brasil)](pt-BR/accounts.md) · [Deutsch](de/accounts.md) · [Français](fr/accounts.md)</sub>

Keep more than one Claude Code account on a computer, for example work and personal, and open sessions under either one. Each account has its own profile folder, so sign-ins and settings never mix.

## Commands

| Type in Claude Code | What it does |
| --- | --- |
| `/afar account` | Lists your accounts with their label, email and organization; the current one is marked |
| `/afar account add Personal` | Adds an account and opens a terminal on its new profile, where you sign in with `/login` |
| `/afar account Personal` | Opens a new terminal in this project under that account; this session keeps running |
| `/afar sessions` | Lists conversations from your other accounts so you can bring one here |

The `/afar` pane has an accounts tab, and you can also ask in plain words: "open this project under my personal account".

## Hand a session over

`/afar sessions` lists conversations from your other accounts. Pick one, then:

- **Copy** it: the original stays where it is.
- **Move** it: the original goes once the copy is checked, and a backup is kept.

Moving a conversation out of an organization's account asks first. The conversation then resumes under the account you are using.

From the phone, **Continue on another account** in a session's options does the same: the computer opens a new terminal in the project and resumes the conversation there.

## What Afar touches

Afar never reads, copies or sends your Claude credentials. Each account signs in with Claude Code's own `/login` in its own profile folder. More: [privacy and security](privacy-security.md).

For developers: [environments and accounts](dev/environments.md).
