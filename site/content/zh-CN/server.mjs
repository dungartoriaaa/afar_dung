const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/zh-CN";

export default {
  path: "/zh-cn/claude-code-on-a-server/",
  updated: "2026-12-14",
  title: "用手机操控服务器上的 Claude Code | Afar",
  description: "通过 SSH 在 Linux 服务器上运行 Claude Code，用手机或浏览器操控。关闭 SSH 后会话继续运行，不需要 VPN，也不用开放端口。",
  sections: [
    {
      type: "hero",
      title: "服务器上的 Claude Code，用手机操控",
      lead: "在服务器上运行 Claude Code，关掉 SSH，再用手机或任意浏览器继续操控会话。",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "这样做有什么用",
      body: [
        "耗时的任务适合放在一直开着的机器上。但如果 SSH 窗口里出现权限请求，工作就会停下来，直到有人回到那个窗口前。",
        "在服务器上装好 Afar，权限请求就会发到你的手机上。合上笔记本，会话照样运行，你在哪里都能查看、回答，再发下一条提示词。",
        "服务器只向外连接，所以在 NAT 后面也能连上，不用开放端口，也不用 VPN。",
      ],
    },
    {
      type: "install",
      title: "快速上手：SSH 和 tmux",
      lead: "登录服务器，在上面安装 Afar。服务器需要 Claude Code 2.1.287 或更高版本，还需要 `tmux`，这样关闭 SSH 窗口后会话仍会保留。",
      steps: [
        { title: "在 `tmux` 中启动 Claude Code", body: "先运行 `tmux new -s afar`，再运行 `claude`。以后用 `tmux attach -t afar` 回到会话。" },
        { title: "输入 `/afar`", body: "扫描终端里显示的二维码，然后输入 6 位数字。如果用浏览器，可以运行 `/afar pair link` 获取一次性链接。" },
        { title: "关闭 SSH 窗口", body: "会话继续在服务器上运行，你仍然可以用手机操控。" },
      ],
      note: "每个人都用自己的 Claude 账号在服务器上登录。Afar 不会查看、保存或转发这些登录信息。",
    },
    {
      type: "prose",
      title: "让服务器随时可用",
      body: "如果只通过浏览器或手机使用服务器，并且需要 Claude Code 在注销和重启后继续运行，可以使用设置脚本，支持 Ubuntu 22.04、Ubuntu 24.04 和 Debian 12。请以实际使用者的身份运行，不要用 root：",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "脚本会安装缺少的 `curl`、`tmux`、Claude Code 和 Afar 插件。",
        "它以 systemd 用户服务的形式在后台运行 Claude Code，开机自动启动。",
        "它会显示一个配对链接，10 分钟内有效，只能用一次。",
      ],
      after: `脚本可以放心重复运行，再次运行时只补齐缺少的部分。多台服务器、团队中继和从源码安装的方法见[服务器指南](${GUIDE}/server.md)。`,
    },
    {
      type: "facts",
      title: "其他方式，以及各自适合的情况",
      body: "Claude Code 本身也有使用远程机器的办法，而且不需要插件。",
      items: [
        { title: "通过 SSH 使用 Claude Desktop", body: `Claude Desktop 可以[在远程机器上运行会话](${DOCS}/desktop#ssh-sessions)，操作都在应用界面里完成。适合在装有 Claude Desktop 的电脑上工作的情况。` },
        { title: "在服务器上使用 Remote Control", body: `[在 tmux 或 screen 中](${DOCS}/remote-control#limitations)启动 \`claude\`，然后在 Claude 应用里打开会话。适合有 Claude 套餐的情况。详情见[对比页面](page:remote-control)。` },
        { title: "云端会话", body: `Claude Code 也可以[在云端运行](${DOCS}/claude-code-on-the-web)。适合仓库在 GitHub 上、工作用不到自己服务器的情况。` },
        { title: "Afar", body: "适合想用手机或任意浏览器当屏幕、不想安装应用，并且希望能用自己的中继的情况。" },
      ],
    },
    {
      type: "prose",
      title: "团队使用",
      body: "团队可以让所有服务器连接到自己的同一个中继，中继可以放在域名下，也可以放在内网里。每个人仍然使用自己的服务器账号和自己的 Claude 登录。",
      list: [
        "访问密钥决定哪些电脑可以使用中继。手机不需要密钥。",
        "中继只传输加密消息，读不到任何人的会话。",
        "在内网里可以用普通 http，但通知、添加到主屏幕以及用面容 ID 或指纹解锁需要 https。",
      ],
      after: `可以先看[在服务器上运行自己的中继](${GUIDE}/self-hosted-relay.md)。`,
    },
    {
      type: "faq",
      items: [
        { docs: "怎么用手机操作 SSH 服务器上运行的 Claude Code？" },
        { docs: "使用 Afar 需要 VPN、开放端口或自建服务器吗？" },
        { q: "没有 systemd 的服务器能用吗？", a: "能。这时设置脚本会自行启动后台的 Claude Code，并在使用者的 crontab 中添加一行 `@reboot`。脚本只通过 apt 安装软件包，所以在其他 Linux 发行版上，请先装好 `curl` 和 `tmux`。" },
        { q: "配对链接被别人打开了怎么办？", a: "第一个打开链接的人可以配对一个浏览器，从而使用这台服务器上的 Claude Code，所以请只通过私信发送链接。链接在 10 分钟内有效，只能用一次。每次通过链接配对都会写入服务器上的日志，并显示在已配对的设备上。你可以随时移除设备。" },
        { docs: "手机断网后，Claude Code 会话会怎样？" },
      ],
    },
    { type: "guides" },
  ],
};
