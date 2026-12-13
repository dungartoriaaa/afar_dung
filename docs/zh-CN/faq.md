# 常见问题：在手机上用 Claude Code，让 Claude 操作自己的 Chrome

<sub>[English](../faq.md) · [Tiếng Việt](../vi/faq.md) · **简体中文** · [日本語](../ja/faq.md) · [한국어](../ko/faq.md) · [Español](../es/faq.md) · [Português (Brasil)](../pt-BR/faq.md) · [Deutsch](../de/faq.md) · [Français](../fr/faq.md)</sub>

离开电脑后怎么用 Claude Code？怎么让它操作自己平时用的浏览器？下面解答使用 Afar 时常见的问题，并附上相关指南。

## 在手机上使用

### 怎么在手机上批准 Claude Code 的权限请求？

安装 Afar，按[入门指南](getting-started.md)将手机与电脑配对一次。之后每次需要授权时，手机都会显示 Claude Code 原有的选项。当 Claude Code 为当前请求建议规则时，手机上也会出现「Yes, and don't ask again for ...」选项。你可以在手机或电脑上操作，先回答的生效。出错或超时都不会自动批准请求。Claude 提问或请你审批计划时，也可以在手机上回答。详见[审批](phone-app.md#审批)。

### Claude Code 需要我确认或完成任务时，手机怎么收到通知？

