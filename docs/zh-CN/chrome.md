# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · **简体中文** · [日本語](../ja/chrome.md) · [한국어](../ko/chrome.md) · [Español](../es/chrome.md) · [Português (Brasil)](../pt-BR/chrome.md) · [Deutsch](../de/chrome.md) · [Français](../fr/chrome.md)</sub>

Claude Code 可以使用电脑上的 Chrome，沿用你选择的个人资料和网站登录状态。它可以阅读已打开的标签页，点击完成一系列操作，填写表单，截图，或检查页面的控制台错误和网络请求。你可以在电脑或手机上提出要求，会话中会显示每一步操作和截图。

需要终端或 Claude Desktop 中的 Claude Code 2.1.328 或更高版本。

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="左侧 Chrome 的蓝色标签页组 Check pricing 中有 Claude 的两个标签页。当前打开价格页，Afar Browser Link 弹窗显示已连接。右侧 Afar 中的同一 Claude Code 会话列出所选个人资料、打开的页面、点击 Yearly 的操作和两张截图。">
</picture>

## 界面一览

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="手机上的会话显示，Claude 选择了 Work 个人资料，打开 example.com/pricing 并截图，点击 Yearly 后再次截图。"></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="Afar Browser Link 弹窗显示已连接，当前标签页在 Claude 的标签页组中。下方按会话列出标签页组，并提供完整的 DevTools 权限、谨慎模式和在此浏览器中停止 Claude。"></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="在自己打开的标签页上，通过弹窗选择 Fix checkout flow 会话，然后点击让 Claude 使用此标签页。"></td>
</tr>
<tr>
<td valign="top"><b>会话中的每一步。</b>电脑和手机都能看到 Claude 选择的个人资料、访问的页面、点击、表单操作和截图。</td>
<td valign="top"><b>扩展弹窗。</b>查看每个会话的标签页组，设置完整的 DevTools 权限和谨慎模式，或一键停止 Claude 在此浏览器中的操作。</td>
<td valign="top"><b>移交标签页。</b>在已打开的标签页中选择会话，点击一次即可将标签页加入该会话的组。</td>
</tr>
</table>

## 为每个 Chrome 个人资料设置一次

1. 对 Claude 说“连接我的 Chrome”，或输入 `/afar chrome connect`。这两种方式都无需另行确认。Afar 会下载辅助程序，对照预设的 SHA-256 校验，并显示 Afar Browser Link 扩展所在的文件夹：
   - Windows：`%LOCALAPPDATA%\Afar\extension`
   - macOS：`~/Library/Application Support/Afar/extension`
   - Linux：`~/.local/state/afar/extension`
2. 在要交给 Claude 的 Chrome 个人资料中打开 `chrome://extensions`，启用**开发者模式**。
3. 点击**加载已解压的扩展程序**，选择上述文件夹。
4. 试着说“打开 example.com，读一下网页标题”，或“为什么我在 localhost:3000 的标签页是空白的？”

## Afar 更新时

Chrome 不会自动更新通过开发者模式加载的扩展，因此这一步由 Afar 完成。Afar 更新后，下一个 Claude Code 会话会把新版本写入扩展原来的文件夹，并让扩展重新加载。你无需手动操作。如果 Claude 提示扩展版本太旧，无法自行重新加载，请在该个人资料中打开 `chrome://extensions`，点击一次 **Afar Browser Link** 的重新加载箭头。

## Claude 会使用哪个个人资料

Claude 不会询问，而是按顺序选择：你点名的个人资料（如“用我的 Work 个人资料”）、这台电脑保存的默认个人资料、最近切到其标签页的已连接个人资料，最后才是最近连接的个人资料。连接多个时，Claude 会告诉你使用了哪个以及如何切换。你点名的个人资料会成为这台电脑以后各会话的默认选择。同一会话也可以访问多个已连接个人资料的标签页，例如在一个资料中阅读，在另一个中填写表单。

## 你可以控制哪些操作

- **默认由 Claude 判断。** Afar 不会另行提问。如果 Claude 要执行你未要求且无法撤销的操作，例如发送、支付或删除，它会先向你确认。
- **谨慎模式**按 Chrome 个人资料单独设置，默认关闭。只能在电脑上通过 `/afar chrome careful on`、控制面板或扩展弹窗开启。开启后，Claude 打开新网站，或点击发送、删除、提交等按钮前，Afar 都会询问，并提供**始终允许**选项。支付或更改账号安全设置前则每次都要确认。
- **密码和验证码。** Afar 要求 Claude 只指出密码、一次性验证码和银行卡号的输入栏，留给你或密码管理器填写。在谨慎模式下，Afar 自身也会拒绝填写这些栏位。
- **你的标签页仍由你控制。** Claude 的标签页在会话结束前一直待在自己的组中。除非你要求，否则它不会关闭你的标签页，也不会移动它们。如果你在 Claude 正在使用的标签页中输入内容，它会暂停，直到你从扩展中将标签页交还给它。
- **调试工具**（控制台、网络、页面脚本）需要完整的 DevTools 权限。可在扩展弹窗中关闭该开关。
- **你的权限规则仍然有效。** Claude Code 设置中的拒绝规则（如 `permissions.deny` 中的 `mcp__afar__browser_eval`）会禁止相应工具。要求询问的规则仍会在电脑上询问。
- **仅限本机。** Claude 只能连接这台电脑上的 Chrome，全程无需云端桥接。

## 命令

| 命令 | 作用 |
| --- | --- |
| `/afar chrome connect` | 设置辅助程序与扩展，或重新连接 |
| `/afar chrome status` | 查看已连接的个人资料、谨慎模式及始终允许的操作 |
| `/afar chrome careful on` / `off` | 为个人资料开启或关闭谨慎模式 |
| `/afar chrome stop` | 断开连接，与扩展中的停止按钮作用相同 |
| `/afar chrome forget <site>` / `all` | 移除谨慎模式中的一项或全部“始终允许”记录 |

实现细节见 [Chrome 连接](../dev/chrome-link.md)和[架构](../dev/architecture.md#local-chrome-control)。
