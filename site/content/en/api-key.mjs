// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/claude-code-remote-with-api-key/",
  updated: "2026-12-14",
  title: "Control Claude Code remotely with an API key | Afar",
  description: "Claude Code on an API key or your own ANTHROPIC_BASE_URL, followed from your phone. What needs a claude.ai sign-in, what does not, and what has been tested.",
  sections: [
    {
      type: "hero",
      title: "Control Claude Code from your phone with an API key",
      lead: "Afar runs inside Claude Code and leaves its sign-in alone, so an API key or your own base URL works too.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "What needs a claude.ai sign-in",
      body: "Claude Code has its own remote control and its own link to Chrome. Both go through a claude.ai account, so some setups cannot use them.",
      list: [
        `**Remote Control** needs a Pro, Max, Ultra, Team or Enterprise plan. API keys are not supported. It is also not available on Amazon Bedrock, Google Cloud's Agent Platform or Microsoft Foundry, or when \`ANTHROPIC_BASE_URL\` points at another host, such as an LLM gateway ([requirements](${DOCS}/remote-control#requirements)).`,
        `**Claude in Chrome** needs a paid Claude plan and a sign-in with \`/login\`. With an API key it stays off, and it is not available through those cloud providers ([prerequisites](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "If you do have a Claude plan, they may be all you need. The comparisons with [Remote Control](page:remote-control) and [Claude in Chrome](page:chrome) say when.",
    },
    {
      type: "facts",
      title: "What Afar needs instead",
      items: [
        { title: "Claude Code, however it signs in", body: `Afar is a plugin that runs inside Claude Code, and such plugins [run whichever provider serves the model](${DOCS}/plugins/mods/overview#where-mods-run). A prompt from your phone runs as if you typed it at the computer.` },
        { title: "A relay your phone can reach", body: "Your own computer through Tailscale Funnel, your own Cloudflare account, or your own server. It carries encrypted messages and cannot read them." },
        { title: "Nothing from your key", body: "Afar never reads, sends or proxies API keys, and it never calls a model itself." },
      ],
    },
    {
      type: "prose",
      title: "What has been tested",
      list: [
        "**Your own base URL:** tried on 14 December 2026 with Claude Code 2.1.346 on Linux. `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` pointed at a test server standing in for a provider, with a model name that is not Claude's. Afar installed, a phone paired, a prompt sent from the phone was answered, and a command waiting for approval showed up on the phone.",
        `**Amazon Bedrock, Google Cloud's Agent Platform and Microsoft Foundry:** not tested yet. Afar never talks to the model's provider, so it should work the same way. If it does not, please [open an issue](${ISSUES}).`,
        "**Chrome:** Afar's link to your Chrome has no account either. It needs Claude Code 2.1.328 or newer and the Afar Browser Link extension ([how it works](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "Run them in any shell where `claude` works, with the same environment variables you already use. You need Claude Code 2.1.287 or newer.",
    },
    {
      type: "feature",
      title: "Then use it from your phone",
      body: [
        "See every session live, approve or refuse a command with Claude Code's own choices, answer its questions, send the next prompt, and stop it.",
        "Everything the phone can do is in [Control Claude Code from your phone](page:phone).",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Does it need a particular Claude plan, or work with an API key?" },
        { docs: "Is there an alternative to Claude Code Remote Control?" },
        { q: "Does my gateway see anything from Afar?", a: "Only the requests Claude Code itself makes. What passes between your phone and your computer goes through the relay you choose, encrypted end to end, and never through the model's provider." },
        { docs: "Do I need a VPN, open ports or my own server?" },
        { docs: "Is there an alternative to Claude in Chrome that needs no extra login?" },
      ],
    },
    { type: "guides" },
  ],
};
