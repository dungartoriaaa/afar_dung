const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/zh-cn/multiple-claude-code-accounts/",
  updated: "2026-12-14",
  title: "在一台电脑上切换多个账号 | Afar for Claude Code",
  description: "工作和个人的 Claude Code 账号放在同一台电脑上，各有自己的文件夹和登录状态。每个会话用哪个账号，在电脑或手机上都能选。",
  sections: [
    {
      type: "hero",
      title: "一台电脑，多个 Claude Code 账号",
      lead: "把工作和个人分开。每个账号有自己的文件夹和登录状态，每个会话用哪个账号由你选。",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "能做什么",
      items: [
        { title: "添加账号", body: "输入 `/afar account add Personal`。Afar 会新建一个配置文件夹，并用它打开终端，你在里面用 `/login` 登录。" },
        { title: "用这个账号打开项目", body: "使用 `/afar account Personal` 可在所选账号的新终端中继续符合条件的对话。新终端恢复对话后，原会话才会结束。需要登录时，请在新终端使用 `/login`。" },
        { title: "直接说就行", body: "对 Claude 说“用我的个人账号打开这个项目”，不用记命令。" },
        { title: "在一处查看所有账号", body: "`/afar dashboard` 会在这台电脑上打开一个页面，列出所有账号和各自正在运行的会话，并标出从手机新建会话时使用的账号。" },
      ],
    },
    {
      type: "feature",
      title: "在手机上选择账号",
      body: [
        "从手机新建会话时，可以选择 Claude Desktop，也可以选择某个账号的终端。会话列表会显示每个会话使用的账号。",
        "添加账号和登录仍要在电脑上完成。",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "账号之间怎么分开",
      list: [
        "每个账号有自己的配置文件夹，例如 `~/.claude-profiles/personal`，登录状态、设置和对话各自保存。",
        "登录用的是 Claude Code 自己的 `/login`。Afar 从不读取、复制或发送这些登录信息。",
        "为了方便区分，Afar 会显示 Claude Code 为每个账号记录的邮箱和组织。",
        "从 Afar 中移除账号后，它的文件夹和登录状态都会保留。",
      ],
      after: "这项功能只用于你自己的账号，例如公司给你的账号和你自己付费的账号。每个账号仍适用各自的套餐、限额和条款。",
    },
    {
      type: "feature",
      title: "在另一个账号上继续对话",
      body: [
        "新建会话时选错了账号？输入 `/afar sessions` 列出其他账号的对话，选一条带到当前账号。在手机上，打开会话选项，选择**在其他账号上继续**。",
      ],
      list: [
        "**复制**：原对话保留在原处。",
        "**移动**：核对副本无误后移除原对话，并保留一份备份。仍在运行的会话只能复制。",
        "把对话带出组织账号前，Afar 会先请你确认。",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "Claude Code 本身能做到的",
      body: [
        `Claude Code 本来就能把账号分开：启动时把 \`CLAUDE_CONFIG_DIR\` 设为另一个文件夹，这个文件夹就有自己的登录状态（[Claude Code 文档](${DOCS}/authentication#log-in-with-multiple-accounts)）。如果在 shell 里设一个别名就够用，那就不需要为此安装 Afar。`,
        "Afar 沿用同样的文件夹，另外增加了账号列表、在项目内切换账号、在手机上选择账号，以及把对话从一个账号带到另一个账号。",
      ],
    },
    {
      type: "install",
      lead: "在任何能运行 `claude` 的 shell 里执行。需要 Claude Code 2.1.287 或更高版本。装好 Afar 后，输入 `/afar account` 就能查看你的账号。",
    },
    {
      type: "faq",
      items: [
        { docs: "怎么在同一台电脑上使用和切换多个 Claude Code 账号？" },
        { docs: "怎么把对话转到另一个 Claude Code 账号？" },
        { q: "每个账号都要和手机配对一次吗？", a: "不用。从 Afar 打开的账号都属于同一台电脑，配对一次就都能用，会话也显示在同一个列表里。如果你自己用 `CLAUDE_CONFIG_DIR` 启动一个配置，并在其中安装了 Afar，它会被当作另一台电脑，需要单独配对。" },
        { q: "能在手机上添加账号吗？", a: "不能。登录要在电脑上用 Claude Code 自己的 `/login` 完成。之后从手机新建会话时，就可以选择这个账号。" },
        { docs: "用 Afar 需要哪种 Claude 套餐？API 密钥也能用吗？" },
      ],
    },
    { type: "guides" },
  ],
};
