# Chrome

<sub>**English** · [Tiếng Việt](vi/chrome.md) · [简体中文](zh-CN/chrome.md) · [日本語](ja/chrome.md) · [한국어](ko/chrome.md) · [Español](es/chrome.md) · [Português (Brasil)](pt-BR/chrome.md) · [Deutsch](de/chrome.md) · [Français](fr/chrome.md)</sub>

Claude Code can work in your own Chrome on your computer, in the profile you pick and already signed in to your sites: read a tab you have open, click through a flow, fill in a form, take screenshots, or check a page's console errors and network requests. Ask for it at the computer or from the phone. Each step and its screenshots show in the session.

It needs Claude Code 2.1.328 or newer, in a terminal or in Claude Desktop.

<picture>
  <source srcset="media/chrome/at-work.webp" type="image/webp">
  <img src="media/chrome/at-work.png" width="100%" alt="Chrome on the left with a blue tab group named Check pricing holding Claude's two tabs, the pricing page open and the Afar Browser Link popup showing Connected. On the right, the same Claude Code session in Afar lists each browser step: the profile it chose, the page it opened, the click on Yearly and two screenshots.">
</picture>

## What you see

<table>
<tr>
<td width="33%" valign="top"><img src="media/screens/phone-chrome.webp" alt="A session on the phone: Claude chose the Chrome profile Work, opened example.com/pricing, took a screenshot, clicked Yearly and took another screenshot."></td>
<td width="33%" valign="top"><img src="media/chrome/popup.png" alt="The Afar Browser Link popup: Connected, this tab is in Claude's tab group, Claude's tab groups listed by session, switches for Full DevTools access and Careful mode, and Stop Claude in this browser."></td>
<td width="33%" valign="top"><img src="media/chrome/hand-over.png" alt="The popup on a tab you opened yourself: pick the session Fix checkout flow and click Let Claude use this tab."></td>
</tr>
<tr>
<td valign="top"><b>Every step in the session.</b> Which profile Claude picked, each page, click and form, and the screenshots, on the computer and on your phone.</td>
<td valign="top"><b>The extension's popup.</b> Claude's tab group for each session, Full DevTools access, Careful mode, and one button that stops Claude in this browser.</td>
<td valign="top"><b>Hand over a tab.</b> On a tab you already have open, pick the session and click once. The tab joins that session's group.</td>
</tr>
</table>

## Set it up once per Chrome profile

1. Ask Claude to "connect my Chrome", or type `/afar chrome connect`. Neither asks a question: your request is the go-ahead. Afar downloads its helper, checks it against its pinned SHA-256, and names the folder that holds the Afar Browser Link extension:
   - Windows: `%LOCALAPPDATA%\Afar\extension`
   - macOS: `~/Library/Application Support/Afar/extension`
   - Linux: `~/.local/state/afar/extension`
2. In the Chrome profile Claude should use, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick that folder.
4. Ask for something: "open example.com and read the page title", or "why is my tab on localhost:3000 blank?".

## When Afar updates

Chrome does not update an extension loaded with Developer mode, so Afar does it: after an update, the next Claude Code session writes the new build into the same folder and asks the extension to reload itself. Nothing to do on your side. If Claude says the extension is too old to reload by itself, open `chrome://extensions` in that profile and press the reload arrow on **Afar Browser Link**, once.

## Which profile Claude uses

Nobody is asked. Claude takes the profile you name ("use my Work profile"), else the default kept on this computer, else the connected profile whose tab you switched to last, else the newest connected one. When more than one profile is connected, Claude tells you which one it used and how to switch. A profile you name becomes the default for later sessions on this computer. Tabs of every connected profile stay usable in one session, so Claude can read in one profile and fill in a form in another.


## What stays in your hands

- **Claude decides by default.** Afar adds no questions of its own; Claude checks with you before something you did not ask for that cannot be undone, such as sending, paying or deleting.
- **Careful mode** is optional, per Chrome profile, and off until you turn it on with `/afar chrome careful on`, the dashboard or the extension's popup (never from a phone). Then Afar asks before Claude opens a new site and before a click that sends, deletes or submits, each with **Always allow**, and always asks before a payment or an account-security change.
- **Passwords and codes.** Afar's instructions tell Claude never to type into password, one-time code or card number fields: it names the field and leaves it to you or your password manager. In Careful mode Afar also refuses those fields itself.
- **Your tabs stay yours.** Claude's tabs stay in their own tab group until the session ends. It closes your tabs only when you ask and never moves them. If you type in a tab it is using, it waits until you hand the tab back from the extension.
- **Debugging tools** (console, network, page scripts) need full DevTools access, a switch in the extension's popup that you can turn off.
- **Your permission rules still count.** A deny rule in Claude Code's settings (for example `mcp__afar__browser_eval` in `permissions.deny`) refuses that tool, and a rule that asks for it asks on the computer.
- **Local only.** There is no cloud bridge: Claude reaches only the Chrome on this computer.

## Commands

| Command | What it does |
| --- | --- |
| `/afar chrome connect` | Set up the helper and the extension, or connect again |
| `/afar chrome status` | The linked profile, Careful mode and what it always allows |
| `/afar chrome careful on` / `off` | Turn Careful mode on or off for a profile |
| `/afar chrome stop` | End the link (Stop in the extension does the same) |
| `/afar chrome forget <site>` / `all` | Drop a Careful mode "Always allow" answer, or all of them |

How it works under the hood: [Chrome link](dev/chrome-link.md) and [architecture](dev/architecture.md#local-chrome-control).
