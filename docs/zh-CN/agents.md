# 让 AI 助手设置 Afar

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · **简体中文** · [日本語](../ja/agents.md) · [한국어](../ko/agents.md) · [Español](../es/agents.md) · [Português (Brasil)](../pt-BR/agents.md) · [Deutsch](../de/agents.md) · [Français](../fr/agents.md)</sub>

设置 Afar 的每一步都可以直接用日常语言提出要求。Claude Code 可以安装 Afar，待插件加载后，再通过 Afar 的工具逐步完成设置。Codex、Cursor 或任何能运行 shell 命令的助手也能执行安装。有几步需要你亲自动手，助手会在相应的时候提醒你：重启 Claude Code、用手机扫码、在电脑上回答问题、登录 Cloudflare，以及在 Chrome 中通过开发者模式加载扩展。

需要 Claude Code 2.1.287 或更高版本。Afar 的设置工具（`afar_status`、`afar_doctor`、`afar_pair_phone`、`afar_keep_on`、`afar_keep_off`、`browser_connect`、`afar_dashboard`）可在终端或 Claude Desktop 的 Claude Code 2.1.328 及更高版本中使用。旧版也能完成所有步骤，只需手动输入对应的 `/afar` 命令。

## 1. 安装

将以下内容粘贴到 Claude Code、Codex、Cursor，或其他能在这台电脑上运行命令的助手中：

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

如需手动安装，请运行相同的命令：

**Windows（PowerShell）**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

如果 PowerShell 无法识别 `claude`，说明尚未安装终端版 Claude Code，或其文件夹不在 PATH 中。部分 Claude Desktop 安装没有 `claude` 命令，这种情况下可以在 Claude Code 会话中输入 `/plugin install afar --marketplace nk-batman21/afar`。

**macOS 和 Linux（终端）**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

如果通过 SSH 使用服务器，安装后请在 `tmux` 或 `screen` 中启动 Claude Code，以便关闭 SSH 窗口后会话仍可运行。

## 2. 安装后

重启 Claude Code（终端会话或 Claude Desktop 的 Code 标签页）。Afar 会在会话启动时加载。随后可以告诉 Claude 想做什么，或自己输入命令。

