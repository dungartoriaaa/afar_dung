const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/zh-CN";

export default {
  path: "/zh-cn/control-claude-code-from-phone/",
  updated: "2026-12-14",
  title: "用手机操控 Claude Code | Afar",
  description: "用手机实时查看 Claude Code 会话，也能批准命令、回答问题、发送提示词。手机上不用登录，不需要 VPN，全程端到端加密。",
  sections: [
    {
      type: "hero",
      title: "Claude Code，用手机操控",
      lead: "在电脑前启动任务，然后就可以离开。会话继续在电脑上运行，你用手机回答 Claude。",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "只需设置一次",
      lead: "Afar 是 Claude Code 插件，就在你平时启动的会话里运行，无论会话是在终端、Claude Desktop 还是服务器上。需要 Claude Code 2.1.287 或更高版本。",
    },
    {
      type: "facts",
      title: "手机上能做什么",
      items: [
        { title: "查看", body: "每台已配对电脑上的实时会话、Claude 正在写的回复、工具执行步骤、文件差异、任务清单、后台智能体，以及有改动的文件。" },
        { title: "审批", body: "允许或拒绝命令，回答 Claude 的问题，批准计划。手机和电脑上都能回答，以先回答的为准。" },
        { title: "发送", body: "消息、照片、不超过 25 MB 的文件和斜杠命令。停止按钮会结束当前回合，和在终端按 Esc 一样。也可以说话输入，由你自己的电脑转成文字，不经过任何语音服务。" },
        { title: "新建", body: "在任意项目中新建会话，可以开在终端或 Claude Desktop 里。给休眠的 Claude Desktop 会话发消息就能唤醒它。" },
        { title: "调整", body: "更换模型和思考强度，切换到计划模式，查看上下文用量，以及套餐各项限额和重置日期。" },
        { title: "接收通知", body: "Claude 需要你处理或完成任务时会通知你。你正在用电脑时，它会保持安静。" },
      ],
    },
    {
      type: "feature",
      title: "不用走回电脑前也能审批",
      body: [
        "Claude Code 请求权限时，手机会显示同一个请求，以及 Claude Code 自己的选项。如果 Claude Code 建议了规则，也会出现“don't ask again”选项。",
        "会写入长期规则的选项需要短暂长按，误触不会生效。出错、超时或断线都不会批准任何请求，确认提示仍留在电脑上。",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "离开电脑以后",
      list: [
        "**关掉了所有窗口。** 输入 `/afar keep-on`，即使没有打开任何 Claude Code 窗口，手机仍能连上电脑。输入 `/afar keep-off` 即可取消。",
        "**电脑进入睡眠。** Claude Code 会随之暂停。这期间你发送的内容会以加密形式等待，电脑唤醒后再送达。需要长时间运行时，请让电脑保持唤醒。",
        "**手机断网。** 手机会自动重连并同步消息。大多数消息最多保留一天，等你做决定的请求最多保留一周。",
        "**手机丢失。** 在电脑的 `/afar` 面板中移除它。如果开启了应用锁，离开 5 分钟后再打开 Afar，就需要面容 ID、指纹或密码。",
      ],
    },
    {
      type: "prose",
      title: "哪些要在电脑上操作",
      body: "Afar 只能做 Claude Code 和 Claude Desktop 允许插件做的事，所以有些操作仍要回到电脑上：",
      list: [
        "对于正在运行的终端会话，手机只能切换到计划模式。Claude Desktop 会话可以切换到 Desktop 提供的任一模式（Claude Code 2.1.335 或更高版本）。切换到更少询问确认的模式时，还需要在电脑上批准。",
        "设置、插件、MCP 服务器和 `/login` 只能在电脑上更改。",
        "手机不提供 `/usage`、`/stats` 等会在终端打开面板的命令，它有自己的用量面板。",
      ],
      after: `每个界面和每项限制都写在[手机应用指南](${GUIDE}/phone-app.md)里。`,
    },
    {
      type: "faq",
      items: [
        { docs: "Claude Code 需要我确认或完成任务时，手机怎么收到通知？" },
        { docs: "能用手机控制 Claude Desktop 里的 Claude Code 会话吗？" },
        { docs: "用 Afar 需要哪种 Claude 套餐？API 密钥也能用吗？" },
        { docs: "手机上能新建会话、发照片或用斜杠命令吗？" },
        { docs: "Claude 卡住了，怎么用手机让它停下来？" },
        { docs: "使用 Afar 需要 VPN、开放端口或自建服务器吗？" },
      ],
    },
    { type: "guides" },
  ],
};
