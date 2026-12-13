// Words every Simplified Chinese page shares.
export default {
  language: "简体中文",
  ogLocale: "zh_CN",
  about: "Afar 是免费开源的 Claude Code 插件。你可以用手机或其他浏览器查看和控制自己的 Claude Code 会话，也可以让 Claude 在你已登录的 Chrome 里工作。",
  socialAlt: "用手机操控 Claude Code。终端里的一个 Claude Code 会话，以及手机上的同一个会话。",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome"],
  skip: "跳到正文",
  actions: { install: "安装", github: "在 GitHub 上查看" },
  code: { copy: "复制", copied: "已复制" },
  viewer: { label: "图片", enlarge: "放大", close: "关闭" },
  nav: {
    label: "页面",
    language: "语言",
    phone: "用手机操控",
    server: "在服务器上使用",
    accounts: "账号",
    "api-key": "API 密钥",
    "remote-control": "对比 Remote Control",
    chrome: "对比 Claude in Chrome",
  },
  install: {
    title: "用两条命令安装",
    lead: "在任何能运行 `claude` 的 shell 里执行，Windows、macOS 和 Linux 都可以。需要 Claude Code 2.1.287 或更高版本（`claude --version`）。Claude Desktop 自带的版本比这更新。",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "输入 `/afar`", body: "在新的 Claude Code 会话里输入。如果会话之前就已打开，先输入 `/reload-plugins`。Afar 会问手机该怎么连接这台电脑，按 Enter 就采用推荐的方式。" },
      { title: "扫描二维码", body: "用手机相机扫一下，Afar 就会在手机浏览器里打开。不用去应用商店，也不用登录。" },
      { title: "输入 6 位数字", body: "手机上会显示一个配对码，在电脑上输入即可。只需配对一次，重启或更新后仍然有效。" },
    ],
    note: "在 iPhone 上，请先把 Afar 添加到主屏幕，再从主屏幕打开并配对，因为 iPhone 上只有主屏幕应用能收到通知。完整步骤见[入门指南](https://github.com/nk-batman21/afar/blob/main/docs/zh-CN/getting-started.md)。",
  },
  guides: {
    title: "进一步了解 Afar",
    items: {
      phone: "用手机操控 Claude Code",
      server: "用手机操控服务器上的 Claude Code",
      accounts: "在一台电脑上使用多个 Claude Code 账号",
      "api-key": "使用 API 密钥时，用手机操控 Claude Code",
      "remote-control": "Afar 与 Claude Code Remote Control 对比",
      chrome: "Afar 与 Claude in Chrome 对比",
    },
  },
  faq: {
    title: "常见问题",
    more: "更多解答见[文档](https://github.com/nk-batman21/afar/blob/main/docs/zh-CN/faq.md)。遇到问题时，输入 `/afar doctor`，它会检查安装情况，并告诉你怎么修复。",
  },
  footer: {
    license: "Afar 免费开源，采用 MIT 许可证。",
    independent: "Afar 是独立项目，Anthropic 未参与制作，也未予以背书。",
    label: "更多",
    links: [
      { label: "文档", href: "https://github.com/nk-batman21/afar/blob/main/docs/zh-CN/README.md" },
      { label: "隐私与安全", href: "https://github.com/nk-batman21/afar/blob/main/docs/zh-CN/privacy-security.md" },
      { label: "报告问题", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
