// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/zh-cn/claude-code-remote-control-alternative/",
  updated: "2026-12-14",
  title: "Claude Code Remote Control 替代方案 | Afar",
  description: "Afar 与 Claude Code Remote Control 对比：登录方式、谁能打开会话、中间的服务器能读到什么、权限模式和设置方法，均附来源。",
  sections: [
    {
      type: "hero",
      title: "Claude Code Remote Control 的替代方案",
      lead: "用 Afar 在手机上操控 Claude Code，手机不用登录 Claude，中间的中继也读不到你的消息。",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "哪个更适合你",
      sides: [
        {
          title: "这些情况适合用 Remote Control",
          items: [
            `你有 Claude 套餐，不想做任何设置：在 Claude Code 里只需[一条命令](${RC}#start-a-remote-control-session)`,
            `你想用 Anthropic 自己的应用，从 [App Store 或 Google Play](${DOCS}/mobile#get-the-app) 安装`,
            `你在 [VS Code 扩展](${RC}#start-a-remote-control-session)里工作`,
            `你想[用手机](${DOCS}/mobile#limitations)把终端会话切换到 Accept edits 或 Auto`,
          ],
        },
        {
          title: "这些情况适合用 Afar",
          items: [
            `Claude Code 使用 API 密钥，而 Remote Control [不支持](${RC}#requirements)这种方式`,
            "你不想在手机上登录 Claude",
            "你希望中间的服务器是自己的，而且读不到它传输的内容",
            "你还想让 Claude 使用你自己的 Chrome，扩展里不用登录账号",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "主要区别在中间的服务器",
      body: "两者都把 Claude Code 和你的文件留在电脑上，也都通过服务器传递消息。区别在于这台服务器保存什么。",
      phone: { title: "你的手机", body: "用二维码和 6 位数字与每台电脑配对。手机上没有登录 Claude。" },
      relay: { title: "Afar 的中继", body: "转发加密消息。手机离线时，消息会暂存在中继上，内容仍然是加密的：大多数最多保留一天，等你做决定的请求最多保留一周。" },
      computer: { title: "你的电脑", body: "对话保存在这里。向上滚动时，较早的消息从这里加载。" },
      after: `如果你是出于隐私考虑改用 Afar，请把 Remote Control 也关掉，因为它在连接期间会保存会话记录。对应的设置是 [\`disableRemoteControl\`](${RC}#connection-and-security)。`,
    },
    {
      type: "compare",
      title: "逐项对比",
      body: "本页关于 Remote Control 的内容来自 Claude Code 文档，查阅日期为 2026 年 12 月 14 日，并附上来源链接。产品会变化，请以链接页面的内容为准。",
      head: ["对比项", "Afar", "Remote Control"],
      rows: [
        ["需要什么？", "Claude Code 2.1.287 或更高版本，沿用现有的登录方式。Afar 不会接触登录信息。", `Pro、Max、Ultra、Team 或 Enterprise 套餐，并登录 claude.ai。使用 API 密钥、LLM 网关或 Amazon Bedrock 等提供商时无法使用。[使用要求](${RC}#requirements)`],
        ["手机上要做什么？", "不用登录。扫描二维码，然后在电脑上输入 6 位数字。Afar 在手机浏览器里运行。", `打开 Claude 应用或 claude.ai/code，用与 Claude Code 相同的账号和组织[登录](${DOCS}/mobile#get-the-app)。`],
        ["谁能打开会话？", "只有与这台电脑配对过的手机和浏览器。", `登录了你账号的设备。[Trusted Devices](${RC}#trusted-devices) 默认关闭，开启后只限你登记过的设备。`],
        ["服务器能读到什么？", "读不到你输入和看到的任何内容，因为消息是端到端加密的。中继能看到 IP 地址、通信时间、消息大小，以及哪部手机在和哪台电脑通信。", `数据通过 TLS 经 Anthropic API 传输。连接期间，会话记录会[保存在 Anthropic 的服务器上](${RC}#connection-and-security)。`],
        ["服务器是谁的？", "你自己的：在自己的电脑上通过 Tailscale Funnel 运行，或使用自己的 Cloudflare 账号、自己的服务器。另有共享中继，供快速试用。", `Anthropic 的，[你不用自己运行任何东西](${RC}#connection-and-security)。`],
        ["要开放端口吗？", "不用。电脑只向外连接。", `不用。电脑[只向外连接](${RC}#connection-and-security)。`],
        ["会话在哪里运行？", "在终端或 Claude Desktop 里，可以在你的电脑上，也可以通过 SSH 在服务器上。", `在终端、Claude Desktop 或 [VS Code](${RC}#start-a-remote-control-session) 里。`],
        ["手机上能切换到哪些模式？", "终端会话可以切换到计划模式。Claude Desktop 会话可以切换到 Desktop 提供的任一模式，切换到更少询问确认的模式时，要在电脑上确认。", `Manual、Accept edits、Plan 和 Auto，但[不包括 Bypass permissions](${DOCS}/mobile#limitations)。`],
        ["关掉所有窗口会怎样？", "输入 `/afar keep-on` 后，即使没有打开 Claude Code 窗口，电脑也仍然可以连接。", `\`claude\` 进程停止后，会话就会[离线](${RC}#limitations)，直到你重新启动它。`],
        ["怎么收到通知？", "Claude 需要你处理或完成任务时会通知你。iPhone 需要使用主屏幕应用，系统为 iOS 16.4 或更高版本。", `由 Claude 应用推送，\`/config\` 里有[两个开关](${RC}#mobile-push-notifications)。`],
        ["是谁做的？", "独立的开源项目，2026 年 12 月首次发布。", `Anthropic。它是 [Claude Code 的一项功能](${RC})。`],
      ],
    },
    {
      type: "install",
      title: "和 Remote Control 一起试用",
      lead: "Afar 不会替换 Claude Code 里的任何东西，两者可以同时使用。需要 Claude Code 2.1.287 或更高版本。",
    },
    {
      type: "faq",
      items: [
        { docs: "有没有 Claude Code Remote Control 的替代方案？" },
        { docs: "用 Afar 需要哪种 Claude 套餐？API 密钥也能用吗？" },
        { docs: "怎么在手机上批准 Claude Code 的权限请求？" },
        { docs: "手机断网后，Claude Code 会话会怎样？" },
        { docs: "手机会收到我的代码吗？" },
        { docs: "在哪些环境里测试了什么？" },
      ],
    },
    { type: "guides" },
  ],
};
