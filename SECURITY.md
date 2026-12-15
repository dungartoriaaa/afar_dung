# Security

## Reporting a problem

Please report a vulnerability privately with **Report a vulnerability** on this repository's Security tab, not in a public issue.

## What each part sees

**The relay** (Cloudflare Workers) forwards envelopes between your computer and your phones and keeps a short queue for a phone that is offline. Every message is encrypted before it leaves one end, so the relay cannot read prompts, output, file names, session titles or message types. It does see and keep:

- Routing fields of each envelope: the room (one per computer, 128 random bits), sender, recipient and sequence number, and when it was sent. A decision (an approval request or its answer) carries a plain `k: "d"` mark so the queue drops it last when full.
- Message sizes and timing, and your IP address while a request is in flight. To limit pairing attempts, new rooms and TURN credentials per address (an IPv6 address counts by its /64), it keeps a SHA-256 of the time window and your IP address, deleted when the window ends: a minute, or an hour for new rooms.
- For each paired phone and the computer: an id and a hash of its relay token. Queued envelopes are deleted once read or after 24 hours, decisions after a week. Pairing tickets expire after 3 minutes (the relay refuses one set to last over 5, which allows for a computer clock running fast), and the computer's sealed pairing reply stays readable until then.

A relay that misbehaves can delay or drop messages and learn the metadata above. It cannot read or forge them: each phone has its own key with the computer, and every message is authenticated and checked against replay.

**Push services** (the browser maker's, such as Google's or Mozilla's) receive notifications sent straight from your computer, never through the relay. They see the encrypted notification, its size and timing, and which browser it is for.

**The phone app** is static files on its own origin, separate from the relay, so the relay cannot send code to your phone. Your phone's key lives in the browser as a key that cannot be exported. The app lock (face or fingerprint unlock, on by default) is checked on the phone itself.

**Your computer** keeps its key pair and the list of paired phones in Claude Code's plugin storage. Photos you send land in an `afar-` folder of random characters in the OS temp folder, which only your user account can open, and are cleared after about a week.

## Pairing

Scanning the QR code starts a key exchange; the part of the link that carries the one-time secret is never sent to a server. The phone then shows a 6-digit code derived from that exact exchange, and you type it on the computer. Three wrong codes, a second scan or 3 minutes end the attempt. Only phones you confirmed this way can see or steer that computer's sessions, and you can remove any of them from the computer or from the phone.

## What a paired phone can do

A paired phone can do what you can do at the keyboard within the session's current permissions: send prompts, answer Claude's questions and approve or deny each tool call with the choices Claude Code's own prompt offers. That includes a "don't ask again" row when Claude Code suggests one for the request; the phone applies exactly that suggestion and needs a short hold when it writes a lasting rule into Claude Code's settings. It cannot change settings, plugins or MCP servers otherwise, and plugin commands stay on the computer. Of the permission modes it lists the ones the computer offers in that session. In a terminal it switches only to plan mode, as Shift+Tab does, for that session alone. In a Claude Desktop session it can pick any mode Desktop offers, and Desktop asks on the computer before a mode that asks less. Anyone holding your unlocked phone has that reach, which is why the app lock is on by default.

The full design is in [docs/architecture.md](docs/dev/architecture.md#crypto-and-pairing).
