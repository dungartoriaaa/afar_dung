# Afar 文档

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · **简体中文** · [日本語](../ja/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [Français](../fr/README.md)</sub>

第一次使用？从[入门指南](getting-started.md)开始。其他指南可按需查阅。

## 使用指南

| 指南 | 你可以了解 |
| --- | --- |
| [入门指南](getting-started.md) | 安装 Afar，与第一部手机或浏览器配对，以及卸载 |
| [手机应用](phone-app.md) | 查看各个界面，包括会话、审批、提示词与文件、新建会话和桌面布局 |
| [中继](relays.md) | 选择手机连接电脑的方式，切换中继，了解使用限制 |
| [在本机运行中继（Tailscale Funnel）](no-server.md) | 无需服务器即可运行推荐的中继 |
| [自建中继](self-hosted-relay.md) | 在自己的 Linux 服务器上逐步配置 `afar-core relay serve` |
| [使用 Cloudflare 或 Docker 自建中继](deploy.md#自建中继) | 将中继部署到自己的 Cloudflare 账号，或运行 Docker 镜像 |
| [在公司内网中使用](private-network.md) | 通过普通 http 连接私有地址上的中继 |
| [直连](direct-link.md) | 了解手机何时绕过中继，以及如何关闭直连 |
| [Chrome](chrome.md) | 让 Claude 使用你自己的 Chrome 个人资料 |
| [账号](accounts.md) | 使用多个 Claude Code 账号，并将会话移交给另一个账号 |
| [通过 SSH 使用服务器](server.md) | 在无图形界面的 Linux 服务器上运行 Claude Code，通过手机或浏览器使用 |
| [让 AI 助手设置 Afar](agents.md) | 让 Claude、Codex 或其他助手安装并配置 Afar |
| [更新](updating.md) | 获取新版本，了解哪些数据会保留 |
| [常见问题](faq.md) | 查找手机审批和通知、关闭窗口后继续运行会话、Chrome 个人资料及多账号使用等问题的答案 |
| [故障排查](troubleshooting.md) | 解决常见问题 |
| [隐私与安全](privacy-security.md) | 了解哪些内容会加密、中继能看到什么、已配对的手机可以做什么 |

安全漏洞报告方式见 [SECURITY.md](../../SECURITY.md)，隐私政策见 [PRIVACY.md](../../PRIVACY.md)。

## 开发者文档

下表中 `dev/` 目录下的文档均为英文。

| 页面 | 内容 |
| --- | --- |
| [开发者概览](../dev/README.md) | 仓库结构与入门指引 |
| [架构](../dev/architecture.md) | mod、辅助进程、中继、手机应用、流式传输和威胁模型 |
| [协议](../dev/architecture.md#protocol) | 房间、信箱、消息封装与消息类型，代码见 [`packages/protocol`](../../packages/protocol/README.md) |
| [中继路径](../dev/relay-paths.md) | 通过多个中继连接同一台电脑 |
| [Chrome 连接](../dev/chrome-link.md) | 辅助进程与浏览器扩展之间的通信协议 |
| [环境与账号](../dev/environments.md) | 在一台电脑上使用多个 Claude Code 环境和账号 |
| [测试](../dev/testing.md) | 所有测试套件及其运行方法 |
| [发布](../dev/releasing.md) | 版本管理、辅助程序发布、扩展与部署 |
| [部署共享中继与应用](deploy.md#维护共享中继和手机应用) | 供维护者部署托管中继和手机应用时参考 |
