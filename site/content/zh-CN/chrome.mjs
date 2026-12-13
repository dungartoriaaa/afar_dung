// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/zh-CN";

export default {
  path: "/zh-cn/claude-in-chrome-alternative/",
  updated: "2026-12-14",
  title: "Claude Code 的 Claude in Chrome 替代方案 | Afar",
  description: "让 Claude Code 使用你自己的 Chrome 个人资料，扩展不用登录账号。Afar 与 Claude in Chrome 对比：登录、设置、浏览器和权限。",
  sections: [
    {
      type: "hero",
      title: "适用于 Claude Code 的 Claude in Chrome 替代方案",
      lead: "Claude Code 在你指定的 Chrome 个人资料里工作，你的网站都已登录。扩展没有账号。",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "逐项对比",
      body: "本页关于 Claude in Chrome 的内容来自 Claude Code 文档，查阅日期为 2026 年 12 月 14 日，并附上来源链接。产品会变化，请以链接页面的内容为准。",
      head: ["对比项", "Afar", "Claude in Chrome"],
      rows: [
        ["需要什么？", "Claude Code 2.1.328 或更高版本，在终端或 Claude Desktop 里都可以，沿用现有的登录方式。", `直接从 Anthropic 订阅的套餐，并用 \`/login\` 登录。使用 API 密钥时，Claude Code [不会启用它](${DOCS}#prerequisites)。`],
        ["扩展里要登录账号吗？", "不用。", `要，而且必须与 Claude Code 使用同一个 claude.ai 账号和[组织](${DOCS}#extension-signed-in-to-a-different-organization)。`],
        ["Claude 怎么连接浏览器？", "只在同一台电脑上：扩展与本机的 Afar 辅助程序通信。", `Claude Code 必须能访问 [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages)。`],
        ["怎么安装扩展？", "用 Chrome 的开发者模式手动加载，每个个人资料一次。之后由 Afar 保持更新。", `从 Chrome 应用商店安装，有[引导步骤](${DOCS}#install-the-extension-when-claude-asks)。`],
        ["支持哪些浏览器？", "已在 Google Chrome 中测试。辅助程序也会向 Edge 和 Brave 注册，但还没有在这两个浏览器中测试过。", `Chrome 和 Edge。在 Brave、Arc、Vivaldi 和 Opera 中[也能连接](${DOCS}#prerequisites)。`],
        ["有多个个人资料怎么办？", "说出名称（“用我的 Work 个人资料”），它就会成为默认选择。一个会话可以使用所有已连接个人资料中的标签页。", `连接了多个浏览器时，[由你选择用哪一个](${DOCS}#get-started-in-the-cli)。用 \`/chrome\` 切换。`],
        ["能用我已登录的网站吗？", "能，沿用该个人资料中的登录状态。", `能，它[共用浏览器的登录状态](${DOCS})。`],
        ["它的标签页放在哪里？", "每个会话有自己的标签页组。你也可以把已经打开的标签页交给它。", `放在与会话绑定的[标签页组](${DOCS})里。`],
        ["操作前会先问吗？", "默认由 Claude 判断。谨慎模式按个人资料开启，打开新网站前，以及点击发送、删除或付款之类的按钮前，都会先询问。", `[Claude Code 询问时](${DOCS}#manage-site-permissions)，由你批准网站，也可以在整个会话中允许该网站。`],
        ["谁来输入密码？", "你自己。Afar 要求 Claude 把密码、一次性验证码和卡号留给你填写。在谨慎模式下，Afar 自身也会拒绝填写这些栏位。", `你自己。遇到登录页或 CAPTCHA 时，Claude 会[暂停](${DOCS})并请你处理。`],
        ["还有什么？", "每一步操作和截图也会显示在已配对的手机上。", `[录制 GIF](${DOCS}#record-a-demo-gif)，以及保存在扩展里的[快捷方式和定时任务](${DOCS}#extension-signed-in-to-a-different-organization)。`],
      ],
    },
    {
      type: "verdict",
      title: "哪个更适合你",
      sides: [
        {
          title: "这些情况适合用 Claude in Chrome",
          items: [
            `你有 Claude 套餐，想从 [Chrome 应用商店](${DOCS}#prerequisites)安装`,
            `你希望[每个新网站都先问你](${DOCS}#manage-site-permissions)，而且不用另外开启`,
            `你使用 [Arc、Vivaldi 或 Opera](${DOCS}#prerequisites)`,
            `你需要[录制 GIF](${DOCS}#record-a-demo-gif)，或使用扩展的定时任务`,
          ],
        },
        {
          title: "这些情况适合用 Afar",
          items: [
            `Claude Code 使用 API 密钥，而 Claude in Chrome [不支持](${DOCS}#prerequisites)这种方式`,
            "你不想在浏览器里再登录一个账号",
            "你把工作用和私人用的 Chrome 个人资料分开，想指定 Claude 用哪一个",
            "你想在手机上跟进浏览器里的每一步",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "连接一个 Chrome 个人资料",
      body: "先安装 Afar（[两条命令](#install)）。然后为每个个人资料设置一次：",
      steps: [
        "对 Claude 说“连接我的 Chrome”，或输入 `/afar chrome connect`。Afar 会下载辅助程序，对照预设的 SHA-256 校验，并告诉你扩展在哪个文件夹。",
        "在要交给 Claude 的个人资料中打开 `chrome://extensions`，开启**开发者模式**。",
        "点击**加载已解压的扩展程序**，选择这个文件夹。",
        "提个要求试试：“打开 example.com，读一下网页标题”，或“为什么我在 localhost:3000 的标签页是空白的？”",
      ],
      after: `控制台、网络和页面脚本需要完整的 DevTools 权限。这是扩展弹窗里的一个开关，可以关闭。其他内容见 [Chrome 指南](${GUIDE}/chrome.md)。`,
    },
    {
      type: "feature",
      title: "看得到它做什么，也能让它停下",
      body: "扩展弹窗按会话列出 Claude 的标签页组，还有一个按钮可以停止 Claude 在这个浏览器中的操作。对于你自己打开的标签页，选好会话，点一下就能交给它。",
      list: [
        "只有你要求时，Claude 才会关闭你自己的标签页，而且从不移动它们。",
        "如果你在它正在用的标签页里输入内容，它会暂停，等你把标签页交还后再继续。",
        "Claude Code 设置中的拒绝规则同样适用于 Afar 的浏览器工具。",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "有没有不用额外登录的 Claude in Chrome 替代方案？" },
        { docs: "怎么让 Claude Code 用我已经登录的 Chrome？" },
        { docs: "怎么指定 Claude 使用哪个 Chrome 个人资料？" },
        { docs: "多个 Claude 会话同时用 Chrome，标签页会混在一起吗？" },
        { docs: "Afar 支持 Microsoft Edge 或 Brave 吗？" },
        { q: "怎么阻止 Claude 在浏览器里执行有风险的操作？", a: "Afar 要求 Claude 把密码、一次性验证码和卡号留给你自己填写。为个人资料开启**谨慎模式**后，Afar 自身也会拒绝填写这些栏位，并在 Claude 打开新网站或点击付款、发送、删除按钮前先询问你。扩展弹窗里还有一个按钮，可以立即停止 Claude 在这个浏览器中的操作。" },
      ],
    },
    { type: "guides" },
  ],
};
