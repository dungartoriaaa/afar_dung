# 在浏览器中使用服务器上的 Claude Code

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · **简体中文** · [日本語](../ja/server.md) · [한국어](../ko/server.md) · [Español](../es/server.md) · [Português (Brasil)](../pt-BR/server.md) · [Deutsch](../de/server.md) · [Français](../fr/server.md)</sub>

每个人都有自己的 Linux 服务器和 Claude 账号，在服务器上通过 Claude Code 登录。借助 Afar，你可以在浏览器或手机上使用服务器里的 Claude Code，操作方式和 Claude Desktop 类似。只有首次设置需要用终端。会话在服务器上运行，合上笔记本也能继续工作。

每个人都应在自己的服务器上使用自己的 Claude 账号，请勿共用登录信息。Afar 不会查看、保存或转发 Claude 的登录码、令牌或密码，也不会修改 Claude Code 本身。

Claude Desktop 也能通过 SSH 环境访问服务器。如果不方便安装应用，例如使用 Chromebook、受限笔记本或手机，可以通过浏览器使用 Afar，不限操作系统。笔记本进入睡眠后，会话仍在服务器上运行。

## 快速上手：通过 SSH 在 tmux 中运行

如果你已经通过 SSH 在服务器上使用 Claude Code，只需再安装 Afar 插件。请在 `tmux` 中运行 Claude Code，这样即使关闭 SSH 窗口，会话也会保留。

```sh
tmux new -s afar
claude
```

在服务器上[安装 Afar](getting-started.md)，输入 `/afar`，扫描终端显示的二维码。也可以运行 `/afar pair link`，用浏览器打开链接。关闭 SSH 窗口后，会话仍在运行，手机也能继续操作。要重新连接终端会话，运行 `tmux attach -t afar`。

如果用户只通过浏览器使用服务器，并且需要 Claude Code 在用户注销或服务器重启后继续运行，请按下面的步骤设置。

## 管理员设置

