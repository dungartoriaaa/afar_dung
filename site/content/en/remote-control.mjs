// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/claude-code-remote-control-alternative/",
  updated: "2026-12-14",
  title: "Claude Code Remote Control alternative | Afar",
  description: "Afar next to Claude Code Remote Control: sign-in, who can open a session, what the server in between can read, permission modes and setup, with sources.",
  sections: [
    {
      type: "hero",
      title: "An alternative to Claude Code Remote Control",
      lead: "Afar puts Claude Code on your phone with no Claude login there, through a relay that cannot read your messages.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "Which one fits you",
      sides: [
        {
          title: "Use Remote Control when",
          items: [
            `you have a Claude plan and want nothing to set up: it is [one command](${RC}#start-a-remote-control-session) in Claude Code`,
            `you want Anthropic's own app, from [the App Store or Google Play](${DOCS}/mobile#get-the-app)`,
            `you work in [the VS Code extension](${RC}#start-a-remote-control-session)`,
            `you want to switch a terminal session to Accept edits or Auto [from the phone](${DOCS}/mobile#limitations)`,
          ],
        },
        {
          title: "Use Afar when",
          items: [
            `Claude Code runs on an API key, which Remote Control [does not support](${RC}#requirements)`,
            "you would rather not sign in to Claude on the phone",
            "you want the server in between to be yours, and unable to read what it carries",
            "you also want Claude in your own Chrome, with no account in the extension",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "The main difference is in the middle",
      body: "Both keep Claude Code and your files on your computer, and both send messages through a server. They differ in what that server holds.",
      phone: { title: "Your phone", body: "Paired with each computer by QR code and six digits. There is no Claude login on it." },
      relay: { title: "Afar's relay", body: "Passes encrypted messages on. For a phone that is offline it keeps them, still encrypted: most for up to a day, a waiting decision for up to a week." },
      computer: { title: "Your computer", body: "Keeps the conversation. Older messages load from there as you scroll." },
      after: `If you move to Afar for privacy, turn Remote Control off too, because its transcript is stored while it is connected. The setting is [\`disableRemoteControl\`](${RC}#connection-and-security).`,
    },
    {
      type: "compare",
      title: "Side by side",
      body: "What this page says about Remote Control comes from Claude Code's documentation, read on 14 December 2026, with a link to the source. Products change, so the linked page has the last word.",
      head: ["Question", "Afar", "Remote Control"],
      rows: [
        ["What does it need?", "Claude Code 2.1.287 or newer, with whatever sign-in it already uses. Afar never touches that sign-in.", `A Pro, Max, Ultra, Team or Enterprise plan and a claude.ai sign-in. Not available with an API key, an LLM gateway or a provider such as Amazon Bedrock. [Requirements](${RC}#requirements)`],
        ["What happens on the phone?", "No login. Scan a QR code, then type six digits on the computer. Afar runs in the phone's browser.", `Open the Claude app or claude.ai/code, [signed in](${DOCS}/mobile#get-the-app) with the same account and organization as Claude Code.`],
        ["Who can open a session?", "Only the phones and browsers you paired with that computer.", `Devices signed in to your account. [Trusted Devices](${RC}#trusted-devices), off by default, limits it to devices you enrolled.`],
        ["What can the server read?", "Nothing you type or see: messages are end-to-end encrypted. The relay sees IP addresses, timing, sizes and which phone talks to which computer.", `Traffic goes through the Anthropic API over TLS. While connected, the transcript is [stored on Anthropic servers](${RC}#connection-and-security).`],
        ["Whose server is it?", "Yours: your computer through Tailscale Funnel, your Cloudflare account or your own server. A shared relay exists for a quick try.", `Anthropic's, with [nothing to run yourself](${RC}#connection-and-security).`],
        ["Does it open ports?", "No. The computer only connects out.", `No. The computer [only connects out](${RC}#connection-and-security).`],
        ["Where do sessions run?", "In a terminal or Claude Desktop, on your computer or on a server over SSH.", `In a terminal, Claude Desktop or [VS Code](${RC}#start-a-remote-control-session).`],
        ["Which modes from the phone?", "Plan for a terminal session. For Claude Desktop, any mode Desktop offers, with a confirmation on the computer for one that asks less.", `Manual, Accept edits, Plan and Auto, but [not Bypass permissions](${DOCS}/mobile#limitations).`],
        ["What if I close every window?", "`/afar keep-on` keeps the computer reachable with no Claude Code window open.", `The session [goes offline](${RC}#limitations) when its \`claude\` process stops, until you bring it back.`],
        ["How do I get told?", "A notification when Claude needs you or finishes. iPhone needs the Home Screen app and iOS 16.4.", `A push from the Claude app, with [two switches](${RC}#mobile-push-notifications) in \`/config\`.`],
        ["Who makes it?", "An independent open-source project, first released in December 2026.", `Anthropic. It is [a Claude Code feature](${RC}).`],
      ],
    },
    {
      type: "install",
      title: "Try it next to Remote Control",
      lead: "Afar replaces nothing in Claude Code, and the two can be used side by side. You need Claude Code 2.1.287 or newer.",
    },
    {
      type: "faq",
      items: [
        { docs: "Is there an alternative to Claude Code Remote Control?" },
        { docs: "Does it need a particular Claude plan, or work with an API key?" },
        { docs: "How do I approve Claude Code permission prompts from my phone?" },
        { docs: "What happens when my phone loses the connection?" },
        { docs: "Does the phone get my code?" },
        { docs: "What is tested, and where?" },
      ],
    },
    { type: "guides" },
  ],
};
