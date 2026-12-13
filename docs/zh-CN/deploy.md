# 部署中继和手机应用

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · **简体中文** · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [Português (Brasil)](../pt-BR/deploy.md) · [Deutsch](../de/deploy.md) · [Français](../fr/deploy.md)</sub>

需要部署到互联网上的只有两个组件，Cloudflare 的免费套餐就够用。中继是一个使用 Durable Objects 的 Worker。手机应用由另一个 Worker 从独立的源提供静态文件，无需另外运行其他服务。

前半部分介绍如何自建中继，可以手动配置，也可以让 AI 助手代为设置。后半部分供维护者部署共享中继和手机应用时参考。

## 自建中继

**正式使用时，请自建中继。** 从 Afar 一步就能设置，同样免费，而且只有你自己的电脑能使用。Afar 的共享中继是供快速试用的实验性服务，配对只需一分钟，不用额外安装软件。所有人共用 Cloudflare 的免费套餐，服务可能变慢或暂时无法使用。每台电脑分得每日额度的一部分。用完后，已打开应用的手机会暂停接收实时输出，但会话状态、待决事项、答复和手机发出的消息仍能传送。

推荐以下两种方式，都只需要这台电脑和一个免费账号。**在本机运行，无需单独的服务器。** 电脑自己充当中继，通过 Tailscale Funnel 对外提供连接。这种方式最稳定，完全不占用 Cloudflare 的额度。只需一个免费的 Tailscale 账号，并在电脑上安装 Tailscale。手机不用安装任何东西。与其他方式一样，电脑需要保持唤醒。各系统的设置步骤、Funnel 的限制和可交给 AI 助手的提示词见[无需服务器的设置指南](no-server.md)。**在自己的 Cloudflare 账号上运行免费中继。** Afar 大约两分钟就能将中继部署到你的账号，步骤见下文。如果团队有服务器或常开电脑，也可以在上面用 Docker 运行中继。

### 推荐方式：从 Afar 一步设置

在尚未配对手机的电脑上，第一次输入 `/afar`，Afar 会在显示二维码前询问 **How should your phone reach this computer?**。列表优先显示你自己的中继：本机能用 Tailscale Funnel 时，本机中继排在首位，否则排在首位的是你自己的 Cloudflare 中继。Afar 的实验性共享中继排在最后。选择连接方式后，Afar 会执行相应步骤，并用你选的中继生成二维码。配对后，可以在 `/afar` 面板的 **Relay** 行点击 **Make it unlimited**（配对后和 **Setup** 标签页中都能看到），输入 `/afar relay`，或直接告诉 Claude“帮我设置自己的 Afar 中继”。Claude 会调用 mod 的 `relay_setup` 工具。Afar 会显示正在使用的中继、当天额度的使用情况，并询问你想采用哪种方式。只有确认后才会执行相应步骤。