| 操作 | 告诉 Claude | 或者输入 | 需要你亲自做什么 |
| --- | --- | --- | --- |
| 配对手机 | “配对我的手机。”Claude 会调用 `afar_pair_phone`，打开带二维码的 Afar 面板。如果这台电脑从未配对过手机，面板会先请你选择连接方式。 | `/afar` | 第一次先选连接方式，按 Enter 可采用推荐的快速开始选项。用手机相机扫描二维码（或在 Afar 应用中点**扫码**），再将手机显示的 6 位数字码输入面板。Claude 看不到该码。 |
| 检查状态 | “Afar 工作正常吗？”Claude 调用 `afar_status`，查看手机、后台常驻、中继和 Chrome 的状态，以及还需设置什么。 | `/afar status` | 无需操作。 |
| 查找问题 | “我的手机收不到通知。”Claude 调用 `afar_doctor`，逐项列出正常状态或问题与具体修复方法，也能识别 Remote Control 和未在 tmux 中运行的 SSH 会话。输出不含密钥等秘密信息，可以粘贴到 issue。 | `/afar doctor` | 无需操作。 |
| 关闭所有会话后仍可连接电脑 | “我离开时，让电脑保持可连接。”Claude 调用 `afar_keep_on`。 | `/afar keep-on` | 在电脑上同意，并保持电脑连接电源、处于唤醒状态。Afar 不会阻止睡眠。说“关掉这个功能”（`afar_keep_off`、`/afar keep-off`）即可移除。 |
| 在浏览器中管理 Afar | “打开 Afar 控制面板。”Claude 调用 `afar_dashboard`。 | `/afar dashboard` | 默认浏览器会打开本机页面（仅限 127.0.0.1，链接限一分钟内使用一次）。包括配对手机在内，每次更改都需要你在页面上确认。这里可以按面板步骤设置中继（提供 Tailscale 登录链接和二维码）、从其他账号移交会话、查看各 Chrome 个人资料的 DevTools 开关和当前会话最近的 Afar 记录。输入 `/afar dashboard stop`、关闭页面或闲置 15 分钟即会停止。Claude 只会读到“opened”，其浏览器工具也无法访问此面板。 |
| 让 Claude 使用你的 Chrome | “连接我的 Chrome。”Claude 调用 `browser_connect`。 | `/afar chrome connect` | 无需再次确认。在要交给 Claude 的 Chrome 个人资料中添加 Afar Browser Link 扩展：打开 `chrome://extensions`，开启开发者模式，选择**加载已解压的扩展程序**，再选 Afar 指定的文件夹。 |
| 使用自己的中继 | “帮我设置自己的 Afar 中继。” | `/afar relay` | 如选 Cloudflare 中继，请在浏览器中登录 Cloudflare；如使用自己的服务器，请在服务器上运行对应命令。各方案见[中继](relays.md)和 [deploy.md](deploy.md#自建中继)。 |
| 没有自己的服务器 | 参阅 [no-server.md](no-server.md)，在这台电脑上运行中继，通过 Tailscale Funnel 将其开放给手机。 | | |
| 没有服务器，也没有 Tailscale 应用 | “让 Afar 在没有服务器的情况下工作。”Claude 调用 `net_setup`，在本机运行中继，并通过 Afar 内置的 Tailscale 节点对外提供服务。`net_status` 可跟踪进度。 | `/afar relay`，然后选择 **On this computer, no server** | 在电脑上同意，并在浏览器中登录一次 Tailscale（面板会显示登录链接和二维码）。如果 Tailscale 要求，请在其页面批准 HTTPS 和 Funnel。详见 [no-server-embedded.md](../dev/no-server-embedded.md)。 |

重启后可以把以下提示词粘贴到 Claude Code：

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## 工具如何请求确认

- `afar_keep_on` 和 `afar_keep_off` 在添加或移除任何内容前，都会通过电脑上 Claude Code 自己的对话框询问，这些问题无法在手机上回答。`browser_connect` 无需询问：请求需要 Chrome 时，Claude 就会调用它，但仍会在运行前对照预设的 SHA-256 校验辅助程序。`afar_status` 和 `afar_doctor` 只读取状态。
- Chrome 连接后，Claude 可以用 `browser_act` 执行一步操作，用 `browser_fill` 一次填写多个表单文本框（不会提交。Claude 收到的指令禁止填写密码、一次性验证码或银行卡号，谨慎模式下 Afar 自身也会拒绝），用 `browser_upload` 将本机文件附到网页的文件栏（不会上传 `.env` 文件、密钥等机密文件），或用 `browser_batch` 顺序执行至多 10 个 `browser_act` 步骤（首次失败或遇到需要你做决定的步骤后即停止）。默认由 Claude 判断，Afar 不会另行询问。执行你未要求且无法撤销的操作，如发送、支付或删除前，Claude 会在对话中确认。如果该个人资料已启用谨慎模式（[Chrome](chrome.md)），Afar 会在电脑或已配对的手机上询问是否允许访问新网站，或点击看起来涉及购买、支付、发送、发布、删除、提交表单或更改账号的按钮。上传前会列出文件名并询问；页面实际尝试发送数据（表单、付款、上传、下载）时会再询问。Claude 不会在对话中重复询问同一步骤。若你拒绝，它也不会换种方式重试。
- 配对一定需要你拿起手机。Claude 读到的结果只说明二维码是否已显示，不会包含里面的链接或配对码。
- Claude Code 的权限设置仍然生效。例如，`mcp__afar__afar_keep_on` 这样的拒绝规则会禁止使用相应工具。
- 如果无人能回答（`claude -p`，或应用通过 SDK 驱动 Claude Code），需要你确认的工具会拒绝执行，并指出可以手动输入的命令。`afar_status` 和 `afar_doctor` 仍可正常返回结果。

## 对于无法加载 Afar 的助手

Codex、Cursor 和其他 shell 助手可以执行前面的安装步骤，并使用 `claude plugin list` 检查安装结果。不过 Afar 工具运行在 Claude Code 会话内。其余步骤请在电脑上打开 Claude Code（终端或 Claude Desktop），直接告诉 Claude 要做什么，或输入表中的命令。运行 `claude -p "pair my phone"` 时无人扫码，因此无法完成配对。
