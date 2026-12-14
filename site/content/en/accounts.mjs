const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/multiple-claude-code-accounts/",
  updated: "2026-12-14",
  title: "Use multiple accounts on one computer | Afar for Claude Code",
  description: "Keep your work and personal Claude Code accounts on one computer. Each has its own folder and sign-in. Pick one per session, on the computer or your phone.",
  sections: [
    {
      type: "hero",
      title: "Multiple Claude Code accounts on one computer",
      lead: "Keep work and personal apart. Each account has its own folder and its own sign-in, and you pick one for each session.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "What you can do",
      items: [
        { title: "Add an account", body: "Type `/afar account add Personal`. Afar makes a profile folder and opens a terminal on it, where you sign in with `/login`." },
        { title: "Open a project under it", body: "`/afar account Personal` resumes an eligible conversation in a new terminal under that account. The original ends after it resumes. If the account needs a sign-in, use `/login` in the new terminal." },
        { title: "Ask in plain words", body: "Tell Claude \"open this project under my personal account\". There is no command to remember." },
        { title: "See them all in one place", body: "`/afar dashboard` opens a page on this computer with every account, its live sessions, and the one that new sessions from your phone use." },
      ],
    },
    {
      type: "feature",
      title: "Pick the account on your phone",
      body: [
        "When you start a session from the phone, choose Claude Desktop or a terminal under one of your accounts. The list of sessions shows which account each one runs on.",
        "Adding an account and signing in stay on the computer.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "How the accounts stay apart",
      list: [
        "Each account has its own profile folder, such as `~/.claude-profiles/personal`, with its own sign-in, settings and conversations.",
        "You sign in with Claude Code's own `/login`. Afar never reads, copies or sends that sign-in.",
        "To tell the accounts apart, Afar shows the email and organization Claude Code recorded for each.",
        "Removing an account from Afar leaves its folder and its sign-in in place.",
      ],
      after: "This is for accounts that are your own, such as one from your employer and one you pay for yourself. Each keeps its own plan, limits and terms.",
    },
    {
      type: "feature",
      title: "Continue a conversation on the other account",
      body: [
        "Started under the wrong account? `/afar sessions` lists the conversations of your other accounts, and you bring one here. On the phone, open the session's options and choose **Continue on another account**.",
      ],
      list: [
        "**Copy** keeps the original where it is.",
        "**Move** removes the original once the copy is checked, and keeps a backup. A session that is still running can only be copied.",
        "Taking a conversation out of an organization's account asks you first.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "What Claude Code does on its own",
      body: [
        `Claude Code can already keep accounts apart: start it with \`CLAUDE_CONFIG_DIR\` set to another folder, and that folder has its own sign-in ([Claude Code docs](${DOCS}/authentication#log-in-with-multiple-accounts)). If an alias in your shell is all you need, you do not need Afar for this.`,
        "Afar builds on the same folders. It adds the list of accounts, the switch inside a project, the choice on your phone, and carrying a conversation from one account to another.",
      ],
    },
    {
      type: "install",
      lead: "Run them in any shell where `claude` works. You need Claude Code 2.1.287 or newer. Once Afar is in, type `/afar account` to see your accounts.",
    },
    {
      type: "faq",
      items: [
        { docs: "How do I use several Claude Code accounts on one computer and switch between them?" },
        { docs: "Can I move a conversation to another Claude Code account?" },
        { q: "Do I pair my phone once for each account?", a: "No. Accounts you open from Afar belong to the same computer, so one pairing covers them and their sessions share one list. A profile you start by hand with `CLAUDE_CONFIG_DIR`, with Afar installed there, counts as a separate computer and is paired on its own." },
        { q: "Can I add an account from my phone?", a: "No. The sign-in happens in Claude Code's own `/login` on the computer. After that, you can pick the account for new sessions from the phone." },
        { docs: "Does it need a particular Claude plan, or work with an API key?" },
      ],
    },
    { type: "guides" },
  ],
};