| 选择 | 接下来会怎样 |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)**<br>在本机通过 Tailscale Funnel 运行，无需单独的服务器（始终排在第一位） | 如果已登录 Tailscale，确认后 Afar 会在本机运行 `afar-core relay serve`，设置为每次登录时自动启动，通过 `tailscale funnel --bg 8788` 对外提供连接，然后将你的手机迁移到 `https://<machine>.<tailnet>.ts.net`。如果尚未安装 Tailscale，会显示适用于当前系统的安装命令；尚未登录时会提示如何登录；如果未启用 Funnel，会给出启用链接。见[本机设置指南](no-server.md)。 |
| **Run my own relay here, reachable through my Tailscale**<br>在本机运行，通过自己的 Tailscale 访问（检测到 Docker 且 Tailscale 正在运行时显示） | 按[服务器设置步骤](#自己的服务器或常开电脑)将访问密钥保存在私有环境文件中，用该文件启动 Docker 中继，再选择 Tailscale Funnel 为它提供 HTTPS 地址。 |
| **Run my own relay here**<br>在本机运行中继（检测到 Docker，未检测到 Tailscale） | 按[服务器设置步骤](#自己的服务器或常开电脑)用密钥文件启动容器，然后在 **Other** 下输入中继的 HTTPS 地址。 |
| **My own Cloudflare relay (free, about 2 minutes)**<br>自己的 Cloudflare 中继（免费，约两分钟） | 确认后，浏览器会打开 Cloudflare 供你登录。Afar 会将中继部署到你的账号，设置访问密钥，检查服务，然后迁移手机。详见下文。 |
| **My own server or always-on computer**<br>自己的服务器或常开电脑（本机未检测到 Docker 时显示） | Afar 会显示服务器上的操作步骤，然后请你输入地址，见下文。 |
| 使用已有的地址 | 在 **Other** 下输入地址。 |
| **Keep the shared relay**<br>继续使用共享中继 | 保留当前设置。 |

随后 Afar 会通过 `GET /v1/info` 确认该地址确实是允许手机应用连接的 Afar 中继，再迁移手机。下次打开 Afar 时，手机会自动切换，无需重新扫码。详见[迁移机制](../dev/architecture.md#self-hosting)。7 天内没有打开应用的手机需要重新配对。使用 `/afar relay use <https address>` 或 `/afar relay reset`（切回共享中继）也能迁移，无需回答上述问题。手机切换到 `AFAR_RELAY_URL` 指定的中继后，该变量优先于上述设置（见下文）。

### 在自己的域名上打开手机应用

自建中继也能提供手机应用，二维码会直接打开中继自己的地址（`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`、你的服务器域名或 `https://<machine>.<tailnet>.ts.net`），无需依赖 Afar 托管的应用。这与托管应用是同一份构建产物，部署中继时会一并部署，无需单独设置。详见[自建中继如何提供应用](../dev/architecture.md#the-app-on-a-relay-of-your-own)。

1. 按上文任一方式设置中继：在 Afar 中一步设置、运行 `pnpm deploy:own-relay --access-key`，或用密钥文件启动 Docker 镜像。
2. 输入 `/afar` 或点击 **New code**。面板会在二维码下方显示 **The app now loads from your own address: &lt;host&gt;**，表示应用现在从你自己的地址加载。
3. 扫码配对。在 iPhone 上，从这个地址将 Afar 添加到主屏幕。

已配对的手机会保留安装应用时使用的地址，仍会照常跟随中继迁移。如果想从新地址使用 Afar，可以在手机上打开它，添加到主屏幕，然后用新配对码配对。Afar 之后设置的每个中继也都会允许之前配对的手机连接。

如遇问题，可以按以下情况检查。

- **二维码仍然打开 Afar 托管的应用。** 检查 `curl <relay>/v1/info` 的输出中是否有 `"app"`。如果没有，可能是部署 Cloudflare 中继时辅助程序不可用，未能一并部署应用（当时会有一行提示，重新设置即可）；也可能是 Docker 镜像较旧（重新拉取镜像），或代理将中继放在了子路径下（应用需要位于地址的根路径）。如果设置了 `AFAR_APP_ORIGIN`，它的优先级更高。
- **代理后的服务器上，应用报告 `origin-refused`。** 代理必须转发原始的 `Host` 请求头，或设置 `X-Forwarded-Host`。Caddy 会同时处理两者。如果使用 nginx，请添加 `proxy_set_header Host $host;`。
- **迁移到手动运行的中继时，提示“does not let the phone app in”。** 将中继上的 `ALLOWED_APP_ORIGINS` 设置为 Afar 列出的地址，包括托管应用地址和手机配对时使用过的所有地址，用逗号分隔，然后重试。

### 用 Afar 在自己的 Cloudflare 账户上部署

Afar 会把自带的中继写入插件数据目录。它与共享中继使用相同的 Worker，打包在插件的 `relay-bundle/` 目录中，包含 `wrangler.toml`、两个 Durable Objects 及其迁移配置，自建中继不限制每台电脑的每日用量。接着 Afar 在数据目录下用 `npx --yes --ignore-scripts wrangler@4.164.0` 运行 Cloudflare 的工具 Wrangler。该命令使用 `relay/package.json` 固定的版本，获取时不会运行任何软件包的安装脚本，部署也无需这些脚本。

1. Afar 运行 `wrangler deploy`，为 Worker 单独命名，格式为 `afar-relay-` 加六个字母或数字。手机应用作为静态资源部署在 Worker 旁，由 Afar 的辅助程序从自带的构建产物写出。若 Wrangler 尚未登录，`wrangler login` 会在浏览器中打开 Cloudflare。登录或注册免费账号后，部署会自动重试。Wrangler 自行保存登录信息，Afar 不会读取、打印或存储。
2. 如果你有多个 Cloudflare 账号，Afar 会请你选择。如果账号从未部署过 Worker，需要先选一个免费的 `workers.dev` 名称。Afar 会提供相应的 Cloudflare 页面，选好后再次部署。
3. Afar 读取 Wrangler 输出的地址 `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`，等它开始响应后检查访问密钥。新建的 `workers.dev` 名称有时需要等几分钟。首次设置时，Afar 会生成密钥，将其设为 Worker 的 `RELAY_ACCESS_KEY` 密钥，并等待 `/v1/info` 返回 `"keyRequired": true`。确认后，Afar 才会将密钥保存在这台电脑上并迁移手机。更新时，如果中继需要密钥且 Afar 已保存该密钥，就会沿用它。已有房间继续使用各自的令牌。
4. Wrangler 的登录凭据保留在这台电脑上，可管理整个 Cloudflare 账号。Afar 只有在更新中继时才需要再次使用，因此最后会提示如何退出 Wrangler：`npx --yes --ignore-scripts wrangler@4.164.0 logout`。

此方式需要 Node 22 或更高版本。如果版本不符，Afar 会给出提示，并提供 [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) 按钮（仓库公开后可用）和 Docker 方案。再次设置时，会将原来的 Worker 更新为当前 Afar 自带的中继版本。

Cloudflare 免费套餐的每日额度在 UTC 00:00 重置。Workers 每天可处理 100,000 次请求（[Workers 限额](https://developers.cloudflare.com/workers/platform/limits/)）。Durable Objects 的每日额度为 100,000 次请求、13,000 GB 秒运行时长、读取 500 万行和写入 100,000 行，另有 5 GB 存储空间（[Durable Objects 定价](https://developers.cloudflare.com/durable-objects/platform/pricing/)）。超过限额后，请求会失败，直至额度重置，不会产生费用。自建时整天的额度都归你，大约是共享中继上每台电脑额度的三倍。Workers Paid 套餐没有每日上限，月度额度也更高，详情见上述页面。用自己的服务器则不受 Cloudflare 限制。中继按 `DAILY_REQUEST_BUDGET` 记录当天用量，达到 80% 时开始提醒。

### 自己的服务器或常开电脑

先在服务器上启动中继，再让安装了 Afar 的电脑使用它。

**在服务器上**（任何安装了 Docker 的常开机器均可）：

1. 在你管理的目录中创建仅自己可读写的密钥文件。只需创建一次，请保留文件供以后更新时使用。

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   用该文件启动中继。中继只监听这台机器本地的 8787 端口，将数据保存在卷中，并在重启后自动恢复运行。

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   每次发布中继都会发布对应的镜像（见下文）。首次发布前，可从源码目录运行 `docker build -f relay/Dockerfile -t afar-relay .` 构建镜像。

2. 任选以下一种方式，为中继设置固定的 HTTPS 地址。

   - **Caddy**：将域名的 DNS 指向服务器，开放 80 和 443 端口，再运行 `caddy reverse-proxy --from relay.example.com --to localhost:8787`。Caddy 会自动获取证书。其他可以转发 WebSocket 的反向代理也能使用。
   - **有名称的 Cloudflare Tunnel**：使用托管在 Cloudflare 上的自有域名，在控制面板中创建隧道，将公开主机名指向 `http://localhost:8787`，再运行页面显示的 `cloudflared tunnel run --token <token>` 命令。详见[创建隧道](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)。
   - **Tailscale Funnel**：运行 `tailscale funnel --bg 8787` 即可获得固定的 `*.ts.net` 名称，无需自有域名。你的 tailnet 必须启用 HTTPS 和 `funnel` 属性。详见 [Tailscale Funnel](https://tailscale.com/kb/1223/funnel)。

   请避免使用快速隧道（`cloudflared tunnel --url`，地址位于 `trycloudflare.com`）。它的地址每次启动都会改变，重启后手机将无法找到中继。详见[快速隧道的限制](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)。

3. 确认该 HTTPS 地址下的 `/v1/info` 返回 `"keyRequired": true`，然后复制地址，例如 `https://relay.example.com` 或 `https://<machine>.<tailnet>.ts.net`。

**在安装了 Afar 的电脑上**输入 `/afar relay`，在 **Other** 下填写地址。Afar 询问密钥时，输入服务器上 `relay.env` 文件中 `RELAY_ACCESS_KEY=` 后面的值。手机会自动迁移。

自己的服务器不受 Cloudflare 限制。镜像会关闭中继及每台电脑的每日额度限制（`DAILY_REQUEST_BUDGET=0`、`ROOM_DAILY_BUDGET=0`），请求不必为等待额度重置而暂停。团队共用一台服务器时，[afar-core](#在自己的服务器上运行团队中继) 占用的资源更少。

### 在没有域名的公司内网试用

试用时可以在内网服务器的 `http://<private-ip>:<port>` 上运行中继，无需域名或证书。各工作服务器连接至此，内网手机和笔记本从这一地址打开应用。消息仍然端到端加密，但网页本身没有传输保护。通知、安装应用、应用内相机扫码、通行密钥锁定和离线使用都需要 HTTPS。设置步骤、Afar 允许通过明文 HTTP 访问的私有地址列表，以及切换到 HTTPS 的方法见[内网部署](private-network.md)。

### 用访问密钥限制谁能创建房间

在任何自建中继上创建房间都需要密钥。手机使用自己的配对凭证和房间令牌。设置密钥之前创建的房间仍可使用。

- **本机使用 Tailscale Funnel 时**，Afar 会创建本地密钥。只有直接向本机回环端口出示该密钥的程序才能创建房间。中继会拒绝通过 Funnel 转发的建房请求。
- **在你的 Cloudflare 账号上**，Afar 会在设置过程中为 Worker 设置并保存密钥。如果自行从克隆的仓库部署，首次部署时请运行 `pnpm deploy:own-relay --access-key`。命令只在终端显示一次密钥。如果手动部署 Worker，请在其所属账号中运行 `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` 设置 `RELAY_ACCESS_KEY`。
- **在你的服务器上**，Docker 会从上面创建的私有环境文件中读取密钥。`afar-core relay serve --team` 需要设置 `RELAY_ACCESS_KEY` 才能启动。团队中继安装脚本会为你生成密钥。

使用服务器或手动部署的 Worker 时，在每台电脑上输入 `/afar relay`，在 **Other** 下填写地址。中继通过 `GET /v1/info` 返回 `"keyRequired": true`，Afar 就会在电脑上提示输入密钥。使用 `relay_setup` 时，请在 Afar 的对话框中输入密钥。无人值守设置需要在该电脑的私有环境中同时设置 `AFAR_RELAY_URL` 和 `AFAR_RELAY_KEY`。

**`AFAR_RELAY_KEY`** 是 `AFAR_RELAY_URL` 指定的中继的访问密钥，只会发送给这个中继。设置服务器时传入 `--relay <url> --relay-key <key>`，脚本会通过上述两个变量将地址和密钥传给 Claude Code。在 `/afar relay` 中输入的密钥由 Afar 按中继地址保存在自己的存储中，与房间令牌放在一起。只有当这台电脑在该中继上创建房间时，Afar 才会发送密钥，例如首次在那里配对、迁移或恢复房间时。密钥不会进入配对二维码或链接，不会发送到手机，也不会出现在会话记录或日志中。

如果中继拒绝密钥，Afar 会停止创建房间，丢弃保存的密钥，并用一行提示说明如何重新输入。中继以恒定时间比较密钥。如果未提供密钥或密钥有误，均返回 `401`，错误分别为 `relay-key-required` 和 `relay-key-wrong`。一个地址在一小时内超过创建次数上限后，中继会返回 `429 rate-limited`，直到该小时结束。启用密钥的中继默认每个地址每小时最多可创建 600 个房间，足够共用一个办公地址的团队启动。`RELAY_ROOMS_PER_HOUR` 可调整上限，0 表示不限制。Worker 会将错误密钥的尝试也计入其中。`afar-core relay serve` 还会在同一地址一小时内提交 12 次错误密钥后将其拦截。要更换密钥，在中继上设置新值，再提供给每台电脑即可。已有房间继续使用自己的令牌。

### 在自己的服务器上运行团队中继

团队共用一台内网服务器时，建议运行 `afar-core relay serve --team`。整个程序只有 5 MB，不需要 Docker 或额外的运行时。房间保存在一个目录中，内置的手机应用直接从中继地址提供。试用时可在办公网络内访问 `http://<private IP>:<port>`。以后将同一个中继放到 Caddy 后面，改用自有域名和 HTTPS，手机会自动跟随迁移。

1. **选择机器配置。** 在[笔记本实测](../dev/architecture.md#many-computers-on-one-relay)中，200 台电脑同时传输实时内容，每台连接 3 部手机，消耗 0.34 个 CPU 核心和 21 MB 内存（峰值 29 MB）。50 台电脑消耗 0.09 个核心和 12 MB 内存。每个打开的套接字约占用 15 KB 和一个文件描述符，每个活跃房间再占一个文件描述符。30 至 40 位重度用户使用小型虚拟机即可：1 个 vCPU、512 MB 内存、2 GB 磁盘。每个房间的收件箱上限为 20 MB，手机在线查看时几乎没有内容需要存储。系统选用带 systemd 的 Linux，支持 x86-64 或 ARM64。
2. **准备 Linux 版 afar-core。** 下面的脚本会下载其指定的版本并验证 SHA-256。在脚本固定首个 `core-v*` 版本之前，请自行构建包含手机应用的程序，并向脚本提供路径。先运行 `pnpm -C packages/protocol build && pnpm -C web build`，然后运行 `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl`（或选择 `aarch64-unknown-linux-musl`），最后将 `target/<target>/release/afar-core` 复制到服务器。
3. **运行脚本。** 在服务器的源码目录下以 root 身份运行。试用时使用服务器的私有地址。

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   不传 `--bind` 时，脚本会选择服务器发送出站流量时使用的私有地址。`--bind 0.0.0.0` 会监听所有地址，对外仍显示这个私有地址。脚本将程序安装到 `/usr/local/bin`，创建不能登录的系统用户 `afar-relay`，将访问密钥一次性写入 `/etc/afar-relay/relay.env`（使用 `umask 077` 创建，权限为 0600，仅 root 可读），并启动 `afar-relay.service`。服务启用 `--team`，将房间保存在 `/var/lib/afar-relay`（`StateDirectory`），设置 `LimitNOFILE=65536`，不授予 Linux capabilities，使用只读系统、独立的 `/tmp` 和系统调用过滤器（`systemd-analyze security` 的评分为 1.4，结果为 OK）。脚本等待 `GET /v1/health` 响应，再打印可直接使用的明文 HTTP 配置和 Caddy HTTPS 配置，以及访问密钥。再次运行会保留密钥和房间，只更新与现状不同的配置，有改动时才重启中继。
4. **管理密钥。** 电脑创建房间需要密钥，手机不需要。随时可以用 `sudo cat /etc/afar-relay/relay.env` 再次查看。要更换密钥，删除对应的那一行，重新运行脚本，再将新密钥提供给每台电脑。已有房间可继续使用。
5. **让每台电脑连接中继。** 每台只需设置一次。在 `~/.claude/settings.json` 的 `env` 块中添加 `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`；也可以输入 `/afar relay`，选择 **Other**，填写地址，在 Afar 提示时输入密钥。如果运行服务器设置脚本，则传入 `--relay http://10.0.0.5:8787 --relay-key <key>`。办公网络中的手机可在同一地址打开应用。明文 HTTP 配合私有地址时，手机和 mod 可用的功能及所需条件见[内网指南](private-network.md)。
6. **之后切换到自有域名和 HTTPS。** 将 `relay.example.com` 指向服务器，安装 Caddy，然后运行 `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`。中继将只监听 127.0.0.1，并信任 Caddy 的 `X-Forwarded-For`（`--trusted-proxy 127.0.0.1`），因此会按各客户端地址分别限流。将以下内容添加到 `/etc/caddy/Caddyfile`。

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   然后运行 `sudo systemctl reload caddy`。通过 `/afar relay use https://relay.example.com` 或新的 `AFAR_RELAY_URL` 迁移电脑，手机会自动跟随，无需重新扫码。
7. **运行与维护。** `curl http://10.0.0.5:8787/v1/health` 返回 `ok`，并列出当前房间数、连接数及其上限。`journalctl -u afar-relay` 可查看简短的服务日志。执行 `systemctl restart afar-relay`、更新或重启机器时，中继会保存内存中的数据，通知所有套接字重新连接（关闭码 1012），恢复后保留所有房间。手机和电脑会在几秒内重新连接。

| 参数 | 环境变量 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `--team` | | 关闭 | 其他电脑必须提供访问密钥才能创建房间。 |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` 或 `::` 表示监听所有地址。 |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64，团队模式 2,000 | 超出时返回 `409 room-cap`。 |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256，团队模式 10,000 | 启动时将可打开文件数提高到系统硬上限（macOS 拒绝时为 10,240）。如果仍不足以容纳所有房间和连接，优先减少房间数以保留 256 个连接，并输出一行提示。若连 16 个连接都无法保留，中继会停止并报错，提示检查 `ulimit -n` 和 `LimitNOFILE`。 |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12，有密钥时为 600 | 以来源地址为单位，0 表示不限。 |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | 无 | 只有这些代理的 `X-Forwarded-For` 才能用于识别客户端。 |
| | `RELAY_ACCESS_KEY` | 无 | 使用 `--team` 启动时必须设置。 |

**选择 afar-core 还是 TypeScript 中继。** 对于自行管理的服务器，建议使用 `afar-core relay serve --team`。按每台电脑连接 3 部手机测量，从 Claude Code 输出文字到手机接收，50 台电脑时的 p50 和 p95 延迟分别为 145 和 267 毫秒，200 台时分别为 148 和 271 毫秒。CPU 占用为 0.1 至 0.34 核，内存为 12 至 29 MB。Docker 镜像中的 TypeScript 中继由 `workerd` 运行，与共享中继使用同一份代码。50 台电脑各连接 3 部手机时，测得 p50 和 p95 为 221 和 1,082 毫秒，占用 0.64 个 CPU 核心和 211 MB 内存，并且需要 Docker。详见[性能实测](../dev/architecture.md#many-computers-on-one-relay)。部署到 Cloudflare 时适合选择 TypeScript 中继，可使用免费套餐，无需服务器。已用 Docker 管理服务的团队也可选它。

### 让 AI 助手设置中继

上述步骤都可以用自然语言交给 AI 助手完成。

**在已安装 Afar 的 Claude Code 中。** mod 提供三个工具：`relay_status` 显示当前中继、当天额度的使用情况及本机所占份额；`relay_setup` 打开与面板按钮相同的设置流程；`relay_setup_here` 在本机运行中继，无需单独的服务器（见[让 AI 助手设置本机中继](no-server.md#让-ai-助手设置)）。每个设置工具都会先在电脑上征求你的同意。可以粘贴下面任意一条提示。

```text
Run Afar's relay on this computer with no server, using Tailscale Funnel, and move my phones to it.
```

```text
Set up my own Afar relay on my free Cloudflare account and move my phones to it.
```

```text
Is Afar's shared relay busy today? If it is, set up my own relay.
```

```text
I run an Afar relay on my server at https://relay.example.com. Move Afar and my phones to it.
```

**从克隆的仓库部署，无法使用 mod 工具时。** 在自己的终端中依次运行 `pnpm install` 和 `pnpm deploy:own-relay --access-key`。Wrangler 可能会打开浏览器让你登录。部署命令会显示中继地址，访问密钥只显示一次。把地址和密钥填入 Afar 的中继对话框，或在电脑的私有环境中同时设置 `AFAR_RELAY_URL` 和 `AFAR_RELAY_KEY` 后重启 Claude Code。不要将密钥粘贴到聊天中。以后更新时，运行 `pnpm deploy:own-relay --name=afar-relay-xxxxxx`，沿用同一 Worker 名称即可保留原有密钥。

下次启动时，如果 `AFAR_RELAY_URL` 指向手机尚未使用的中继，Afar 会在电脑上显示这个地址，询问用户是否迁移。由于项目提交到仓库的 `.claude/settings.json` 也能设置这个变量，迁移需要用户本人同意。在确认之前，或在无法应答的环境中（`claude -p`、SDK 程序、后台主机进程），这台电脑会继续使用手机当前使用的中继，`/afar status` 单独列出变量指定的中继。用户同意后，Afar 会通过 `GET /v1/info` 验证目标是允许手机应用接入的 Afar 中继，然后以相同的加密迁移流程迁移已配对的手机，在会话记录中留下一行说明并保存选择，以后不再重复询问。拒绝的选择也会按地址记住，之后仍可用 `/afar relay use <address>` 迁移。对共享中继和本地 `http://` 地址，Afar 不会发起这项迁移。如果中继暂时没有响应，Afar 会继续使用手机当前的中继，提示用户并在下次启动时再询问。

## 维护共享中继和手机应用

### 1. 登录 Cloudflare

```sh
pnpm --filter @afar/relay exec wrangler login
```

浏览器会打开一个窗口，询问你是否允许 Wrangler 访问该 Cloudflare 账号。此操作无需为账号绑定付款方式。

### 2. 部署中继

```sh
pnpm deploy:shared-relay
```

此命令相当于执行 `pnpm deploy:relay` 并为每台电脑分配每日额度（`ROOM_DAILY_BUDGET=30000`，估算方法见[中继的额度与存储](../../relay/README.md#budget-and-storage)）。自建中继默认不启用这个限制。Wrangler 会打印地址，例如 `https://afar-relay.<account>.workers.dev`。在浏览器中打开它，会看到一个简短的页面，说明这是 Afar 中继且运行正常。

### 3. 部署手机应用

构建并发布应用。每次修改 `web/` 后都要重新执行。下面的命令通过 `web/wrangler.toml` 将 `web/dist` 部署为静态资源。Cloudflare 现在通过 Workers 提供新的静态站点。如果在 `relay/` 中运行 `wrangler pages project create`，会以应用的名称再次部署中继，请使用下面的命令。

```sh
pnpm deploy:web
```

Wrangler 打印应用地址 `https://afar-app.<account>.workers.dev`。浏览器导航到任何路径时都会收到 `index.html`（由 `not_found_handling` 控制），所以重新加载后 `/settings` 和会话链接仍然有效。构建产物已包含带有内容安全策略的 `_headers`，因此手机可直接使用该地址。

**应用的源需要保持固定。** 每部手机的密钥都按源存储，以后更换应用地址会导致所有手机都需要重新配对。如果准备使用自有域名，请在首次配对前将其绑定到 `afar-app` Worker。

### 4. 允许应用连接中继

中继仅接受来自允许列表中应用源的浏览器请求。使用应用地址再次部署中继。

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

要保存此配置，请将相同的值写入 `relay/wrangler.toml` 的 `[vars]` 部分并提交。

### 5. 让插件使用这两个地址

在将地址写入插件之前，可以先用这两个地址启动 Claude Code，试用刚部署的服务。

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

在 Windows PowerShell 中，先通过 `$env:AFAR_RELAY_URL = "..."` 和 `$env:AFAR_APP_ORIGIN = "..."` 设置变量。然后输入 `/afar`，显示的二维码将打开已部署的应用。

确认正常工作后，将两个地址写入 `plugin/src/config.ts` 中的 `PUBLIC`，用户安装插件后即可直接使用。

## 发布中继镜像

`/afar relay` 和上述步骤使用的镜像由 **Release the relay image** 工作流根据标签发布。详见[发布工作流](../../.github/workflows/release-relay.yml)。

1. 在 `relay/package.json` 中设置 `version`（中继会通过 `/v1/info` 返回该版本），提交并推送 `main`。
2. 运行 `git tag relay-v0.1.0` 和 `git push origin relay-v0.1.0`。标签与 `relay/package.json` 中的版本不符时，工作流会拒绝发布。
3. 工作流分别在 x86-64 和 ARM 运行器上构建镜像，检查两者能否响应 `/v1/info`，然后为两个架构发布 `ghcr.io/nk-batman21/afar-relay:0.1.0` 和 `:latest`。
4. 首次发布时，需在 GitHub 打开软件包设置，将可见性改为公开，否则未登录时 `docker run` 无法拉取镜像。

## 发布 afar-core

Chrome 辅助程序以 GitHub 发行版的形式发布，mod 会下载并校验它，详见[分发方式](../dev/chrome-link.md#distribution)。

1. 将 `core/Cargo.toml` 中的 `version` 改为新版本，提交并推送 `main`。
2. 为该提交打标签并推送标签。标签与 `core/Cargo.toml` 中的版本不符时，工作流会拒绝发布。

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. 在仓库的 **Actions** 标签页等待 **Release afar-core** 运行结束。它会发布 `core-v0.2.0`，其中包含六个 `afar-core-<target>` 文件和 `SHA256SUMS`。
4. 在 mod 中固定这个版本，然后重新构建。

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. 将 `plugin/src/browser/core-release.ts` 和 `plugin/hooks/register.js` 一起提交。之后 `/afar chrome connect` 就会下载该发行版。
6. 在 `scripts/afar-team-relay.sh` 中固定同一个版本：设置 `PIN_VERSION` 和 `PIN_BASE_URL`（发行版的下载地址，以 `/` 结尾），并从 `SHA256SUMS` 中获取 `afar-core-x86_64-unknown-linux-musl` 和 `afar-core-aarch64-unknown-linux-musl` 的 SHA-256。此后脚本就能安装该版本，无需提供 `--binary`。

如想在正式发布前试用构建产物，请点击 **Run workflow** 手动运行工作流。相同的文件会作为工作流产物上传。

测试版在所有操作系统上的安装方法相同，辅助程序包含在插件内（见[分发说明](../dev/chrome-link.md#distribution)）。将名为 `afar-core-<target>[.exe]` 和 `afar-net-<target>[.exe]` 的辅助程序文件放在同一个目录中，在 `plugin/` 下执行 `node scripts/pin-bundle.mjs <that folder>` 和 `node scripts/build.mjs`，再将这些文件复制到打包插件的 `bin/` 中。测试人员执行 `claude plugin marketplace add <folder>/afar` 和 `claude plugin install afar@afar` 即可。不要提交这个测试版的固定配置，`pin-core.mjs` 会用正式发行版的配置覆盖它。

## 可选：为没有直连路径的手机启用 TURN

只有直连功能发布后才需要 TURN。中继的 README 列出了 [TURN 所需的变量和密钥](../../relay/README.md#cloudflare-setup)。Cloudflare 可能要求先添加付款方式再启用 TURN。中继会监控用量，在远未达到每月 1,000 GB 的免费额度时就停止发放凭据。
