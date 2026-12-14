# 无需服务器，在自己的电脑上运行中继

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · **简体中文** · [日本語](../ja/no-server.md) · [한국어](../ko/no-server.md) · [Español](../es/no-server.md) · [Português (Brasil)](../pt-BR/no-server.md) · [Deutsch](../de/no-server.md) · [Français](../fr/no-server.md)</sub>

如果打算长期使用 Afar，可以让自己的电脑充当中继。这样无需依赖 Afar 的服务器或 Cloudflare 账号，也无需自备服务器或在手机上安装任何东西。你只需要一个免费 Tailscale 账号并在电脑上使用 Tailscale。花几分钟设置一次，以后每次登录都会自动启动。

`afar-core relay serve` 在后台的 `127.0.0.1:8788` 上运行，提供与 Afar 共享中继相同的 API（[core/README.md](../../core/README.md#home-relay)）。[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) 为它分配固定的公共地址 `https://<machine>.<tailnet>.ts.net` 和有效证书，手机应用从任何地方都能像访问普通 https 网站一样连接它。随后 Afar 会将已配对的手机迁移过来，无需重新扫码。消息与其他中继一样始终采用端到端加密。不使用辅助进程的套接字时，这也是最快的方式：Afar 在 `127.0.0.1` 上从本地中继读取消息，轮询请求会一直等到手机消息到达。发送也经过本地地址，无需等待定时器，流量也不用经过 Funnel 再折返。

你需要准备：

- 免费的 [Tailscale 账号](https://login.tailscale.com/start)，以及这台电脑上的 Tailscale。手机上无需 Tailscale 应用或 VPN。
- 保持电脑开机且处于唤醒状态。无论选择哪种中继，会话都在电脑上运行。
- 已安装 Afar 的 Claude Code（[入门指南](getting-started.md#1-安装)）。

没有安装 Tailscale 应用？Afar 可以通过内置的 Tailscale 节点对外提供中继。只需在浏览器中登录一次，无需安装其他程序。如果电脑上没有该应用，选择 **On this computer, no server** 就会使用内置节点。详见 [no-server-embedded.md](../dev/no-server-embedded.md)。

## 手动设置

### 1. 安装 Tailscale（一条命令）

| 操作系统 | 命令 | 安装后登录 |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e`（[Windows 上的 Tailscale](https://tailscale.com/kb/1022/install-windows)） | 点击任务栏上的 Tailscale 图标，选择 **Log in**，在浏览器中登录 |
| macOS | `brew install tailscale && sudo brew services start tailscale`（[Tailscale 的 Homebrew 安装方式](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)） | 运行 `sudo tailscale up --operator=$USER`，在打开的浏览器中登录 |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh`（[Linux 上的 Tailscale](https://tailscale.com/kb/1031/install-linux)） | 运行 `sudo tailscale up --operator=$USER`，在打开的浏览器中登录 |

在 Mac 上，根据 Tailscale 的[版本对照表](https://tailscale.com/kb/1065/macos-variants)，支持 Funnel 的是通过 Homebrew 安装的开源 `tailscaled`。App Store 版和独立应用没有列为支持。Tailscale 表示开源版本经过的测试较少。如果你已有 Tailscale 应用且 Funnel 可用，Afar 会直接使用。`--operator=$USER` 让当前用户无需 `sudo` 即可公开端口（[CLI 参考](https://tailscale.com/kb/1080/cli)）。

### 2. 让 Afar 完成其余设置

在 Claude Code 中输入 `/afar relay`，然后选择 **On this computer, no server (Tailscale Funnel)**。也可以在 `/afar` 面板的 Relay 一行点 **Make it unlimited**（已经使用自己的中继时点 **Change**），或让 Claude 在这台电脑上运行 Afar 中继。还没配对手机？第一次打开 `/afar` 时，面板会在显示二维码前询问连接方式。选择同一项即表示同意；在支持的环境中这是推荐选项。如果是从 `/afar relay` 进入，只需确认一次。接下来 Afar 会：

1. 检查 Tailscale 是否已登录，并读取这台电脑的地址。如果 Tailscale 未安装、未登录或未运行，Afar 会显示当前需要做的那一步（安装，或从 Tailscale 图标登录、连接）。Tailscale 连上后会自动继续。
2. 将辅助程序复制到私有文件夹，在其中启动中继，并设置自动启动。Windows 使用计划任务，独立于 Claude Desktop，关闭 Claude Code 后仍会运行。macOS 使用 LaunchAgent。Linux 使用启用了 lingering 的 systemd 用户服务，因此开机时即会启动，无需有人登录。
3. 运行 `tailscale funnel --bg 8788`，重启后仍保持开启。
4. 等到公共地址可以响应，再将手机迁移过去。手机下次打开 Afar 时就会切换。

### 3. 首次使用时批准 Funnel

首次使用时，Tailscale 可能会生成一个为 tailnet 启用 Funnel 的链接。打开 Afar 显示的链接并批准即可。这也是你唯一需要在 Tailscale 管理控制台确认的操作，同时会启用 tailnet 的 HTTPS 证书。Afar 每隔几秒检查一次，Funnel 开启后会自动继续。生成新证书可能需要一分钟。

如果是在首次打开 `/afar` 时选择此方式，中继一有响应就会显示二维码，手机会直接通过它配对。如果先用 `/afar relay` 设置了中继，现在输入 `/afar` 并扫码即可直接通过自己的中继配对。

## 让 AI 助手设置

将以下内容粘贴到 Claude Code，或 Codex、Cursor 等能运行 shell 命令的助手中。它会指出哪些步骤需要你亲自动手。

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

需要你亲自做的步骤包括登录 Tailscale、首次批准 Funnel、同意 Afar 的询问，以及在还没有配对手机时扫描二维码。

## 更新

中继服务从自己的文件夹运行 `afar-core` 的副本。使用内置节点时，也从这里运行 `afar-net` 的副本，因此下载新版本不会与正在运行的程序冲突。Afar 更新后，第一个启动的 Claude Code 会话会将每个副本与 Afar 当前使用的程序进行比较（Afar 指定的发行版本，或 `AFAR_CORE_BIN`、`AFAR_NET_BIN` 指定的程序）。如果有差异，它会替换副本并重启服务，保留 `data` 内的房间数据，并在会话记录中显示“Updated the relay on this computer to afar-core <version>.”。在 `/afar doctor` 的 **Relay update** 一行可看到最近一次更新。整个过程在后台运行，不会阻塞会话中的回复。热重载 Afar 不会触发这项更新。

- **同一时间只由一个会话更新。** 多个会话同时启动时，其中一个会在 Afar 存储中取得租约，并在等待期间续租。如果它在更新中途退出，其他会话会在五分钟后接手。
- **每个程序只尝试一次。** 副本替换失败时，服务会使用原副本重新启动。直到源程序发生变化（下次更新或在 `AFAR_CORE_BIN` 路径重新构建），Afar 才会再次尝试。也可以用 `/afar relay` 立即重新设置。
- **等到不会打断工作时再重启。** 重启只会让已打开的手机应用花几秒重连，不会中断电脑上的工作。Afar 会等到没有会话正在进行主轮次（向手机流式发送内容），且没有待处理的决定或问题。后台助手和后台命令不影响更新。如果 30 分钟内一直没有这样的时机，则在下一次没有待处理的决定或问题时更新。手机会先显示“Afar 正在更新你电脑上的中继，几秒后恢复”，然后 Afar 停止中继、复制新程序并启动它。在 Windows 上，旧程序停止后可能还要几秒才会释放文件，期间 Afar 会重试。如果会话先结束，之后启动的会话会接手。
- **在本机立即更新。** 如果新版中继正在等待，`/afar doctor` 的 **Relay update** 一行会说明。你可以在本机输入 `/afar relay update` 跳过等待，立即更新。仍然是同一时间只由一个会话执行，上次失败的程序也会重试。手机、插件和 Claude 无法执行该命令。更新到提高中继优先级的版本后请运行一次，让中继按新优先级重启：Windows 使用“高于正常”，macOS 使用标准优先级的启动代理（[更新](updating.md#本次更新后在运行中继的电脑上再做一步)）。
- **短暂断开后检查。** Afar 会检查中继的本机端口和公共地址。如果约一分钟内恢复，会显示一行结果；否则会先说明手机正在重连，连接恢复后再显示一行。如果四分钟后仍未恢复，会显示原因及修复方法，也可以在 `/afar doctor` 中查看。
- **Afar 不负责校验的程序。** `AFAR_CORE_BIN` 或 `AFAR_NET_BIN` 指定的程序，只有位于设置时批准的同一路径，才会直接运行。在该路径重新构建无需再次同意，因为修改文件本身已经需要取得该账号的权限（每个副本的 SHA-256 都会记录，供参考）。如果换了路径，Afar 会在电脑上询问一次，手机能看到但不能回答。若你拒绝，或当前是在无人应答的后台常驻进程中，中继会保留原副本，并在 `/afar doctor` 中说明原因。
- **只更新 Afar 自己管理的服务。** 只有中继由 Afar 在本机设置，且服务文件仍位于原位置，才会执行更新。Docker 中的中继不受影响。

## 使用自己的域名，从电脑加载手机应用

中继在本机运行时，手机应用也可以从自己的地址加载。二维码打开 `https://<machine>.<tailnet>.ts.net/`，由运行中继的同一个辅助程序提供服务，因此无需依赖 Afar 托管的应用，也无需另行开启此功能。

1. 按上文设置中继。如果已经在运行，直接进行下一步。
2. 输入 `/afar`。如果屏幕上已有二维码，选择 **New code**。二维码下方会显示“The app now loads from your own address: `<machine>.<tailnet>.ts.net`”。
3. 用手机相机扫码，照常配对。在 iPhone 上，请从该地址将 Afar 添加到主屏幕（点“分享”，再点“添加到主屏幕”），以便接收通知。

之前从 Afar 托管应用配对的手机会自动迁移，并可照常使用。也可以改为从自己的地址安装 Afar：在手机上打开该地址，添加到主屏幕，用新码配对，然后在 `/afar` 的 Devices 中移除旧记录。

故障排查：

- **二维码仍打开 `afar-app.afarhq.workers.dev`。** 运行中继的辅助程序早于本次更改。打开新的 Claude Code 会话，让 Afar 自动更新本机中继（见上文“更新”），或用 `/afar relay` 重新设置。如果设置了 `AFAR_APP_ORIGIN`，该值也会优先使用。
- **页面能打开，但提示无法连接中继。** 从外部检查地址是否响应：`curl https://<machine>.<tailnet>.ts.net/v1/info` 应显示 `"app"`。如果 Funnel 已关闭，`/afar relay` 会显示启用链接。
- **刚设置完出现空白页或证书警告。** 创建新的 Funnel 证书可能需要一分钟，稍后重新加载。
- **之后切换到其他中继。** 只要本机仍通过该地址提供服务，从这里安装的手机应用就能继续使用。关闭本机中继后，手机会使用已保存的副本，直到从新地址重新配对才会再次获得更新。

## 使用限制

- **电脑必须开机并保持唤醒。** 无论使用哪种中继，睡眠中的电脑都无法运行会话或响应手机。待处理的决定会留在电脑上，直到它唤醒。
- **Funnel 的使用条款。** 所有 Tailscale 套餐都提供 Funnel，包括供非商业用途使用的免费 Personal 套餐（[价格](https://tailscale.com/pricing)）。Funnel 流量有不可调整的带宽限制（[Funnel](https://tailscale.com/kb/1223/funnel)），Tailscale 未公布具体数值。Afar 传输的是加密文本，实时查看一小时通常只需几 MB。Funnel 仅支持 TLS，端口限 443、8443 或 10000。
- **团队使用。** Tailscale 免费套餐供个人使用。团队或公司需要付费 Tailscale 套餐，或改用自己的 Cloudflare 账号或服务器运行中继（[deploy.md](deploy.md#自建中继)）。
- **地址是公开的。** Funnel 证书会使 `<machine>.<tailnet>.ts.net` 出现在公开的证书透明度日志中（[Tailscale 中的 HTTPS](https://tailscale.com/kb/1153/enabling-https)）。中继只保存密文和令牌哈希。只有本机程序能读取中继数据文件夹中的密钥并创建房间，经过 Funnel 或其他前端的请求无法读取该密钥。因此，陌生人即使发现地址也不能在中继中存储数据。
- **每台电脑一个中继。** 它只为与本机配对的手机服务。你的其他电脑各自运行中继。
- **不提供 TURN。** 本机中继不发放 TURN 凭据，通信与使用共享中继时一样经由中继传输。

## 关闭中继

输入 `/afar relay off`，或让 Claude 关闭这台电脑上的 Afar 中继（`net_setup` 工具，参数 `way: "off"`，会先询问你）。只要手机仍在使用此中继，Afar 就会拒绝关闭。否则，它会移除中继和 Afar 内置 Tailscale 节点的登录启动项，停止两者，只撤下 Afar 创建的 Funnel 映射，并询问是否让内置节点退出 Tailscale。房间数据会留在 `~/.claude/afar-relay/data`，直到你删除该文件夹。

将手机迁到其他中继时（在 `/afar relay` 中选择 **Go back to the shared relay**、使用 `/afar relay reset`，或选择其他中继），本机中继会自动关闭。如果没有手机需要接收迁移通知，会立即关闭；否则会等到每部手机打开 Afar 并完成切换，最多等 7 天。届时仍未打开的手机需要重新配对。`/afar relay off` 不会等待。

如需手动关闭，请先让手机切换到其他中继。下文 `dir` 指 Claude Code 配置文件夹下的 `afar-relay`；未设置 `CLAUDE_CONFIG_DIR` 时，配置文件夹为 `~/.claude`。

**Windows（PowerShell）。** 停止任务后，由它启动的程序仍在运行，因此还需要结束相关进程：

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS。** 只执行 `launchctl bootout` 会留下 LaunchAgent 文件，下次登录时中继还会启动：

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux（systemd 用户单元）：**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

如果原先未启用 lingering，中继设置过程会将它开启（`loginctl enable-linger`），以便注销后服务仍能运行。如果之前未启用，且其他服务不需要它，可用 `loginctl disable-linger "$USER"` 关闭。Afar 自己的后台常驻功能（`afar-host.service`）也需要它。

**使用 Tailscale 应用时的 Funnel。** 运行 `tailscale serve status`，可以看到 Afar 的映射：从 `https://<machine>.<tailnet>.ts.net` 代理到 `http://127.0.0.1:8788`。请只删除这一条，即撤销 Afar 执行的 `tailscale funnel --bg 8788`：

```sh
tailscale funnel --https=443 off
```

不要运行 `tailscale funnel reset`，它会清除这台电脑上所有其他 Serve 和 Funnel 设置（[CLI](https://tailscale.com/kb/1311/tailscale-funnel)）。内置节点无需清除映射，停止节点即会关闭其 Funnel。

**让内置节点退出登录**（可选，下次设置时需重新登录）：完成前面的步骤后，在中继文件夹运行 `afar-net logout --state <dir>/net`，详见 [no-server-embedded.md](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell)。如果节点仍在运行，此命令会拒绝执行。
