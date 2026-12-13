# 故障排查

<sub>[English](../troubleshooting.md) · [Tiếng Việt](../vi/troubleshooting.md) · **简体中文** · [日本語](../ja/troubleshooting.md) · [한국어](../ko/troubleshooting.md) · [Español](../es/troubleshooting.md) · [Português (Brasil)](../pt-BR/troubleshooting.md) · [Deutsch](../de/troubleshooting.md) · [Français](../fr/troubleshooting.md)</sub>

先在 Claude Code 中输入 `/afar doctor`。它会检查插件、辅助进程和中继，并针对发现的问题给出修复方法。

## 安装与配对

| 问题 | 解决方法 |
| --- | --- |
| `Unknown command: /afar` | 会话启动时还没安装 Afar。输入 `/reload-plugins`，或打开新会话。仍找不到命令？运行 `claude plugin list`，确认列表中有 `afar@afar`。 |
| Afar 提示 Claude Code 版本过低 | 运行 `claude update`，将 Claude Code 更新到 2.1.287 或更高版本。控制 Chrome 需要 2.1.328 或更高版本。 |
| 手机相机扫过二维码后没有打开 Afar | 在手机上打开 Afar，点**扫码**。也可以输入 `/afar pair link`，然后打开链接。 |
| 6 位数字码被拒绝 | 输错三次、再次扫码或经过 3 分钟，本次配对都会结束。输入 `/afar` 获取新的二维码。 |
| 添加到主屏幕后，iPhone 应用要求重新配对 | 主屏幕应用单独保存配对。打开它，再配对一次即可。 |

## 连接

| 问题 | 解决方法 |
| --- | --- |
| 手机显示电脑离线 | 请在电脑的终端或 Claude Desktop 中打开 Claude Code。要在关闭所有窗口后仍能连接，请使用 `/afar keep-on`。 |
| 电脑处于睡眠状态 | Claude Code 也会暂停。这期间发出的消息会加密暂存，等电脑唤醒后送达。 |
| 实时文字暂停，但仍能收到审批请求 | 你已用完这台电脑在共享中继上的当天额度。该中继是供快速试用的实验性服务。用 `/afar relay` 切换到自己的中继（[中继](relays.md)）。 |
| 手机显示“已不再配对” | 电脑已移除此设备，或配对已重置。点**重新配对**，扫描新码。 |
| Claude Desktop 会话无响应 | 保持 Claude Desktop 打开。从手机发送消息会唤醒休眠的会话。如果没有唤醒，请更新 Claude Desktop。 |
| 手机一直通过中继连接，始终不显示**直连** | 当前网络不允许直连。通过中继仍可使用全部功能，详见[直连](direct-link.md)。 |
| 状态栏显示**连接较慢** | 电脑响应耗时超过 3 秒。有多个中继时，手机会自动切换到更快的路径（[中继](relays.md#同时使用多个中继)）。如果中继在本机运行，更新后请运行一次 `/afar relay update`，让中继以较高优先级运行。 |

## 通知

| 问题 | 解决方法 |
| --- | --- |
| 完全收不到通知 | 应用需要通过 https 打开才能使用通知。普通 http 中继无法发送通知。 |
| iPhone 收不到通知 | 在 iOS 16.4 或更高版本上，从主屏幕打开已添加的 Afar，并在应用设置中允许通知。Safari 标签页无法接收通知。 |
| 使用电脑时收不到通知 | 你正在操作电脑时，Afar 不会再通知手机。这是正常行为。 |

## 中继

| 问题 | 解决方法 |
| --- | --- |
| `No Afar relay answers at ...` | 电脑无法连接该地址。使用 `curl <address>/v1/info` 检查。 |
| 中继再次要求输入密钥 | 中继拒绝了 Afar 保存的密钥。按提示输入当前密钥，或再次运行 `/afar relay use <url>`。 |
| Tailscale Funnel 无法启动 | 登录 Tailscale，按页面提示为 tailnet 启用 HTTPS 和 Funnel（[no-server.md](no-server.md)）。 |
| 自建中继运行失败 | 请参阅[自建中继故障排查](self-hosted-relay.md#故障排查)。 |

## Chrome

| 问题 | 解决方法 |
| --- | --- |
| 扩展弹窗显示“未连接” | 再次运行 `/afar chrome connect`，确认扩展是从命令指定的文件夹加载的。 |
| Claude 使用了错误的个人资料 | 指明需要的个人资料，例如“用我的 Work 个人资料”。Claude 会切换过去，此后这台电脑会默认使用它。 |

## 仍然无法解决

提交 [issue](https://github.com/nk-batman21/afar/issues) 时，请附上 `/afar doctor` 的输出、操作系统、`claude --version` 的结果，并说明使用的是终端还是 Claude Desktop。提交前请删去私人信息。安全问题请通过 [SECURITY.md](../../SECURITY.md) 私下报告。