Claude 需要你做决定或完成一轮对话时，Afar 会通知已配对的手机。你正在使用电脑时，它会保持安静。手机应用需要通过 HTTPS 打开。iPhone 还需要 iOS 16.4 或更高版本。将应用添加到主屏幕后，从那里打开应用并配对一次。详见[通知](phone-app.md#通知)。

### 能用手机控制 Claude Desktop 里的 Claude Code 会话吗？

可以。Afar 既能在终端的 Claude Code 会话中运行，也能在 Claude Desktop 的会话中运行，手机上能看到两者。只要 Claude Desktop 仍然开着，给休眠的会话发一条消息就能唤醒它。

### 用 Afar 需要哪种 Claude 套餐？API 密钥也能用吗？

Afar 本身免费，没有单独的套餐，也不会接触 Claude Code 的登录信息、令牌或 API 密钥。它在 Claude Code 内运行，从手机发出的提示词和在电脑上输入的一样，都使用 Claude Code 当前的身份验证方式。

### 有没有 Claude Code Remote Control 的替代方案？

有，Afar 就是其中之一。Remote Control 需要 Claude 付费套餐，不支持 API 密钥，并且通过 Claude 账号工作，所以会话会出现在登录该账号的所有设备上（[Claude Code 文档](https://code.claude.com/docs/en/remote-control)）。Afar 用二维码和 6 位数字把手机与一台电脑配对，手机上不用登录 Claude。消息全程端到端加密，经由可以自己运行的中继传输。两者也可以同时使用。

### 手机上能新建会话、发照片或用斜杠命令吗？

可以。在**新会话**里选择文件夹、模型和权限模式。点加号可添加照片或文件，输入 `/` 可查看适合手机使用的内置命令，以及你自己和项目中的命令与技能。详见[手机应用](phone-app.md)。

### 手机上能批准 Claude 的计划，或者切换到计划模式吗？

可以在手机上批准计划。如果要在批准时清空上下文或选择 Ultraplan，需要在电脑上操作。对于终端会话，可以用手机切换到**计划模式**。在 Claude Desktop 中使用 Claude Code 2.1.335 或更高版本时，可以选择 Desktop 为该会话提供的任一模式。如果新模式会减少确认次数，需要先在手机上确认，再在电脑上批准，切换才会生效。

### Claude 卡住了，怎么用手机让它停下来？

点停止按钮即可结束当前这一轮，和在终端按 Esc 一样。Claude 先前在后台启动的命令会继续运行。在[智能体](phone-app.md#智能体)面板中可以查看这些命令的输出，也可以单独停止某条命令。

### 关掉电脑上所有 Claude Code 窗口后，手机怎么继续连接？

输入 `/afar keep-on`，或者告诉 Claude「我离开后也保持运行」。这样即使关掉所有 Claude Code 窗口，你也能从手机新建或恢复会话。记得让电脑保持唤醒。电脑睡眠时，Claude Code 会暂停，消息会加密保存，等待电脑唤醒。详见[让电脑保持可连接](getting-started.md#关闭窗口后仍可连接电脑)。

### 手机断网后，Claude Code 会话会怎样？

手机会自动重连并同步消息。手机离线期间，发给它的消息会暂存在加密信箱里。大部分消息最多保留一天，等你做决定的请求最多保留一周。对话本身保存在电脑上，向上滚动时，手机会加载更早的消息。多部手机和多个浏览器可以同时查看同一台电脑上的会话。详见[隐私与安全](privacy-security.md)。

### 怎么用手机操作 SSH 服务器上运行的 Claude Code？

可以。在服务器上安装 Afar，在 `tmux` 中运行 Claude Code，输入 `/afar` 并扫描终端里的二维码，也可以用链接配对浏览器。关闭 SSH 窗口后，会话会继续运行，你仍然可以用手机控制它。详见[通过 SSH 使用服务器](server.md)。

### 使用 Afar 需要 VPN、开放端口或自建服务器吗？

不需要。电脑只向中继发起出站连接。中继负责转发加密消息，无法读取内容。你可以通过 Tailscale Funnel 在自己的电脑上运行中继，也可以把中继部署在自己的 Cloudflare 账号或服务器上。这些中继都由你独享。想快速试用，也可以用 Afar 的实验性共享中继。详见[中继](relays.md)。

## 在自己的 Chrome 中使用

### 怎么让 Claude Code 用我已经登录的 Chrome？

告诉 Claude「连接我的 Chrome」，或输入 `/afar chrome connect`。在要使用的每个 Chrome 个人资料中开启**开发者模式**，加载一次 Afar Browser Link 扩展。之后 Claude 就能在该个人资料中操作你已登录的网站，无需重新登录，也不用为扩展注册账号。详见 [Chrome](chrome.md)。

### 有没有不用额外登录的 Claude in Chrome 替代方案？

可以用 Afar 的 Chrome 功能。Claude in Chrome 需要 Claude 套餐，扩展也要登录与 Claude Code 相同的 claude.ai 账号（[Claude Code 文档](https://code.claude.com/docs/en/chrome)）。Afar 的扩展没有账号，只与同一台电脑上的 Claude Code 通信，并使用你指定的 Chrome 个人资料。需要 Claude Code 2.1.328 或更高版本。

### 怎么指定 Claude 使用哪个 Chrome 个人资料？

直接说出名称，例如「用我的 Work 个人资料」。它就会成为这台电脑上的默认选择。Claude 会在会话中说明选了哪个个人资料。

### 多个 Claude 会话同时用 Chrome，标签页会混在一起吗？

不会。每个会话都有自己的标签页组。Claude 不会移动你自己的标签页，只有你要求时才会关闭它们。如果你开始在 Claude 正在使用的标签页中输入，Claude 会暂停，等你把标签页交还给它。

### Afar 支持 Microsoft Edge 或 Brave 吗？

Afar 已在 Google Chrome 中经过测试。它的辅助程序也会向 Microsoft Edge 和 Brave 注册，两者都可以通过相同的开发者模式步骤加载扩展，但目前还没有在这两个浏览器中测试过。

### 怎么阻止 Claude 在浏览器里执行有风险的操作？

Claude 会按要求把密码、一次性验证码和卡号留给你自己填写。为个人资料开启**谨慎模式**后，Claude 打开新网站或点击付款、发送、删除按钮前，Afar 会先询问你，并拒绝在这些输入框中填写。扩展弹窗里还有一个按钮，可以立即停止 Claude 在这个浏览器中的操作。

## 账号

### 怎么在同一台电脑上使用和切换多个 Claude Code 账号？

输入 `/afar account add Personal` 添加账号。每个账号各自保留登录状态和设置。输入 `/afar account Personal`，可用该账号在同一项目中打开新终端，也可以告诉 Claude「用我的个人账号打开这个项目」。详见[账号](accounts.md)。

### 怎么把对话转到另一个 Claude Code 账号？

输入 `/afar sessions` 查看其他账号中的对话，可以选择一段对话复制或移动到当前账号。在手机上，打开会话选项，选择**在其他账号上继续**。

## 问题还没解决？

运行 `/afar doctor`，或查看[故障排查](troubleshooting.md)。
