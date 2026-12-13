const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs";

export default {
  path: "/control-claude-code-from-phone/",
  updated: "2026-12-14",
  title: "Control Claude Code from your phone | Afar",
  description: "Watch Claude Code sessions live, approve commands, answer questions and send prompts from your phone. No login on the phone, no VPN, end-to-end encrypted.",
  sections: [
    {
      type: "hero",
      title: "Control Claude Code from your phone",
      lead: "Start a task at your desk, leave, and answer Claude from your phone while the session keeps running on your computer.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "Set it up once",
      lead: "Afar is a Claude Code plugin. It runs inside the sessions you already start in a terminal, in Claude Desktop or on a server. You need Claude Code 2.1.287 or newer.",
    },
    {
      type: "facts",
      title: "What you can do from the phone",
      items: [
        { title: "Watch", body: "Live sessions on each paired computer, replies as Claude writes them, tool steps, diffs, checklists, background agents and changed files." },
        { title: "Decide", body: "Allow or deny a command, answer Claude's questions, approve a plan. Whoever answers first, phone or computer, decides." },
        { title: "Prompt", body: "Messages, photos, files up to 25 MB and slash commands. Stop ends the turn, as Esc does at the terminal. You can speak a message too: your own computer turns it into text, with no speech service." },
        { title: "Start", body: "New sessions in any project, in a terminal or in Claude Desktop. Sleeping Claude Desktop sessions wake when you write to them." },
        { title: "Tune", body: "Change model and effort, switch to Plan mode, see context use and each plan limit with its reset day." },
        { title: "Get told", body: "A notification when Claude needs you or finishes, and silence while you are at the computer." },
      ],
    },
    {
      type: "feature",
      title: "Approve prompts without walking back",
      body: [
        "When Claude Code asks for permission, the phone shows the same request with Claude Code's own choices, including \"don't ask again\" when Claude Code suggests a rule.",
        "A choice that writes a lasting rule needs a short hold, so a stray tap cannot make one. A failure, a timeout or a lost connection never approves anything: the prompt stays on the computer.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "When you leave the computer",
      list: [
        "**Every window closed.** Type `/afar keep-on` and the computer stays reachable with no Claude Code window open. `/afar keep-off` undoes it.",
        "**The computer sleeps.** Claude Code pauses with it. What you send meanwhile waits, encrypted, and arrives when it wakes. For long runs, keep the computer awake.",
        "**The phone loses its connection.** It reconnects by itself and catches up. Most messages wait for up to a day, a decision for up to a week.",
        "**The phone is lost.** Remove it in the `/afar` pane on the computer. With the app lock on, Afar asks for Face ID, fingerprint or passcode after 5 minutes away.",
      ],
    },
    {
      type: "prose",
      title: "What stays on the computer",
      body: "Afar uses only what Claude Code and Claude Desktop let a plugin do, so some things need the keyboard:",
      list: [
        "The phone can switch a running terminal session only to Plan mode. A Claude Desktop session takes any mode Desktop offers (Claude Code 2.1.335 or newer), and a mode that asks less also waits for approval on the computer.",
        "Settings, plugins, MCP servers and `/login` are changed only on the computer.",
        "Commands that open a terminal panel, such as `/usage` and `/stats`, are not offered. The phone has its own usage sheet.",
      ],
      after: `Every screen and every limit is in [the phone app guide](${GUIDE}/phone-app.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "How do I get a notification when Claude Code needs me or finishes?" },
        { docs: "Can I control Claude Code sessions in Claude Desktop from my phone?" },
        { docs: "Does it need a particular Claude plan, or work with an API key?" },
        { docs: "Can I start a new session, send photos or use slash commands from my phone?" },
        { docs: "Can I stop Claude from my phone when it is stuck?" },
        { docs: "Do I need a VPN, open ports or my own server?" },
      ],
    },
    { type: "guides" },
  ],
};