1. 创建一台 Ubuntu 22.04、Ubuntu 24.04 或 Debian 12 服务器，为使用者创建普通用户账号。不要使用 root。2 GB 内存足够同时运行几个会话。
2. 以该用户的身份通过 SSH 登录，或在你自己的账号下运行 `sudo -iu <their user>`，然后执行以下命令。

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   此地址始终指向 `main` 分支，仅适合试用。Afar 发布正式版本后，请从发行标签获取脚本，并在运行前用随该版本发布的校验和核对文件。将下面的 `<tag>` 和 `<sha256>` 替换为发行页面上的值，以确保运行的脚本与发布的文件一致。

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   如果团队有自己的中继，添加 `--relay https://relay.example.com`，详见[多台服务器共用一个中继](#多台服务器共用一个中继)。

   脚本可以放心重复运行。再次运行时，它会检查每个步骤，只补齐缺少的部分。脚本会执行以下操作。
   1. 用 apt 安装缺少的 `curl` 和 `tmux`，需要时会提示输入 sudo 密码。
   2. 通过 Anthropic 官方安装程序（`https://claude.ai/install.sh`）安装 Claude Code。
   3. 从插件市场 `nk-batman21/afar` 安装 Afar 插件。浏览器首次连接时，Afar 会获取配套的辅助程序，并对照插件指定的版本进行校验。
   4. 以 systemd 用户服务 `afar-host.service` 的形式在后台为 Afar 运行 Claude Code。`/afar keep-on` 创建的也是这个服务。脚本会启用 lingering，让服务开机自启，并在用户注销后继续运行。没有 systemd 时，脚本会立即启动后台进程，并在该用户的 crontab 中添加一条 `@reboot` 记录。
   5. 检查用户是否已登录 Claude Code。如果尚未登录，就启动 `claude`，让用户用自己的账号登录一次（见下文）。
   6. 打印一次性配对链接。
3. 将链接私信发给对应的用户，避免发到共享频道。链接在 10 分钟内有效，只能用一次。过期后，在终端运行 `sh afar-server.sh pair-link` 即可生成新链接。如果 SSH 连接没有分配终端（`ssh` 未加 `-t`），安装程序会给出提示，不会打印链接，`pair-link` 也会拒绝运行。

批量设置时，在每台服务器上以实际使用者的身份运行同一条命令即可（见下一节）。只有登录需要本人操作。

## 多台服务器共用一个中继

团队可以让所有服务器连接到团队域名下的同一个 [Afar 中继](deploy.md#自建中继)，例如 `https://relay.example.com`。设置时传入该地址。

```sh
sh afar-server.sh --relay https://relay.example.com
```

也可以用环境变量 `AFAR_RELAY_URL` 代替命令行参数。内网中继可使用明文 HTTP，例如 `--relay http://10.0.0.5:8787`。会话和配对仍然是端到端加密的，但中继访问密钥会以明文经过该网络，因此仅限在可信网络上使用。如果中继设有访问密钥（`RELAY_ACCESS_KEY`，见[访问密钥说明](deploy.md#用访问密钥限制谁能创建房间)），请一并提供。Worker 和 `afar-core relay serve` 都只在创建房间时检查密钥，即 `POST /v1/rooms` 并带上 `Authorization: Bearer <key>`。此时 `/v1/info` 会返回 `"keyRequired": true`。缺少密钥会返回 `relay-key-required`，密钥错误会返回 `relay-key-wrong`。对反复提交错误密钥的地址，中继会按小时限流。配对、手机加入房间和后续请求均使用房间自己的令牌。设置密钥前创建的房间仍可使用。因此，密钥能阻止陌生人开始使用你的中继，已有房间的电脑仍可照常连接。

请把密钥放在仅自己可读的文件中，然后传入 `--relay-key-file <file>`，或先在 shell 中设置 `AFAR_RELAY_KEY=<key>`。也可以使用 `--relay-key <key>`，但服务器上的其他用户可能通过进程列表看到命令行。脚本拒绝包含换行符或其他控制字符的密钥。密钥只会写入后台服务的环境，保存在仅该用户可读的 unit 文件中。没有 systemd 时保存在 `~/.claude/afar-host/host.env`，同样仅该用户可读，不会写入 crontab。脚本不会打印密钥、通过命令行传递密钥或将密钥放入配对链接。从浏览器新建会话时，后台 Claude Code 不会把这个环境变量传给新会话，因此其中的 Bash 工具也看不到密钥。Afar 将它与房间令牌保存在自己的存储中。

安装 Claude Code 或设置服务之前，脚本会验证地址使用 HTTPS，或者使用 `http://` 访问仅能从私有网络到达的主机。允许的地址包括回环地址，IPv4 的 10/8、172.16/12、192.168/16、100.64/10 或 169.254/16，IPv6 的 fc00::/7 或 fe80::/10，以及单标签主机名或以 .local、.lan、.internal、.intranet、.corp、.home.arpa 或 .localhost 结尾的名称。脚本还会确认 `<relay>/v1/info` 返回 Afar 中继的响应。任何一项检查失败，脚本都会停止并用一行说明原因。服务器从一开始就使用这个中继，无需确认，也无需从共享中继迁移。如果中继也提供应用，配对链接会在该域名下打开应用。之后不带 `--relay` 再次运行，会保留已设置的中继和密钥。`/afar keep-on` 会根据当前会话的环境重写同一个服务，因此请仅在会话使用相同的 `AFAR_RELAY_URL` 和 `AFAR_RELAY_KEY` 时运行它，或在运行后再执行一次本脚本。

如有多台服务器及对应的用户，可以在自己的电脑上逐台执行。

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

密钥通过 SSH 加密的标准输入传输，写入仅该用户可读的文件。两端机器的命令行上都不会出现密钥。

每次执行完毕都会打印该服务器的配对链接，供你私信发给使用者。如果没有分配终端（`ssh` 未加 `-t`），脚本只打印登录步骤，不会启动登录或生成链接。用户之后可以通过 `claude` 登录，再在终端运行 `sh afar-server.sh pair-link` 生成新链接。

## 办公室内用公司中继，外出用 Tailscale

同一台服务器可以同时提供两条连接路径。在办公室，设备通过私有地址访问公司中继。在办公室以外，用户可以通过 Tailscale Funnel 访问 `https://<name>.<tailnet>.ts.net`，无需 VPN。你可以用一个或多个 Tailscale 账号对外提供连接，每个账号对应一个身份和一个地址。所有路径都通往相同的会话。设备如果知道多条路径，当前路径停止响应时，会在几秒内切换到下一条。详见[中继连接路径](../dev/relay-paths.md)。

1. 将公司中继的访问密钥放入仅自己可读的文件，然后在终端（`ssh -t`）中运行设置脚本，传入中继地址，并为每个账号传入一个 `--tailscale`。

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. 脚本会为每个身份打印一个 Tailscale 登录页面。请亲自打开每个页面并登录对应的账号，免费账号即可。第一个打开页面的人将拥有该节点，请不要将页面发给别人。如果 Tailscale 提示启用 HTTPS 和 Funnel，点击页面提供的按钮即可。Afar 会自动继续，每个地址都可供所有已配对设备连接。
3. 查看各身份的状态，或再次显示登录页面。

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. 给每台设备单独创建配对链接，每个链接只配对一台设备。

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   设备通过其中任何一条路径配对后，都会获知其他路径，因此办公室里的笔记本带回家也能继续使用。
5. 以后要添加中继，在没有人打开会话时，可以用 `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>` 添加路径、`path remove <address>` 移除路径、`path list` 列出路径。在会话中可使用 `/afar relay add <address>`，或点击面板 **Relay** 行的 **Add a path**。

再次运行会保留已正常工作的配置。名称可包含小写字母、数字和连字符，会出现在公开地址和证书日志中，请勿使用人名或服务器自身的主机名。每个身份运行在单独的 systemd 用户服务中，第一个叫 `afar-net.service`，其余叫 `afar-net-<name>.service`。它们都将服务器回环端口上的同一中继对外开放。`/afar doctor` 会列出各身份、地址和密钥到期时间。

## 从源码安装

如果服务器无法访问 GitHub，或你想使用自行构建的版本，可以先统一构建以下文件，再复制到服务器上。

- `afar-src.tar.gz` 是源码包。用 `git archive --format=tar.gz -o afar-src.tar.gz HEAD` 创建，其中包含已构建的 `plugin/hooks/register.js`。
- Linux 版 `afar-core` 内含手机应用和浏览器扩展。先运行 `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build`，再运行 `cargo build --release -p afar-core --target x86_64-unknown-linux-musl`（也可以像正式发布流程一样使用 `cargo zigbuild`）。
- 构建 Linux 版 `afar-net` 时，在 `net/` 中运行 `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`。

在每台服务器上，以实际使用者的身份将这些文件放到该用户拥有且其他人不可写的目录，然后从解压后的源码运行设置脚本。

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>`（或 `AFAR_SERVER_MARKETPLACE`）从包含 `.claude-plugin/marketplace.json` 的目录安装插件。Claude Code 直接从此目录加载插件，请将目录保留下来。更新时可以把新源码包解压到原目录，或解压到新目录后指定新目录再次运行脚本。只要服务器能访问仓库，也可以使用 `owner/repo`。
- `--core-bin <path>` 和 `--net-bin <path>`（或 `AFAR_CORE_BIN` 和 `AFAR_NET_BIN`）以绝对路径为后台 Claude Code 指定 Afar 辅助程序和 Tailscale 节点程序。如果用户不能执行该程序，或者其他人可以修改或替换它，脚本就会拒绝这个路径。这两个程序都没有可用于校验的固定版本。因此在带屏幕的电脑上，只有用户在 Afar 面板点击 **Use it** 后，Afar 才会运行 `AFAR_CORE_BIN` 指向的辅助程序。服务器没有面板，在设置命令行中传入 `--core-bin` 就表示确认。脚本通过后台 Claude Code 的私有目录（`~/.claude/afar-host/links`，与 `pair-link` 的做法相同）请求它记录这次确认。只有服务自身指定的路径才会被记录。随后脚本会将服务重启一次，立即启用辅助程序。只通过环境变量传入的路径会写入服务配置，但不会自动获得批准。`--tailscale` 身份及其在服务器上对外提供的中继使用这些参数指定的程序。
- 不加上述参数再次运行时，脚本会保留服务已经配置的路径。`/afar keep-on` 根据当前会话的环境重写服务配置，会丢弃这些路径，因此在这类服务器上请再次使用本脚本。

## 用户操作

1. **首次登录。** 如果管理员运行脚本时出现提示，请在服务器上运行 `claude`（管理员可以代你打开 SSH 会话），按初始页面指引登录自己的 Claude 账号，然后输入 `/exit`。登录完全由 Claude Code 处理，Afar 不参与。以后若只需重新登录，运行 `claude auth login` 即可。
2. **打开链接。** 在准备使用的浏览器（Chrome、Edge、Safari 或 Firefox）中打开配对链接。核对服务器名称和管理员设置时打印的密钥，给浏览器取一个名字，再点击**配对这个浏览器**。
3. **开始使用。** 点击**新建会话**，选择或创建项目目录，然后输入你的要求。Claude Code 运行命令或编辑文件前会询问，你可以直接在浏览器中回答。随时都可以合上笔记本。会话会在服务器上继续运行，你可以从任意已配对的浏览器或手机接着工作。

如果还想用手机，请向管理员再要一个链接并在手机上打开。每个链接只供一个浏览器或一部手机配对。

## 移除浏览器

在浏览器应用中打开**设置**，找到**已与〈服务器名〉配对的设备**，移除不再使用的浏览器。通过链接配对的浏览器会标明**通过链接配对**。在服务器上运行 `/afar` 也能看到配对方式。管理员也可以在服务器上运行 `claude`，输入 `/afar`，然后打开 **Devices**。

## 配对链接的安全机制

- **链接本身就是凭证。** 第一个在有效期内打开链接的人可以配对浏览器，从而使用服务器上的 Claude Code。因此请只通过私密渠道发送链接。使用链接配对时，无需在服务器上输入配对码。
- **只能用一次。** 每个链接只允许向中继发起一次握手。第一台浏览器配对后，服务器会结束配对流程，第二次打开时会提示链接已使用。如果你第一次打开就看到此提示，说明链接已经泄露。请按上文步骤移除陌生浏览器，再索取新链接。
- **有效期很短。** 10 分钟后，链接会从中继和服务器上删除。尚未支持链接功能的旧版中继允许 5 分钟，这种情况下链接会提示有效期为 4 分钟。
- **限制数量和频率。** 每台服务器同时最多保留两个有效链接。中继上每台服务器最多有三张配对票据，各种类型合计。中继还会按来源地址限制配对尝试次数。
- **打开页面不会立即配对。** 聊天应用预览链接或安全扫描工具加载页面时，都不会发送配对请求。浏览器先显示服务器名称、密钥和中继地址，只有用户点击按钮才会配对。秘密信息保留在链接的 `#` 部分，浏览器不会将这部分发送给服务器。
- **只有使用者的账号能从终端申请链接。** `pair-link` 将请求写入只有该用户可以访问的目录（`~/.claude/afar-host/links`，权限为 700）。后台 Claude Code 在响应前会先检查这一点。如果输入或输出未连接到终端，命令会拒绝运行。因此，同一账号下没有终端的进程，包括 Claude 自己的 Bash 工具，都不能直接运行这条命令。
- **每次链接配对都会留下记录。** 以该用户身份运行的进程仍有可能向后台 Claude Code 申请链接，例如会话遇到提示注入时。因此每次通过链接配对，服务器都会在 `~/.claude/afar-host/paired-by-link.log` 中追加一行，并在创建链接的会话（`/afar pair link`）中留下记录。所有已配对的浏览器和手机也会显示“有新设备通过链接完成了配对：&lt;name&gt;”，直到用户关闭提示。如果不认识这台设备，请将它移除。
- 配对后，所有通信都会端到端加密，与扫码配对手机完全相同。详见[加密与配对](../dev/architecture.md#crypto-and-pairing)。

## 故障排查

| 现象 | 处理方法 |
| --- | --- |
| `Afar's background Claude Code did not answer` | 用 `systemctl --user status afar-host` 和 `journalctl --user -u afar-host -n 50` 检查。再次运行 `sh afar-server.sh` 修复。 |
| 浏览器提示链接过期或已使用 | 运行 `sh afar-server.sh pair-link` 生成新链接。如果你本人没用过该链接，请移除陌生浏览器。 |
| 浏览器提示密钥不匹配 | 链接已被修改或指向其他服务器。请先停止配对，向管理员索取新链接。 |
| 服务器在浏览器中显示离线 | 服务器已关机或后台 Claude Code 已停止。可用 `systemctl --user restart afar-host` 重启服务。 |
| 新会话始终未启动 | 浏览器会说明原因。需要登录时，运行 `claude` 后输入 `/login`。如果首次运行的问题尚未回答，运行 `claude` 并回答。如果版本太旧，运行 `claude update`。 |
| 重启后必须等人登录才有响应 | lingering 未开启。运行 `sudo loginctl enable-linger <user>`。 |
| 会话闲置 30 分钟后结束 | 缺少 tmux，导致会话没有终端。运行 `sudo apt-get install tmux` 安装。 |
| 通过 `sudo -iu` 登录时出现 `could not start afar-host.service` | 该账号尚无用户服务管理器。运行 `sudo loginctl enable-linger <user>`，然后再次运行脚本。 |

要关闭后台服务，请在服务器上的 Claude Code 会话中输入 `/afar keep-off`。这会停止后台 Claude Code 并移除其服务。通过浏览器打开的现有会话仍然运行，因为服务只停止自己的进程（`KillMode=process`）。重启主机服务不会中断用户正在进行的工作，keep-off 本身也经常是在这些会话中输入的。这些会话会继续在 tmux 中运行。用 `tmux ls` 可以列出名为 `afar-...` 的会话，`tmux kill-session -t afar-...` 可结束指定会话。没有窗口的会话会在闲置 30 分钟后结束。主机服务关闭后，手机和浏览器都无法再连接这些会话。

在 macOS 服务器上，请在 Claude Code 会话中使用 `/afar keep-on` 代替脚本。它创建的 LaunchAgent 在用户登录时启动，不会在用户登录前随系统启动。其他 Linux 发行版只要已经安装 `curl` 和 `tmux` 也能使用本脚本，脚本只会通过 apt 安装软件包。没有 systemd 时，主机服务由 cron 启动。`/afar keep-off` 不会移除该条目，请用 `crontab -e` 手动移除。
