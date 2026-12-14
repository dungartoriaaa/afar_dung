const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs";

export default {
  path: "/claude-code-on-a-server/",
  updated: "2026-12-15",
  title: "Run server sessions after SSH logout | Afar for Claude Code",
  description: "Run Claude Code in tmux on a Linux server over SSH. Disconnect SSH and keep controlling the session from your phone or browser without a VPN.",
  sections: [
    {
      type: "hero",
      title: "Claude Code on a server, from your phone",
      lead: "Start Claude Code in tmux on the server. After you disconnect SSH, keep working from your phone or browser.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "Why this helps",
      body: [
        "A long run belongs on a machine that stays on. But a permission prompt in an SSH window stops the work until someone is back at that window.",
        "With Afar on the server, the prompt reaches your phone. The session keeps running with the laptop closed, and you read, answer and send the next prompt from wherever you are.",
        "The server only connects out, so it stays reachable behind NAT, with no open port and no VPN.",
      ],
    },
    {
      type: "install",
      title: "The quick way: SSH and tmux",
      lead: "Log in to the server and install Afar there. You need Claude Code 2.1.287 or newer on the server, and `tmux` so the session outlives the SSH window.",
      steps: [
        { title: "Start Claude Code in `tmux`", body: "`tmux new -s afar`, then `claude`. Come back later with `tmux attach -t afar`." },
        { title: "Type `/afar`", body: "Scan the QR code shown in the terminal and type the six digits. For a browser, `/afar pair link` prints a one-time link instead." },
        { title: "Close the SSH window", body: "The session keeps running on the server and your phone keeps control." },
      ],
      note: "Each person signs in on the server with their own Claude account. Afar never sees, stores or passes on that sign-in.",
    },
    {
      type: "prose",
      title: "A server that stays ready",
      body: "For a server used only from a browser or phone, there is a setup script for Ubuntu 22.04, Ubuntu 24.04 and Debian 12. Run it as the person who will use the server, not as root:",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "It installs `curl`, `tmux`, Claude Code and the Afar plugin where they are missing.",
        "It keeps a background Claude Code running as a systemd user service that starts at boot.",
        "It prints a single-use pairing link valid for up to 10 minutes.",
      ],
      after: `It is safe to run again: a second run repairs only what is missing. Many servers, a team relay and installs from source are in [the server guide](${GUIDE}/server.md).`,
    },
    {
      type: "facts",
      title: "Other ways, and when they are better",
      body: "Claude Code has its own answers for remote machines, and they need no plugin.",
      items: [
        { title: "Claude Desktop over SSH", body: `Claude Desktop can [run sessions on a remote machine](${DOCS}/desktop#ssh-sessions) with the app as the interface. Good when you work from a computer with Claude Desktop installed.` },
        { title: "Remote Control on the server", body: `Start \`claude\` [inside tmux or screen](${DOCS}/remote-control#limitations) and open the session in the Claude app. Good when you have a Claude plan. [The comparison](page:remote-control) has the details.` },
        { title: "Cloud sessions", body: `Claude Code can also [run in the cloud](${DOCS}/claude-code-on-the-web). Good when the repository is on GitHub and the work needs nothing from your own server.` },
        { title: "Afar", body: "Good when you want a phone or any browser as the screen, no app to install, and a relay that can be your own." },
      ],
    },
    {
      type: "prose",
      title: "For a team",
      body: "A team can point its servers at one relay of its own, on a domain or on a private network. Each person still has their own server account and their own Claude sign-in.",
      list: [
        "A relay access key controls who can create new rooms. Phones do not need it.",
        "Session messages are encrypted end to end. On a private network, plain HTTP sends the relay access key in clear text.",
        "Use HTTPS to protect the key and enable notifications, Home Screen installation and Face ID or fingerprint lock.",
      ],
      after: `Start with [run your own relay on a server](${GUIDE}/self-hosted-relay.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Can I use Claude Code on a headless server over SSH from my phone?" },
        { docs: "Do I need a VPN, open ports or my own server?" },
        { q: "Does it work on a server without systemd?", a: "Yes. The setup script then starts the background Claude Code itself and adds an `@reboot` line to the person's crontab. The script installs packages with apt only, so on other Linux distributions install `curl` and `tmux` first." },
        { q: "What if someone else opens the pairing link?", a: "Opening the link only shows a confirmation screen. The first person to press **Pair this browser** before it expires can use Claude Code on that server. Share the link privately. Remove any device you don’t recognize." },
        { docs: "What happens when my phone loses the connection?" },
      ],
    },
    { type: "guides" },
  ],
};
