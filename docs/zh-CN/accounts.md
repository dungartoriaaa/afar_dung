# 在一台电脑上使用多个 Claude Code 账号

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · **简体中文** · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

可以在同一台电脑上保留工作和个人等多个 Claude Code 账号，任选其一打开会话。每个账号都有独立的配置文件夹，登录状态和设置各自保存。

## 命令

| 在 Claude Code 中输入 | 作用 |
| --- | --- |
| `/afar account` | 列出各账号的名称、邮箱和组织，并标出当前账号 |
| `/afar account add Personal` | 添加账号并使用新配置打开终端，在其中用 `/login` 登录 |
| `/afar account Personal` | 以该账号在当前项目中打开新的终端，现有会话继续运行 |
| `/afar sessions` | 列出其他账号的对话，供你选一条带到当前账号 |

`/afar` 面板中有账号标签页。也可以直接说：“用我的个人账号打开这个项目。”

## 移交会话

`/afar sessions` 会列出其他账号的对话。选中一条后，可以选择：

- **Copy**（复制）：原对话保留在原处。
- **Move**（移动）：验证副本无误后再移除原对话，并保留备份。

从组织账号移出对话前，Afar 会先请你确认。之后即可在当前账号下继续对话。

在手机的会话选项中点**在其他账号上继续**，效果相同。电脑会在项目中打开新的终端，并在其中恢复对话。

## Afar 如何处理账号信息

Afar 从不读取、复制或发送你的 Claude 凭据。每个账号都在自己的配置文件夹中，通过 Claude Code 的 `/login` 登录。详见[隐私与安全](privacy-security.md)。

开发者可参阅[环境与账号](../dev/environments.md)。
