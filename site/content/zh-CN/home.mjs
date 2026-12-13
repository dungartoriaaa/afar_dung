export default {
  path: "/zh-cn/",
  updated: "2026-12-14",
  title: "Afar：用手机操控 Claude Code，让 Claude 用你自己的 Chrome",
  description: "免费开源的 Claude Code 插件。你可以用手机查看会话、批准命令、发送提示词，也可以让 Claude 在你已登录的 Chrome 里工作。",
  sections: [
    {
      type: "hero",
      title: "用手机操控 Claude Code。让 Claude 用你的 Chrome。",
      lead: "免费的 Claude Code 插件。随时随地批准命令、发送提示词，手机上不用登录。",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "手机上能看到什么",
      items: [
        { picture: "home", title: "所有会话", body: "待你处理的排在最前面，接着是最近的会话和项目。" },
        { picture: "approve", title: "等你批准的命令", body: "选项与电脑上的 Claude Code 相同。手机和电脑都能回答，以先回答的为准。" },
        { picture: "thread", title: "正在进行的工作", body: "Claude 边写边显示回复，编辑过的文件会显示差异。" },
        { picture: "chromeSteps", title: "浏览器里的每一步", body: "Claude 选了哪个个人资料，打开了哪些页面，点了哪里，还有截图。" },
      ],
      more: "手机上能做的全部操作，以及哪些要在电脑上完成：[用手机操控 Claude Code](page:phone)。",
    },
    {
      type: "showcase",
      title: "Claude 就在你平时用的 Chrome 里工作",
      body: "让 Claude 检查页面、走一遍操作流程或填写表单。它使用你选定的 Chrome 个人资料，里面已登录的网站可以直接用。",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "不用重新登录", body: "扩展没有自己的账号，网站的登录状态也保持不变。" },
        { icon: "laptop", title: "只在这台电脑上", body: "扩展只与同一台电脑上的 Afar 通信，不经过云端转接。" },
        { icon: "tabs", title: "独立的标签页组", body: "Claude 不会移动你的标签页。如果你在它正在用的标签页里输入内容，它会暂停，等你交还后再继续。" },
        { icon: "password", title: "密码由你输入", body: "Afar 要求 Claude 把密码、一次性验证码和卡号留给你自己填写。" },
      ],
      more: "设置方法、限制，以及与 Anthropic 的扩展有什么区别：[Afar 与 Claude in Chrome](page:chrome)。",
    },
    {
      type: "feature",
      title: "工作账号和个人账号，分开使用",
      body: [
        "在一台电脑上保留多个 Claude Code 账号，每个账号有自己的文件夹和登录状态。新建会话时选择账号，也可以在另一个账号上继续对话。",
        "使用方法：[多个 Claude Code 账号](page:accounts)。",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "中间的服务器读不到你的会话",
      body: "手机和电脑都主动向外连接到一个中继，所以不用开放端口，也不用 VPN。消息在一端加密，只在另一端解密。",
      phone: { title: "你的手机", body: "用二维码和 6 位数字配对一次。随时可以在电脑上移除。" },
      relay: { title: "中继", body: "能看到 IP 地址、通信时间、消息大小，以及哪部手机在和哪台电脑通信。看不到提示词、输出、文件名和会话标题。" },
      computer: { title: "你的电脑", body: "Claude Code 照常运行。Afar 不会读取、发送或代理你的 Claude 令牌或 API 密钥。" },
      after: "中继可以由你独享：在自己的电脑上通过 Tailscale Funnel 运行（推荐），部署到自己的免费 Cloudflare 账号，或放在自己的服务器上。Afar 的共享中继是实验性的，适合快速试用。[比较各种中继](https://github.com/nk-batman21/afar/blob/main/docs/zh-CN/relays.md)。",
    },
    { type: "guides", title: "找到适合你的用法" },
    {
      type: "faq",
      items: [
        { docs: "要花钱吗？" },
        { docs: "需要账号吗？" },
        { docs: "支持哪些 Claude Code 版本？" },
        { docs: "能让电脑连续运行好几天，只用手机操作吗？" },
        { docs: "需要学习 Afar 的命令吗？" },
        { docs: "在哪些环境里测试了什么？" },
      ],
    },
  ],
};
