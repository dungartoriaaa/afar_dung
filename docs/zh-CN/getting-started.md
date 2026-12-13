# 入门指南

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · **简体中文** · [日本語](../ja/getting-started.md) · [한국어](../ko/getting-started.md) · [Español](../es/getting-started.md) · [Português (Brasil)](../pt-BR/getting-started.md) · [Deutsch](../de/getting-started.md) · [Français](../fr/getting-started.md)</sub>

Afar 让你通过手机、平板或桌面浏览器查看和控制电脑上的 Claude Code 会话。按下面的步骤，几分钟就能完成安装并配对第一部手机。

## 准备工作

- 终端或 Claude Desktop 中的 Claude Code 2.1.287 或更高版本（`claude --version`）。Claude Desktop 自带的版本已满足要求。
- 运行 Windows、macOS 或 Linux 的电脑。
- 能用相机扫码的手机，或能打开配对链接的浏览器。

## 1. 安装

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

安装前已经打开的会话尚未加载 Afar。在这些会话中输入 `/reload-plugins`，或打开新会话。

也可以直接对 Claude 说：“从 nk-batman21/afar 安装 Afar 插件。”如果你使用 Codex、Cursor 或普通 shell，请参阅[让 AI 助手设置 Afar](agents.md)。

## 2. 选择手机连接这台电脑的方式

输入 `/afar`。首次打开时，Afar 面板会询问手机应如何连接这台电脑。第一项是推荐方式，按 **Enter** 即可选用。

| 面板中的选项 | 选择后的操作 |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)**（使用本机，无需服务器） | 环境支持时推荐此方式。按提示登录一次 Tailscale，其余交给 Afar（[指南](no-server.md)）。 |
| **Your own free Cloudflare relay (about 2 minutes)**（自己的免费 Cloudflare 中继，约两分钟） | 在浏览器中登录 Cloudflare，Afar 会将中继部署到你的账号，并设置访问密钥，只有你的电脑能使用它。本机尚未配置 Tailscale 时，推荐此选项。 |
| **Your own server (an https address)**（自己的服务器，使用 HTTPS 地址） | 输入自己运行的中继地址和访问密钥（[自建中继](self-hosted-relay.md)）。 |
| **Afar's shared relay (experimental)**（Afar 共享中继，实验性） | 适合快速试用，无需设置即可连接。所有人共用，速度可能较慢，也可能暂时无法使用。 |

之后可以通过 `/afar relay` 更换中继，已配对的手机会自动切换。详见[中继](relays.md)。

## 3. 配对

1. 用手机相机扫描面板上的二维码。如果手机上已打开 Afar，可直接点**扫码**。
2. 手机上会显示一个 6 位数字码。在电脑面板里输入这个码。
3. 按需启用应用锁和通知。随后手机会列出这台电脑上的会话。

只需配对一次。重启或更新后，配对仍然有效。

### iPhone

在 Safari 中点“分享”，再点**添加到主屏幕**。从主屏幕打开 Afar 并重新配对一次，主屏幕应用会单独保存配对。iPhone 通知需要主屏幕应用和 iOS 16.4 或更高版本。

### 桌面浏览器

输入 `/afar pair link`。Afar 会显示一个一次性链接。在 10 分钟内第一个打开它的浏览器将自动配对，无需输入数字码。在宽屏上会显示会话侧边栏和文件面板（[桌面布局](phone-app.md#在桌面浏览器上使用)）。

## 4. 试一试

- 在 Claude Code 中开始一项任务，用手机查看进度。
- 请 Claude 运行一条命令，在手机上批准。
- 从手机主屏幕新建会话。
- 锁定电脑屏幕，继续在手机上操作。

如果使用 Claude Desktop，请保持应用打开。即使其中的会话已休眠，从手机发送消息也能将它唤醒。

## 关闭窗口后仍可连接电脑

只要电脑上开着 Claude Code，手机就能连接。若希望关闭所有 Claude Code 窗口后仍可连接，在配对后 Afar 询问时选择 **Turn on**，或之后输入 `/afar keep-on`。它会为当前用户添加登录项，无需管理员权限。登录时该项会在后台启动 Claude Code，但不会发起对话或调用模型。输入 `/afar keep-off` 可移除登录项。电脑睡眠时，Claude Code 也会暂停。

## 遇到问题

输入 `/afar doctor`，检查插件、辅助进程和中继，并查看修复方法。常见问题见[故障排查](troubleshooting.md)。

## 卸载

1. 如果启用了 `/afar keep-on`，请先输入 `/afar keep-off`。
2. 运行 `claude plugin uninstall afar@afar`，然后运行 `claude plugin marketplace remove afar`。
3. 删除 Afar 数据文件夹 `~/.claude/plugins/data/afar-afar`，即可清除配对和设置。
