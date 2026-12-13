<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Afar 图标">

# Afar

### 用手机操控 Claude Code，让 Claude 在你的 Chrome 里工作

随时随地实时查看会话、批准工具调用、发送提示词。<br>
让 Claude 使用你已登录的 Chrome 个人资料。<br>
手机不用登录，Chrome 里也不用重新登录。端到端加密，免费开源。

[![许可证：MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#常见问题)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#快速上手)
[![9 种语言](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../zh-CN/phone-app.md)

<sub>[English](../../README.md) · [Tiếng Việt](README.vi.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Deutsch](README.de.md) · [Français](README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="桌面浏览器和手机上的 Afar 显示 DEV-LAPTOP 上的同一个 Claude Code 会话。任务清单已完成 2 项，共 4 项，src/cart.ts 已修改，npm run migrate:dev 正在等待审批。提示为“运行此命令？”，可选“是”“是，以后不再询问”或“否”。">
</picture>

**[快速上手](#快速上手)** · [远程操控](#用手机远程操控) · [Chrome](#让-claude-在你的-chrome-里工作) · [隐私](#隐私与安全) · [文档](../zh-CN/README.md) · [常见问题](#常见问题) · [官网](https://nk-batman21.github.io/afar/zh-cn/)

</div>

<br>

## 为什么用 Afar

- **接着用已有的会话。** Afar 是 Claude Code 插件，无需另开应用。无论你在终端、Claude Desktop 里启动会话，还是通过 SSH 在服务器上启动会话，都能直接使用 Afar。
- **手机不用登录，Chrome 里也不用重新登录。** 无需 Afar 账号，手机只要和电脑配对即可。Claude Code 保持原来的登录状态。Claude 使用你原有的 Chrome 个人资料，已经登录的网站不用再登录，扩展也没有单独的账号。
- **直接与电脑配对。** 扫一下二维码，在电脑上输入 6 位配对码即可。只有你批准的手机和浏览器才能查看这台电脑上的会话。
- **端到端加密。** 提示词、输出、文件名和会话标题都会在电脑上加密。中继只负责转发密文。
- **无需开放端口，也不用 VPN。** 电脑只需主动向外连接，因此放在家里的笔记本电脑或 NAT 后的服务器也能连上。
- **用自己电脑上的浏览器。** Claude 在那台电脑上使用你自己的 Chrome 个人资料，使用独立的标签页组，全程无需云端转接。

## 用手机远程操控

在电脑前启动一项耗时任务，离开后还能用手机跟进。手机会实时显示终端里的内容，也能用 Claude Code 原有的选项回答它的问题。

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="一段循环动画：Claude 继续在电脑上工作，手机同步显示同一会话的实时输出，随后一条命令等待审批，并在手机上获准运行。">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="DEV-LAPTOP 的首页中，“待你处理”下有两个会话，“最近”下有五个会话。site 项目已展开，底部有用于新建会话的输入框。"><br><b>实时查看每个会话。</b> 每台已配对的电脑都会先显示待你处理的会话，再按项目列出最近的会话。</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="正在进行的会话：一份计划、一个代码块、一处新增 6 行和删除 4 行的文件修改、一次已执行的迁移、完成了 2 项共 4 项的任务清单，以及 Claude 正在输出的回复。"><br><b>随时查看进度。</b> Claude 边写边显示回复，每一步都能看到做了什么，编辑过的文件还会显示差异。</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="Claude 请求运行 npm run migrate:dev。点按 Yes（是）可允许一次，按住第二个选项可记住此项目的规则，选择 No（否）则拒绝。"><br><b>随时随地审批。</b> 选项和措辞都来自 Claude Code 自己的提示。手机和电脑上都可以回答，以先提交的回答为准。</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="输入框的加号菜单：“添加照片”“添加文件”（保存在项目文件夹的 uploads/ 中）和“斜杠命令”。"><br><b>发送照片和文件。</b> 可发送照片及最大 25 MB 的文件，保存在项目的 <code>uploads/</code> 文件夹里。输入 <code>/</code> 可查看命令。</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="模型菜单：“默认（推荐）”对应 Opus 5.5，Opus 5.5 已选中，另有 Fable 5.2、Sonnet 5.5 和 Haiku 5.5。“更多模型”下有 Opus 5.5 1M 和“计划模式下用 Opus”。"><br><b>常用控制也在手机上。</b> 选择模型、思考强度和权限模式，查看上下文用量、套餐各项限额和对应的重置日期。</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="DEV-LAPTOP 的“在哪里开始”界面，可选择文件夹、新建文件夹，或从列表中选择带路径的项目。"><br><b>新建会话。</b> 选择项目或文件夹，再选模式，第一条消息就可以附带文件。向休眠中的 Claude Desktop 会话输入内容即可唤醒它。</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="桌面浏览器里的 Afar：侧栏按项目列出会话，中间是打开的会话，有一条命令等待审批。右侧“环境”面板显示上下文用量和限额、任务清单、已修改的文件以及会话操作。">
</picture>

<p align="center"><sub>在大屏幕上，Afar 采用桌面布局：左侧是会话列表，中间是对话，右侧是环境和文件。</sub></p>

### 手机上能做什么

| | |
| --- | --- |
| **查看** | 查看每台电脑的实时会话列表、正在输出的回复、工具执行步骤、文件差异、任务清单、后台代理和命令，以及有改动的文件。向上滚动即可加载更早的消息。 |
| **审批与回答** | 通过 Claude Code 自带的选项允许或拒绝操作，包括“不再询问”选项。你也可以回答 Claude 的问题、批准计划。发生故障或超时时，Afar 不会代为批准。 |
| **发送消息** | 发送文字、照片、文件和斜杠命令。点按**停止当前回合**，效果和在终端按 Esc 一样。Claude 工作时发出的消息会排队，和在终端输入一样。也可以说话输入，由你自己的电脑转成文字，还可以朗读回答。 |
| **新建与管理** | 在任意项目中启动终端会话或 Claude Desktop 会话，也可以置顶、重命名、归档、恢复和删除会话。 |
| **接收通知与锁定应用** | Claude 需要你处理或完成任务时会推送通知。应用锁支持面容 ID、指纹或密码。 |

各界面的详细说明见[手机应用](../zh-CN/phone-app.md)。

### 哪些操作要在电脑上完成

Afar 只能做 Claude Code 和 Claude Desktop 允许插件做的事：

- **切换正在运行的终端会话的模式。** 手机只能把它切换到**计划模式**。从 Claude Code 2.1.335 起，Claude Desktop 会话可切换到桌面端提供的任一模式。切换到更少询问确认的模式前，Claude Desktop 会先在电脑上询问。
- **选择新会话的模式。** 对于终端会话，只有你在 Claude Code 中接受过一次**自动**或**跳过权限**模式，手机才会提供对应的选项。对于 Claude Desktop，从手机新建会话时，所选模式不能高于 Afar 当前所在会话的模式，也不能选择**不询问**。
- **设置、插件、MCP 服务器和登录。** 修改这些内容的命令以及 `/login` 只能在电脑上运行。清空上下文，以及在批准计划时使用 Ultraplan，也需要在电脑上完成。
- **打开终端面板的命令。** 手机不提供 `/usage`、`/cost` 和 `/stats` 等命令，有自己的用量面板。单独输入 `/plan` 可切换到**计划模式**。
- **撤回排队中的消息。** 在 Claude Code 2.1.335 或更新版本中，当前回合尚未结束时发送的消息会立即交给 Claude Code。因此，**编辑**和**移除**只在电脑端仍暂存该消息时显示。
- **归档与删除。** 只有 Claude Desktop 会话支持归档。要从手机删除正在运行的会话，请先在电脑上结束它。
- **Chrome 的谨慎模式。** 只能在电脑上开启或关闭。

## 让 Claude 在你的 Chrome 里工作

让 Claude 检查页面、走一遍操作流程或填写表单，它就会在那台电脑上打开你自己的 Chrome，使用你选定且已登录的个人资料，并在独立的标签页组里工作。无论是在电脑上还是手机上，你都能在会话中看到每一步和截图。

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="左侧的 Chrome 中，Claude 的两个标签页位于名为“查看价格”的蓝色标签页组里，价格页面已打开，Afar Browser Link 弹窗显示“已连接”。右侧 Afar 中的同一个 Claude Code 会话记录了各项浏览器操作：选择的个人资料、打开的页面、点选按年付费，以及两张截图。">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="手机上的会话：Claude 选择了 Work 这个 Chrome 个人资料，打开 example.com/pricing，截了一张图，点选按年付费后再次截图。"></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="Afar Browser Link 弹窗显示“已连接”“在 Claude 的标签页组中”，按会话列出 Claude 的标签页组，并提供“完整的 DevTools 权限”“谨慎模式”开关及“在此浏览器中停止 Claude”按钮。"></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="在你自己打开的标签页中弹出扩展面板，选中“修复结账流程”会话，再点击“让 Claude 使用此标签页”。"></td>
</tr>
<tr>
<td valign="top"><b>会话里看得到每一步。</b> 包括 Claude 选择的个人资料、访问的网页、点击、表单操作和截图。</td>
<td valign="top"><b>在一个弹窗中管理浏览器操作。</b> 可查看每个会话的标签页组、切换“完整的 DevTools 权限”和“谨慎模式”，也可点按按钮让 Claude 停止操作此浏览器。</td>
<td valign="top"><b>把标签页交给 Claude。</b> 在已打开的标签页中选定会话，点一下即可将标签页加入该会话的组。</td>
</tr>
</table>

- **无需重新登录。** 在这个 Chrome 个人资料里，已登录的网站会保持登录状态。扩展没有单独的账号，也不需要登录。
- **Claude 会选择个人资料，并告诉你用的是哪个。** 指定一个即可，例如“用我的 Work 个人资料”。它会成为那台电脑上的默认选项。
- **你自己打开的标签页由你管理。** Claude 使用自己的标签页组，不会移动你的标签页。如果你在它正在使用的标签页里输入内容，它会暂停，直到你把控制权交还给它。
- **关键操作由你掌控。** 密码、验证码和银行卡号由你输入。**谨慎模式**默认关闭。开启后，Claude 在访问新网站，或点击发送、删除、付款之类的按钮前会先询问。
- **仅在本机通信。** 扩展只与同一台电脑上的 Afar 通信，不经过服务器，也无需云端转接。

安装方法和完整规则见 [Chrome](../zh-CN/chrome.md)。

## 快速上手

### 安装

需要 Claude Code 2.1.287 或更新版本（用 `claude --version` 查看）。Claude Desktop 已自带更新的版本。

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

打开新的 Claude Code 会话，或在已经打开的会话中输入 `/reload-plugins`。也可以直接对 Claude 说“从 nk-batman21/afar 安装 Afar 插件”。其他助手和命令行环境的用法见[让 AI 助手设置 Afar](../zh-CN/agents.md)，也可以让助手直接阅读 [llms.txt](../../llms.txt)。

### 配对手机

输入 `/afar`。首次运行时，Afar 会询问手机该如何连接这台电脑。按 **Enter** 采用推荐选项（[查看推荐方式](#手机如何连接电脑)）。然后用手机扫描二维码，在电脑上输入手机显示的 6 位配对码。

如果用 iPhone，请通过“共享”菜单将 Afar **添加到主屏幕**，再从主屏幕打开并配对。iPhone 的通知只在主屏幕上的应用中可用。如果要配对桌面浏览器，输入 `/afar pair link` 即可获取一次性链接。

### 连接 Chrome

这一步可选。对 Claude 说“连接我的 Chrome”，它会设置辅助进程，并告诉你要在 `chrome://extensions` 中加载哪个文件夹。每个 Chrome 个人资料只需设置一次（[查看步骤](../zh-CN/chrome.md#为每个-chrome-个人资料设置一次)）。

遇到问题时，输入 `/afar doctor`。它会检查安装情况、辅助进程和中继，并告诉你该如何修复。更多信息见[入门指南](../zh-CN/getting-started.md)。

## 手机如何连接电脑

手机和电脑通过中继建立连接。中继只能看到加密消息。网络允许时，手机和电脑会建立加密直连，绕过中继（见[直连](../zh-CN/direct-link.md)）。

| 中继 | 适用场景 | 设置 |
| --- | --- | --- |
| **在本机使用 Tailscale Funnel**（推荐） | 日常使用，无需服务器 | 运行 `/afar relay`，用免费的 Tailscale 账号登录一次，剩下的交给 Afar（[指南](../zh-CN/no-server.md)） |
| **自己的 Cloudflare 中继** | 无需服务器，可用免费套餐 | 运行 `/afar relay`，选择 Cloudflare，再登录一次（[指南](../zh-CN/deploy.md#用-afar-在自己的-cloudflare-账户上部署)） |
| **自己的服务器**（内网或公网） | 团队或常开设备 | 设置访问密钥，运行 `afar-core relay serve --team`。在局域网内使用普通 http，或通过 Caddy 提供 https（[分步指南](../zh-CN/self-hosted-relay.md)） |
| **Afar 的共享中继**（实验性） | 快速试用 | 无需设置。所有人共用，速度可能较慢，也可能暂时无法使用 |

自建中继只允许你的电脑创建房间。本机中继使用本地密钥验证请求，Cloudflare 和服务器上的中继则使用访问密钥。

更多信息见[中继](../zh-CN/relays.md)。

## 隐私与安全

- **中继读不到会话内容。** 它能看到 IP 地址、通信时间、消息大小，以及哪部手机在和哪台电脑通信。
- **只暂存少量数据。** 加密信箱会在手机离线时短暂保留消息，大多数消息保留一天，等待你处理的审批或提问保留一周。
- **每台设备都由你批准。** 配对需要扫描二维码，并在电脑上输入 6 位配对码。可以随时从手机或电脑端解除配对。
- **Claude 凭据由 Claude Code 管理。** Afar 不会读取、发送或代理 OAuth 令牌或 API 密钥，也不会自行调用模型。
- **手机上的选项以电脑端为准。** 会保存长期规则的“不再询问”选项需要按住片刻。切换到更少询问确认的模式时，需要在电脑上确认。

完整说明见[隐私与安全](../zh-CN/privacy-security.md)。报告安全漏洞请参阅 [SECURITY.md](../../SECURITY.md)。

## 更新

Afar 每天检查一次新版本，有更新时会在电脑和手机应用中提醒你。输入 `/afar update`，在手机上点**更新**，或对 Claude 说“更新 Afar”即可。Afar 会更新插件，等各个已打开的会话空闲时再重新加载，并更新辅助程序、运行在这台电脑上的中继和 Chrome 扩展。配对、会话和设置都会保留。详见[更新](../zh-CN/updating.md)。

## 命令

| 命令 | 作用 |
| --- | --- |
| `/afar` | 打开 Afar 面板，查看配对二维码和配对码、设备、设置和账号 |
| `/afar pair link` | 生成供浏览器使用的一次性配对链接 |
| `/afar doctor` | 全面检查并给出修复建议 |
| `/afar relay` | 选择或更换中继，`/afar relay update` 可立即更新这台电脑上的中继 |
| `/afar keep-on` / `keep-off` | 控制关闭所有 Claude Code 窗口后，这台电脑是否仍可连接 |
| `/afar chrome connect` | 让 Claude 使用你的 Chrome 个人资料 |
| `/afar account` | 列出、添加和切换 Claude Code 账号 |
| `/afar hide` / `show` | 在手机上隐藏某个会话，或恢复显示 |
| `/afar update` | 立即更新 Afar |
| `/afar voice on` | 在手机应用中用语音输入，由这台电脑转成文字；`/afar voice off` 可移除 |

这些命令很少需要手动输入。直接说“配对我的手机”“连接我的 Chrome”或“我不在的时候让它继续运行”就行。

## 常见问题

### 要花钱吗？

Afar 免费，采用 MIT 许可证，自己不调用任何模型。从手机发送提示词，使用 Claude 的方式和直接在电脑上输入完全一样。

### 需要账号吗？

无需 Afar 账号，手机和 Chrome 扩展都不用登录。Claude Code 保持原来的登录状态。Claude 使用你的 Chrome 个人资料，已经登录的网站不用再登录。只有选择 Tailscale 或 Cloudflare 中继时，才需要相应的账号。

### 支持哪些 Claude Code 版本？

终端和 Claude Desktop 均支持 2.1.287 或更新版本。控制 Chrome 需要 2.1.328 或更新版本。从手机切换 Claude Desktop 会话的模式，或使用**立即发送**，需要 2.1.335 或更新版本。

### 和 Remote Control 有什么不同？

Claude Code 的 Remote Control 通过你的 Claude 账号连接，会在每台登录了该账号的设备上显示会话。用 Afar 时，每台电脑只与经过你批准的设备配对，手机无需登录，还能操控那台电脑上的 Chrome。

### 电脑进入睡眠状态怎么办？

Claude Code 会随电脑一起暂停。这期间发送的消息会以加密形式等待，电脑唤醒后再送达。

### 能让电脑连续运行好几天，只用手机操作吗？

可以。输入 `/afar keep-on`，即使关掉所有 Claude Code 窗口，电脑也仍然可以连接。让电脑保持唤醒，就能用手机远程操作。如果用的是服务器，请在 `tmux` 中运行 Claude Code。详见[通过 SSH 使用服务器](../zh-CN/server.md)。

### 需要学习 Afar 的命令吗？

不用。Afar 自带技能，直接说“配对我的手机”“连接我的 Chrome”或“我要回家了，让它继续运行”即可。Claude 在更改中继之类的设置前，会先在电脑上征求你的同意。你只需要亲手做必须由你完成的步骤，比如扫描二维码或添加 Chrome 扩展程序。

### 手机会收到我的代码吗？

手机能看到会话中显示的内容，包括回复、工具执行步骤和输出、文件差异、图片，以及文件面板里的项目文件。这些内容均经过端到端加密。

### 在哪些环境里测试了什么？

插件测试在 Claude Code 2.1.287 和 2.1.335 上运行，同时还有手机应用、协议、中继、辅助进程和扩展的测试套件。手机应用也在无界面的 Chromium 和 WebKit 中，以手机和桌面两种宽度测试了全部 9 种语言。真实会话在 Linux 上使用 Claude Code 2.1.341 和自建中继进行了验证。Claude Desktop 的会话工具通过模拟替身测试。最近的改动尚未在实体 iPhone 或 macOS 上验证。

更多解答请见[常见问题](../zh-CN/faq.md)。遇到问题请查看[故障排查](../zh-CN/troubleshooting.md)，也可运行 `/afar doctor`。

## 文档

- **指南**：[入门指南](../zh-CN/getting-started.md) · [手机应用](../zh-CN/phone-app.md) · [Chrome](../zh-CN/chrome.md) · [中继](../zh-CN/relays.md) · [账号](../zh-CN/accounts.md) · [通过 SSH 使用服务器](../zh-CN/server.md) · [更新](../zh-CN/updating.md) · [常见问题](../zh-CN/faq.md) · [故障排查](../zh-CN/troubleshooting.md) · [隐私与安全](../zh-CN/privacy-security.md)
- **开发者**：[架构](../dev/architecture.md) · [协议](../dev/architecture.md#protocol) · [测试](../dev/testing.md) · [发布](../dev/releasing.md)
- **全部文档，提供 9 种语言**：[docs/README.md](../zh-CN/README.md)

## 参与贡献

错误报告、修复和测试最有帮助。如果想添加新功能，请先开 issue 讨论。Afar 有意控制功能范围。安全问题请按 [SECURITY.md](../../SECURITY.md) 中的流程报告，请勿开 issue。

```sh
pnpm install
pnpm typecheck
pnpm test
```

提交 PR 前，请阅读 [CONTRIBUTING.md](../../CONTRIBUTING.md) 和[测试](../dev/testing.md)。

## 许可证

[MIT](../../LICENSE)。Afar 是独立项目，Anthropic 未参与制作，也未予以背书。

作者另有两项请求，均不属于许可证条款。将 Afar 用于你自己的产品或服务前，请先询问作者。也请不要用 AI 工具反编译 Afar 的构建产物或对其做逆向工程，完整源码可以直接在此查看。
