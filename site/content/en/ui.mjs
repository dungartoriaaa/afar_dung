// Words every English page shares.
export default {
  language: "English",
  ogLocale: "en_US",
  about: "Afar is a free, open-source plugin for Claude Code. It lets you watch and control your Claude Code sessions from a phone or another browser, and lets Claude work in your own signed-in Chrome.",
  socialAlt: "Control Claude Code from your phone. A Claude Code session in a terminal and the same session on a phone.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome"],
  skip: "Skip to content",
  actions: { install: "Install", github: "View on GitHub" },
  code: { copy: "Copy", copied: "Copied" },
  nav: {
    label: "Pages",
    language: "Language",
    phone: "From your phone",
    server: "On a server",
    accounts: "Accounts",
    "api-key": "API key",
    "remote-control": "vs Remote Control",
    chrome: "vs Claude in Chrome",
  },
  install: {
    title: "Install it with two commands",
    lead: "Run them in any shell where `claude` works, on Windows, macOS or Linux. You need Claude Code 2.1.287 or newer (`claude --version`); Claude Desktop already ships a newer one.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "Type `/afar`", body: "Do it in a new Claude Code session, or type `/reload-plugins` first in one that is already open. Afar asks how your phone should reach this computer: press Enter for the recommended choice." },
      { title: "Scan the QR code", body: "Use your phone's camera. Afar opens in the phone's browser: no app store, no login." },
      { title: "Type the six digits", body: "The phone shows a code and you type it on the computer. You pair once: both remember each other across restarts and updates." },
    ],
    note: "On iPhone, add Afar to the Home Screen and pair from there: notifications on iPhone work only in the Home Screen app. The full walk-through is in [Getting started](https://github.com/nk-batman21/afar/blob/main/docs/getting-started.md).",
  },
  guides: {
    title: "More about Afar",
    items: {
      phone: "Control Claude Code from your phone",
      server: "Claude Code on a server, from your phone",
      accounts: "Use several Claude Code accounts on one computer",
      "api-key": "Control Claude Code from your phone with an API key",
      "remote-control": "Compare Afar with Claude Code Remote Control",
      chrome: "Compare Afar with Claude in Chrome",
    },
  },
  faq: {
    title: "Questions",
    more: "More answers are in the [docs](https://github.com/nk-batman21/afar/blob/main/docs/faq.md). If something does not work, type `/afar doctor`: it checks the setup and names the fix.",
  },
  footer: {
    license: "Afar is free and open source under the MIT license.",
    independent: "An independent project, not made or endorsed by Anthropic.",
    label: "More",
    links: [
      { label: "Docs", href: "https://github.com/nk-batman21/afar/blob/main/docs/README.md" },
      { label: "Privacy and security", href: "https://github.com/nk-batman21/afar/blob/main/docs/privacy-security.md" },
      { label: "Report a problem", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
  notFound: { title: "Page not found", body: "This address has no page. It may have moved.", home: "Go to the home page" },
};
