# 更新

<sub>[English](../updating.md) · [Tiếng Việt](../vi/updating.md) · **简体中文** · [日本語](../ja/updating.md) · [한국어](../ko/updating.md) · [Español](../es/updating.md) · [Português (Brasil)](../pt-BR/updating.md) · [Deutsch](../de/updating.md) · [Français](../fr/updating.md)</sub>

## 新版本提醒

Afar 每天检查一次新版本。有更新时，电脑和手机应用都会提醒你。

## 如何更新

以下方式任选一种：

- 在 Claude Code 中输入 `/afar update`。
- 在手机应用中点**更新**。
- 对 Claude 说“更新 Afar”。

随后 Afar 会：

1. 更新插件。
2. 等各个已打开的会话空闲时再重新加载，以免打断正在进行的对话。
3. 更新辅助程序（`afar-core`）。如果中继也运行在这台电脑上，还会一并更新中继。

## Chrome 扩展

Afar Browser Link 通过开发者模式加载，因此 Chrome 不会自动更新它。Afar 更新后，下一个 Claude Code 会话会把新版本写入扩展原来的文件夹，并让扩展重新加载。如果 Claude 提示扩展版本太旧，无法自行重新加载，请在该个人资料中打开 `chrome://extensions`，点击一次 **Afar Browser Link** 的重新加载箭头。

## 更新后保留什么

配对、会话和设置都会保留。已配对的手机会自动重连，无需重新扫码。

## 本次更新后，在运行中继的电脑上再做一步

如果中继运行在这台电脑上（Tailscale Funnel，[无需服务器](no-server.md)），更新后请在电脑上输入一次 `/afar relay update`。中继会按新的优先级重启：Windows 使用“高于正常”，macOS 使用标准优先级的启动代理。这样即使电脑繁忙，手机也能保持连接。已打开的手机应用会在几秒内自动重连。如果提示中继已在运行当前版本，请从 `/afar relay` 重新设置中继，以应用新的优先级。此操作只能由你在电脑上执行，手机、插件和 Claude 都无法代办。

## 更新自己服务器上的中继

只有与插件运行在同一台电脑上的中继会随插件一起更新。如果中继在独立服务器上，请在服务器上下载新版 `afar-core` 并重启（[自建中继](self-hosted-relay.md#1-获取-afar-core)），或重新运行 systemd 脚本（[团队中继](deploy.md#在自己的服务器上运行团队中继)）。脚本只替换有变化的文件，并保留密钥和房间。

## 看不到更新时

- 运行 `/afar doctor`，查看已安装的版本和过期的组件。
- 更新时已打开的会话可能还在使用旧版本。在该会话中输入 `/reload-plugins` 或打开新会话即可。
