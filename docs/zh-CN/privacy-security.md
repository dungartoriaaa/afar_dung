# 隐私与安全

<sub>[English](../privacy-security.md) · [Tiếng Việt](../vi/privacy-security.md) · **简体中文** · [日本語](../ja/privacy-security.md) · [한국어](../ko/privacy-security.md) · [Español](../es/privacy-security.md) · [Português (Brasil)](../pt-BR/privacy-security.md) · [Deutsch](../de/privacy-security.md) · [Français](../fr/privacy-security.md)</sub>

Afar 让中继无法读取你的会话，手机的操作范围也受电脑上同一会话的权限约束。你的 Claude 凭据始终留在 Claude Code 中。

## 端到端加密

电脑与已配对设备之间的每条消息都会在发出前加密，只在接收端解密。中继看不到提示词、Claude 的输出、文件名、会话标题或图片。使用 Afar 的共享中继时，手机应用由静态文件组成，使用独立于中继的地址提供服务，因此中继无法向手机发送代码。你自己的中继也会提供手机应用，来自你部署它时所用的 Afar 版本。

## 中继能看到什么

- IP 地址、通信时间和消息大小。
- 哪台设备与哪台电脑通信。
- 等待离线设备读取的加密消息。读出前，大部分消息最多保留一天，待处理的决定最多保留一周。每台电脑可暂存的数据量也有上限。

中继始终看不到密钥或明文。如果你也想掌控中继，可以[自行运行中继](relays.md)。

## 由你确认配对

扫描二维码会启动密钥交换。手机随后会显示一个根据此次交换生成的 6 位数字码，由你输入电脑。如果有设备从中拦截，显示的数字码就会不同。输错三次、再次扫码或经过 3 分钟，本次配对都会结束。`/afar pair link` 生成的一次性链接在 10 分钟内有效，只能使用一次。

## 已配对设备能做什么

- 在当前会话的权限范围内执行你原本可以在键盘上完成的操作：阅读对话，发送提示词和文件，回应审批和提问，更改模型和思考强度。
- 审批选项与 Claude Code 对同一请求给出的选项一致。如果 Claude Code 建议“不再询问”，手机会沿用电脑上的原文，并执行该选项描述的操作。如果这会将长期规则写入 Claude Code 的设置，就需要稍稍长按确认。
- 手机只提供电脑自身允许的权限模式。在 Claude Desktop 中，切换到询问更少的模式，需要先在电脑上批准。对于正在运行的终端会话，手机只能开启计划模式。新建会话时，无法由手机启动的模式会显示为灰色，并注明原因。
- 除上述操作外，手机无法更改 Claude Code 的设置、权限规则、插件或 MCP 服务器。

## 出错时仍须手动批准

遇到错误、超时或连接中断时，Claude Code 自己的确认提示会留在电脑上。故障可能让决定延迟，但绝不会自动批准请求。

## 你的 Claude 凭据

Afar 从不读取、发送或代理 OAuth 令牌或 API 密钥，也不会自行调用模型。手机发出的提示词在 Claude Code 中运行，与你亲自在电脑上输入完全一样。

## 通知

通知由电脑直接发往浏览器的推送服务，无需经过中继。除非你开启详情，否则锁屏上只会显示通用文字。

## 手机遗失

开启应用锁后，离开 Afar 5 分钟，再次打开时就需要使用面容 ID、指纹或密码解锁。你可以随时在电脑的 `/afar` 面板中移除手机。连续 30 天未使用的设备会自动移除。

## Afar 会下载什么

安装插件时，Claude Code 和安装任何插件一样从 GitHub 获取本仓库，不会从其他地方下载任何内容。其中的 `hooks/register.js` 由 `plugin/src` 构建，两者不一致时 CI 会失败。之后 Afar 只会下载以下内容，每项都是固定版本：

| 内容 | 何时 | 如何校验 |
| --- | --- | --- |
| afar-core，用于 Chrome 和本机 relay 的辅助程序 | Afar 第一次需要时 | 来自本仓库的 `core-v0.1.0` 发布。每个构建的 SHA-256 都固定在插件里（`plugin/src/browser/core-release.ts`），首次运行前和每次启动时都会校验，不匹配的文件绝不会运行 |
| afar-net，Afar 内置的 Tailscale 节点 | 只在你为无服务器 relay 选择它时 | 同一发布，有单独固定的 SHA-256 |
| Wrangler 4.164.0 | 只在你把自己的 relay 部署到 Cloudflare 时 | 就是这个版本，通过 `npx --ignore-scripts` 运行，不会执行任何包的安装脚本 |

Afar 不会自行安装 Tailscale、Node 或 Claude Code。缺少时，它只显示厂商官方的安装命令（例如 Linux 上 Tailscale 的脚本），由你决定是否运行。

## 延伸阅读

- [SECURITY.md](../../SECURITY.md)：详细了解各组件能看到什么，以及如何私下报告漏洞。
- [PRIVACY.md](../../PRIVACY.md)：隐私政策，涵盖 Chrome 扩展和辅助程序。
- [架构：威胁模型](../dev/architecture.md#threat-model)。
