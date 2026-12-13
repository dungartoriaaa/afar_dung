// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/zh-cn/claude-code-remote-with-api-key/",
  updated: "2026-12-14",
  title: "Claude Code 用 API 密钥，也能远程操控 | Afar",
  description: "Claude Code 使用 API 密钥或自己的 ANTHROPIC_BASE_URL 时，也能用手机跟进。哪些功能要登录 claude.ai，哪些不用，哪些已经测试过。",
  sections: [
    {
      type: "hero",
      title: "使用 API 密钥，也能用手机操控 Claude Code",
      lead: "Afar 在 Claude Code 里运行，不改动它的登录方式，所以使用 API 密钥或自己的 base URL 也可以。",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "哪些功能需要登录 claude.ai",
      body: "Claude Code 自带远程控制功能，也有自己的 Chrome 连接功能。两者都要通过 claude.ai 账号，所以有些配置用不了。",
      list: [
        `**Remote Control** 需要 Pro、Max、Ultra、Team 或 Enterprise 套餐，不支持 API 密钥。在 Amazon Bedrock、Google Cloud 的 Agent Platform 或 Microsoft Foundry 上也无法使用，\`ANTHROPIC_BASE_URL\` 指向其他主机（例如 LLM 网关）时同样如此（[使用要求](${DOCS}/remote-control#requirements)）。`,
        `**Claude in Chrome** 需要 Claude 付费套餐，并用 \`/login\` 登录。使用 API 密钥时它不会启用，通过上述云服务商也无法使用（[前提条件](${DOCS}/chrome#prerequisites)）。`,
      ],
      after: "如果你有 Claude 套餐，这两项功能可能就够用了。什么情况适合用哪个，见与 [Remote Control](page:remote-control) 和 [Claude in Chrome](page:chrome) 的对比。",
    },
    {
      type: "facts",
      title: "Afar 需要什么",
      items: [
        { title: "Claude Code，登录方式不限", body: `Afar 是在 Claude Code 里运行的插件，这类插件[无论模型来自哪家提供商都能运行](${DOCS}/plugins/mods/overview#where-mods-run)。从手机发出的提示词，执行起来和你在电脑上输入的一样。` },
        { title: "手机能连上的中继", body: "可以在自己的电脑上通过 Tailscale Funnel 运行，也可以用自己的 Cloudflare 账号或自己的服务器。中继只传输加密消息，读不到内容。" },
        { title: "不碰你的密钥", body: "Afar 从不读取、发送或代理 API 密钥，也不会自行调用模型。" },
      ],
    },
    {
      type: "prose",
      title: "哪些情况已经测试过",
      list: [
        "**API 密钥或自己的 base URL：** 2026 年 12 月 14 日在 Linux 上用 Claude Code 2.1.346 试过，分别使用了 `ANTHROPIC_API_KEY` 和 `ANTHROPIC_AUTH_TOKEN`。`ANTHROPIC_BASE_URL` 指向一台测试服务器，不是真实的提供商。在手机尺寸的浏览器里，配对、查看会话、发送提示词、批准和拒绝命令都能正常使用。",
        `**Amazon Bedrock、Google Cloud 的 Agent Platform 和 Microsoft Foundry：** 还没有测试过。Afar 从不与模型提供商通信，所以应该同样能用。如果不行，请[报告问题](${ISSUES})。`,
        "**Chrome：** Afar 连接 Chrome 也不需要账号，但需要 Claude Code 2.1.328 或更高版本，以及 Afar Browser Link 扩展（[工作方式](page:chrome)）。",
      ],
    },
    {
      type: "install",
      lead: "在任何能运行 `claude` 的 shell 里执行，环境变量沿用你现有的设置。需要 Claude Code 2.1.287 或更高版本。",
    },
    {
      type: "feature",
      title: "然后就能用手机操控",
      body: [
        "实时查看每个会话，用 Claude Code 自己的选项批准或拒绝命令，回答它的问题，发送下一条提示词，也可以让它停下来。",
        "手机上能做的全部操作，见[用手机操控 Claude Code](page:phone)。",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "用 Afar 需要哪种 Claude 套餐？API 密钥也能用吗？" },
        { docs: "有没有 Claude Code Remote Control 的替代方案？" },
        { q: "我的网关能看到 Afar 的内容吗？", a: "网关只能看到 Claude Code 自己发出的请求。手机与电脑之间的内容经由你选择的中继传输，全程端到端加密，从不经过模型提供商。" },
        { docs: "使用 Afar 需要 VPN、开放端口或自建服务器吗？" },
        { docs: "有没有不用额外登录的 Claude in Chrome 替代方案？" },
      ],
    },
    { type: "guides" },
  ],
};
