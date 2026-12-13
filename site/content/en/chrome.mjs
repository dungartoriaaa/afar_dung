// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs";

export default {
  path: "/claude-in-chrome-alternative/",
  updated: "2026-12-14",
  title: "Claude in Chrome alternative for Claude Code | Afar",
  description: "Let Claude Code use your own Chrome profile with no account in the extension. Afar next to Claude in Chrome: sign-in, setup, browsers and permissions.",
  sections: [
    {
      type: "hero",
      title: "An alternative to Claude in Chrome for Claude Code",
      lead: "Claude Code works in the Chrome profile you name, already signed in to your sites. The extension has no account.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "Side by side",
      body: "What this page says about Claude in Chrome comes from Claude Code's documentation, read on 14 December 2026, with a link to the source. Products change, so the linked page has the last word.",
      head: ["Question", "Afar", "Claude in Chrome"],
      rows: [
        ["What does it need?", "Claude Code 2.1.328 or newer, in a terminal or in Claude Desktop, with whatever sign-in it already uses.", `A direct Anthropic plan and a \`/login\`. With an API key, Claude Code [keeps it off](${DOCS}#prerequisites).`],
        ["Is there an account in the extension?", "No.", `Yes, the same claude.ai account and [organization](${DOCS}#extension-signed-in-to-a-different-organization) as Claude Code.`],
        ["How does Claude reach the browser?", "On the same computer only: the extension talks to Afar's helper there.", `Claude Code must be able to reach [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages).`],
        ["How do I get the extension?", "Load it by hand once per profile, with Chrome's Developer mode. Afar keeps it up to date after that.", `From the Chrome Web Store, with [a guided setup](${DOCS}#install-the-extension-when-claude-asks).`],
        ["Which browsers?", "Tested in Google Chrome. The helper also registers for Edge and Brave, not tested there yet.", `Chrome and Edge. It [also connects](${DOCS}#prerequisites) in Brave, Arc, Vivaldi and Opera.`],
        ["What about several profiles?", "Name one (\"use my Work profile\") and it becomes the default. One session can use tabs in every connected profile.", `With more than one browser connected, [you choose which one](${DOCS}#get-started-in-the-cli). \`/chrome\` switches.`],
        ["Does it use my signed-in sites?", "Yes, as they are in that profile.", `Yes, it [shares the browser's login state](${DOCS}).`],
        ["Where do its tabs go?", "In a tab group per session. You can also hand over a tab you already have open.", `In [a tab group](${DOCS}) tied to the session.`],
        ["Does it ask first?", "Claude decides by default. Careful mode, per profile, asks before a new site and before a click that sends, deletes or pays.", `You approve a site [when Claude Code asks](${DOCS}#manage-site-permissions), and can allow that site for the whole session.`],
        ["Who types passwords?", "You do. Claude is told to leave passwords, one-time codes and card numbers to you. In Careful mode Afar also refuses those fields itself.", `You do. Claude [pauses](${DOCS}) at a login page or CAPTCHA and asks you to handle it.`],
        ["What else is there?", "Every step and screenshot also shows on your paired phone.", `[GIF recordings](${DOCS}#record-a-demo-gif), and [shortcuts and scheduled tasks](${DOCS}#extension-signed-in-to-a-different-organization) saved in the extension.`],
      ],
    },
    {
      type: "verdict",
      title: "Which one fits you",
      sides: [
        {
          title: "Use Claude in Chrome when",
          items: [
            `you have a Claude plan and want to install from [the Chrome Web Store](${DOCS}#prerequisites)`,
            `you want [a question for each new site](${DOCS}#manage-site-permissions) without turning anything on`,
            `you use [Arc, Vivaldi or Opera](${DOCS}#prerequisites)`,
            `you need [GIF recordings](${DOCS}#record-a-demo-gif) or the extension's scheduled tasks`,
          ],
        },
        {
          title: "Use Afar when",
          items: [
            `Claude Code runs on an API key, which Claude in Chrome [does not support](${DOCS}#prerequisites)`,
            "you do not want another sign-in in the browser",
            "you keep work and personal Chrome profiles apart and want to say which one Claude uses",
            "you want to follow the browser steps from your phone",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Connect a Chrome profile",
      body: "Install Afar first ([two commands](#install)). Then, once per profile:",
      steps: [
        "Ask Claude to \"connect my Chrome\", or type `/afar chrome connect`. Afar downloads its helper, checks it against a pinned SHA-256 and names the folder that holds the extension.",
        "In the profile Claude should use, open `chrome://extensions` and turn on **Developer mode**.",
        "Click **Load unpacked** and pick that folder.",
        "Ask for something: \"open example.com and read the page title\", or \"why is my tab on localhost:3000 blank?\".",
      ],
      after: `Console, network and page scripts need Full DevTools access, a switch in the extension's popup that you can turn off. The rest is in [the Chrome guide](${GUIDE}/chrome.md).`,
    },
    {
      type: "feature",
      title: "You can see it and stop it",
      body: "The extension's popup lists Claude's tab group for each session and has one button that stops Claude in this browser. On a tab you opened yourself, pick a session and click once to hand it over.",
      list: [
        "Claude closes your own tabs only when you ask, and never moves them.",
        "Type in a tab it is using and it waits until you hand the tab back.",
        "Deny rules in Claude Code's settings also apply to Afar's browser tools.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "Is there an alternative to Claude in Chrome that needs no extra login?" },
        { docs: "How do I let Claude Code use my real, signed-in Chrome?" },
        { docs: "Can I choose which Chrome profile Claude uses?" },
        { docs: "Can several sessions use Chrome at the same time without mixing tabs?" },
        { docs: "Does it work in Microsoft Edge or Brave?" },
        { q: "Can I stop Claude from doing something risky in my browser?", a: "Claude is told to leave passwords, one-time codes and card numbers to you. Turn on Careful mode for a profile and Afar also refuses those fields itself, and asks before Claude opens a new site and before a click that pays, sends or deletes. The extension's popup has a button that stops Claude in that browser at once." },
      ],
    },
    { type: "guides" },
  ],
};
