export default {
  path: "/",
  updated: "2026-12-14",
  title: "Afar: Claude Code on your phone and in your real Chrome",
  description: "A free, open-source Claude Code plugin. Watch sessions, approve commands and send prompts from your phone, and let Claude work in your signed-in Chrome.",
  sections: [
    {
      type: "hero",
      title: "Claude Code on your phone. Claude in your real Chrome.",
      lead: "A free plugin for Claude Code. Approve commands and send prompts from anywhere, with no login on the phone.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "What you see on the phone",
      items: [
        { picture: "home", title: "Every session", body: "What needs you comes first, then recent sessions and projects." },
        { picture: "approve", title: "Commands waiting for a yes", body: "The choices Claude Code offers at the computer. Whoever answers first decides." },
        { picture: "thread", title: "The work as it happens", body: "Replies stream in as Claude writes them. Edits show their diff." },
        { picture: "chromeSteps", title: "Steps in your browser", body: "The profile Claude picked, each page and click, and the screenshots." },
      ],
      more: "All of it, and what stays on the computer: [control Claude Code from your phone](page:phone).",
    },
    {
      type: "showcase",
      title: "Claude works in the Chrome you already use",
      body: "Ask Claude to check a page, click through a flow or fill in a form. It uses the Chrome profile you pick, with the sites you are already signed in to.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "No new login", body: "The extension has no account of its own. Your sites stay signed in as they are." },
        { icon: "laptop", title: "Only this computer", body: "The extension talks only to Afar on the same computer. There is no cloud bridge." },
        { icon: "tabs", title: "Its own tab group", body: "Claude never moves your tabs. Type in a tab it is using and it waits until you hand it back." },
        { icon: "password", title: "Passwords are yours", body: "Claude is told to leave passwords, one-time codes and card numbers to you." },
      ],
      more: "Set-up, limits and how it differs from Anthropic's extension: [Afar and Claude in Chrome](page:chrome).",
    },
    {
      type: "feature",
      title: "Work and personal accounts, side by side",
      body: [
        "Keep several Claude Code accounts on one computer, each with its own folder and its own sign-in. Pick one when you start a session, or continue a conversation on the other account.",
        "How it works: [several Claude Code accounts](page:accounts).",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "The server in the middle cannot read your sessions",
      body: "The phone and the computer both connect out to a relay, so there are no open ports and no VPN. Messages are encrypted on one end and decrypted only on the other.",
      phone: { title: "Your phone", body: "Paired once, by QR code and six digits. Remove it from the computer at any time." },
      relay: { title: "The relay", body: "Sees IP addresses, timing, message sizes and which phone talks to which computer. Never prompts, output, file names or session titles." },
      computer: { title: "Your computer", body: "Runs Claude Code as before. Afar never reads, sends or proxies your Claude tokens or API keys." },
      after: "The relay can be yours alone: on your own computer through Tailscale Funnel (recommended), on your free Cloudflare account, or on your own server. Afar's shared relay is experimental and meant for a quick try. [Compare the relays](https://github.com/nk-batman21/afar/blob/main/docs/relays.md).",
    },
    { type: "guides", title: "Find your case" },
    {
      type: "faq",
      items: [
        { docs: "What does it cost?" },
        { docs: "Does it need an account?" },
        { docs: "Which Claude Code versions does it support?" },
        { docs: "Can I leave a computer running for days and use only my phone?" },
        { docs: "Do I have to learn Afar's commands?" },
        { docs: "What is tested, and where?" },
      ],
    },
  ],
};
