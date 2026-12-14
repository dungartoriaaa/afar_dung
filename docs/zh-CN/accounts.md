# 在一台电脑上使用多个 Claude Code 账号

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · **简体中文** · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

可以在同一台电脑上保留工作和个人等多个 Claude Code 账号，任选其一打开会话。每个账号都有独立的配置文件夹，登录状态和设置各自保存。

## 命令

| 在 Claude Code 中输入 | 作用 |
| --- | --- |
| `/afar account` | 列出各账号的名称、邮箱和组织，并标出当前账号 |
| `/afar account add Personal` | 添加账号并使用新配置打开终端，在其中用 `/login` 登录 |
| `/afar account Personal` | 把当前对话移到该账号：它在本项目的新终端中继续，那边运行后当前会话结束。尚未登录的账号会先打开终端，供你用 `/login` 登录 |
| `/afar sessions` | 列出其他账号的对话，供你选一条带到当前账号 |

`/afar` 面板中有账号标签页。也可以直接说：“用我的个人账号打开这个项目。”

## 移交会话

`/afar sessions` 会列出其他账号的对话。选中一条后，可以选择：

- **Copy**（复制）：原对话保留在原处。
- **Move**（移动）：验证副本无误后再移除原对话，并保留备份。

从组织账号移出对话前，Afar 会先请你确认。之后即可在当前账号下继续对话。

在手机的会话选项中点**在其他账号上继续**，效果相同。电脑会在项目中打开新的终端，并在其中恢复对话。

## Claude Desktop

Claude Desktop 同一时间只保存一个登录，存放在它的数据文件夹里。在 Claude Desktop 会话中，账号标签页列出的是 Claude Desktop 自己的账号：

- **Switch**：Claude Desktop 关闭后以另一个账号重新打开，当前对话在那里重新打开。
- **Add account**：Claude Desktop 以未登录状态重新打开，供你登录新账号。原来的账号会保留。

Afar 会把当前账号的数据文件夹以它的名字另存，再把另一个账号的文件夹放到原位。不会删除任何内容，Afar 也不会打开这些文件夹里的登录信息。已经放在 Claude Desktop 文件夹旁边的文件夹（例如你自己的脚本留下的）也会列出。

一个小窗口会显示每一步。它等你退出 Claude Desktop（Windows 上右键单击时钟旁的 Claude 图标并选择 Quit；macOS 上由 Afar 请求它退出），然后重命名这两个文件夹并重新打开 Claude Desktop。之后在该窗口按 Enter 可以回到原来的账号。

如果终端里的 Claude Code 已登录 Claude 账号，对话会自动重新打开。否则请在 Claude Desktop 中开始一个会话，输入 `/resume` 并选择它。如果该账号以前在 Claude Desktop 中用过 Code，对话也会显示在它的侧边栏中。

在 Linux 上，Claude Desktop 可能把登录信息存放在系统密钥环（GNOME Keyring 或 KDE Wallet）而不是文件夹里，这时切换后可能仍是同一个账号。

## Afar 如何处理账号信息

Afar 从不读取、复制或发送你的 Claude 凭据。每个账号都在自己的配置文件夹中，通过 Claude Code 的 `/login` 登录。详见[隐私与安全](privacy-security.md)。

开发者可参阅[环境与账号](../dev/environments.md)。
