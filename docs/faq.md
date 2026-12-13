# Questions: Claude Code from your phone and in your Chrome

<sub>**English** · [Tiếng Việt](vi/faq.md) · [简体中文](zh-CN/faq.md) · [日本語](ja/faq.md) · [한국어](ko/faq.md) · [Español](es/faq.md) · [Português (Brasil)](pt-BR/faq.md) · [Deutsch](de/faq.md) · [Français](fr/faq.md)</sub>

What people ask when they want to use Claude Code away from the desk or let it work in their own browser, and how Afar answers it. Each answer links to the guide with the details.

## From your phone

### How do I approve Claude Code permission prompts from my phone?

Install Afar and pair the phone once ([getting started](getting-started.md)). Each prompt then shows on the phone with Claude Code's own choices, including "don't ask again" when Claude Code suggests a rule, and you answer there or at the computer, whichever comes first. A failure or a timeout never approves anything. Questions Claude asks and plans it wants approved work the same way ([phone app](phone-app.md#approvals)).

### How do I get a notification when Claude Code needs me or finishes?

Afar sends one to your paired phone when Claude needs a decision or finishes a turn, and stays quiet while you are at the computer. It needs the phone app on https; on iPhone, the app added to the Home Screen on iOS 16.4 or later, paired once from there ([notifications](phone-app.md#notifications)).

### Can I control Claude Code sessions in Claude Desktop from my phone?

Yes. Afar runs in Claude Code sessions in a terminal and in Claude Desktop, and the phone lists both. While Claude Desktop is open, a session that is asleep there wakes when you send it a message.

### Does it need a particular Claude plan, or work with an API key?

Afar has no plan of its own and never touches Claude Code's sign-in, tokens or API keys. It runs inside Claude Code, and a prompt from the phone runs exactly as if you typed it at the computer, with whatever Claude Code is signed in with. Afar itself is free.

### Is there an alternative to Claude Code Remote Control?

Afar is one. Remote Control needs a claude.ai subscription, does not support API keys, and works through your Claude account, so a session shows on every device signed in to it ([Claude Code docs](https://code.claude.com/docs/en/remote-control)). Afar pairs your phone with one computer by QR code and a 6-digit code, with no Claude login on the phone. Messages are encrypted end to end and travel over a relay you can run yourself. You can use both.

### Can I start a new session, send photos or use slash commands from my phone?

Yes. **New session** picks the folder, model and permission mode. The plus button adds a photo or a file, and `/` lists the built-in commands that make sense on a phone plus your own and your project's commands and skills ([phone app](phone-app.md)).

### Can I approve a plan or switch to Plan mode from my phone?

Yes. Approve Claude's plan from the phone; clearing the context or Ultraplan on approval stays on the computer. A terminal session can be switched to Plan from the phone; a Claude Desktop session takes any mode Desktop offers (Claude Code 2.1.335 or newer), and a switch to a mode that asks less also waits for approval on the computer.

### Can I stop Claude from my phone when it is stuck?

Yes. The stop button ends the turn under way, as Esc does at the terminal. Background commands Claude started keep running; the Agents sheet shows their output and stops them ([phone app](phone-app.md#agents)).

### How do I keep Claude Code reachable after I leave, with every window closed?

Type `/afar keep-on`, or ask Claude to "keep this running while I'm away". The computer then stays reachable with every Claude Code window closed, and you start or resume sessions from the phone. Keep the computer awake; if it sleeps, Claude Code pauses and your messages wait, encrypted, until it wakes ([getting started](getting-started.md#keep-the-computer-reachable)).

### What happens when my phone loses the connection?

The phone reconnects by itself and catches up. Messages for a phone that was offline wait in an encrypted mailbox: most for a day, decisions waiting for you for a week. The conversation itself stays on the computer, so older messages load as you scroll. Several phones and browsers can follow the same computer at once ([privacy and security](privacy-security.md)).

### Can I use Claude Code on a headless server over SSH from my phone?

Yes. Install Afar on the server, run Claude Code inside `tmux`, type `/afar` and scan the QR code shown in the terminal, or pair a browser with a link. Close the SSH window: the session keeps running and the phone keeps control ([servers over SSH](server.md)).

### Do I need a VPN, open ports or my own server?

No. The computer only connects out, to a relay that forwards encrypted messages it cannot read. Run the relay on your own computer through Tailscale Funnel, on your own Cloudflare account, or on your own server; each is yours alone. Afar's shared relay is there for a quick, experimental try ([relays](relays.md)).

## In your Chrome

### How do I let Claude Code use my real, signed-in Chrome?

Ask Claude to "connect my Chrome" (or type `/afar chrome connect`) and load the Afar Browser Link extension once per profile with Developer mode. Claude then works in that profile with the sites you are already signed in to: no new login, and no account in the extension ([Chrome](chrome.md)).

### Is there an alternative to Claude in Chrome that needs no extra login?

Afar's Chrome control is one. Claude in Chrome needs a Claude plan, and its extension signs in with the same claude.ai account as Claude Code ([Claude Code docs](https://code.claude.com/docs/en/chrome)). Afar's extension has no account: it talks only to Claude Code on the same computer, in the Chrome profile you name. It needs Claude Code 2.1.328 or newer.

### Can I choose which Chrome profile Claude uses?

Yes. Name it ("use my Work profile") and it becomes the default on that computer. Claude says which profile it picked in the session.

### Can several sessions use Chrome at the same time without mixing tabs?

Yes. Each session gets its own tab group. Claude closes your own tabs only when you ask and never moves them, and if you type in a tab it is using, it waits until you hand it back.

### Does it work in Microsoft Edge or Brave?

Afar is tested in Google Chrome. Its helper also registers for Microsoft Edge and Brave, where the extension loads with the same Developer mode steps, but those browsers are not tested yet.

### Can I stop Claude from doing something risky in my browser?

Claude is told to leave passwords, one-time codes and card numbers to you. Turn on Careful mode for a profile and Afar asks before Claude opens a new site and before a click that pays, sends or deletes, and refuses to type into those fields. The extension's popup has a button that stops Claude in that browser at once.

## Accounts

### How do I use several Claude Code accounts on one computer and switch between them?

Type `/afar account add Personal` to add one; each account keeps its own sign-in and settings. `/afar account Personal` opens a terminal in the same project under that account, or ask "open this project under my personal account" ([accounts](accounts.md)).

### Can I move a conversation to another Claude Code account?

Yes. `/afar sessions` lists conversations from your other accounts; copy one here or move it. From the phone, a session's sheet has **Continue on another account**.

## Still stuck?

Run `/afar doctor`, or see [Troubleshooting](troubleshooting.md).
