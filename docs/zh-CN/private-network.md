# 在没有域名的公司内网中使用 Afar

<sub>[English](../private-network.md) · [Tiếng Việt](../vi/private-network.md) · **简体中文** · [日本語](../ja/private-network.md) · [한국어](../ko/private-network.md) · [Español](../es/private-network.md) · [Português (Brasil)](../pt-BR/private-network.md) · [Deutsch](../de/private-network.md) · [Français](../fr/private-network.md)</sub>

团队可以在内网服务器上运行一个 Afar 中继，通过 `http://<private-ip>:<port>` 访问，无需域名或证书。将运行 Claude Code 的工作服务器指向该中继，再用已连接办公室网络或 VPN 的笔记本和手机打开中继自带的应用。电脑和手机之间的通信始终采用端到端加密。这种方式适合试用或封闭网络，日常使用请按下文切换到 https。

## 设置步骤

1. **在内网服务器上运行中继和应用。** `afar-core relay serve --team` 自带手机应用，并通过自己的地址提供服务。团队中继需要访问密钥，这样只有你的工作服务器才能创建房间。生成一次密钥，然后用它启动中继。中继在服务器的 `127.0.0.1` 上监听：

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   将 `10.0.0.5:8080` 换成实际供大家访问的地址。数据文件夹应只允许运行中继的用户读取。

2. **通过普通 http 在私有地址上提供服务。** 可以使用任何支持转发 `Host` 请求头和 WebSocket 的反向代理。在 Caddy 中，使用 `http://` 地址会关闭自动 https：

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   在内网笔记本上运行 `curl http://10.0.0.5:8080/v1/info`，响应中应包含 `"afar":1` 和 `"app"` 字段。如果缺少 `"app"`，表示中继没有可提供的应用，普通 http 方案无法使用（见下表）。

3. **将访问密钥和下一步中的地址一并提供给每台工作服务器**，每台只需配置一次（见[部署指南中的访问密钥](deploy.md#用访问密钥限制谁能创建房间)）。手机无需此密钥。

4. **将每台工作服务器指向中继。** 可以任选一种方式：
   - 在 `~/.claude/settings.json` 的 `env` 段中添加 `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`。
   - 输入 `/afar relay`，选择 **Other** 并输入 `http://10.0.0.5:8080`。
   - 请 Claude 使用该地址的中继（`relay_setup` 工具），它会在更改前询问你。

   随后 `/afar status` 和 `/afar relay` 都会显示“Plain http on a private network”。

5. **与每部手机或笔记本配对。** `/afar` 显示二维码和指向 `http://10.0.0.5:8080/#...` 的链接。该地址打开中继自带的应用。由于浏览器会阻止 https 页面访问普通 http 中继，配对不会打开 Afar 托管的 https 应用。在手机上，请用**系统相机**扫码。Afar 内置的扫码按钮需要 https。在笔记本上可以直接打开链接，或打开 `http://10.0.0.5:8080`，选择**用链接配对**并粘贴链接。最后将手机上显示的 6 位数字码输入电脑。

6. **首次打开。** 应用会提示一次当前使用的是普通 http。之后，设置中会保留一个小标记，显示该地址。

## 地址规则

Afar 仅允许以下主机使用普通 http，其他地址必须使用 https。mod（`relayBase`）、配对链接（`packages/protocol/src/ticket.ts`）、`relay.move` 和应用共用 `packages/protocol/src/private-http.ts` 中的规则。`scripts/afar-server.sh --relay`（`relay_address`）中也使用同一份地址列表和写法，因此更改时要同步更新。

| 类型 | 允许的地址 |
|---|---|
| 环回地址 | `127.0.0.0/8`、`[::1]`，以及 `localhost` 和 `*.localhost` 这类名称（见下文） |
| IPv4 私有地址段 | `10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`100.64.0.0/10`、`169.254.0.0/16` |
| IPv6 | 唯一本地地址 `fc00::/7`，链路本地地址 `fe80::/10` |
| 主机名 | 单个不含点的标签（如 `relay`），或以 `.local`、`.lan`、`.internal`、`.intranet`、`.corp`、`.home.arpa` 或 `.localhost` 结尾的名称 |

按输入时的写法检查地址，不使用浏览器重写后的形式：

- **协议**：必须是小写的 `http://`。始终允许 `https://`。
- **普通 http 的中继地址**中，任何位置都不能有 `?`、`#` 或 `@`。（配对链接将票据放在 `#` 之后，因此只检查主机。）
- **端口**：省略，或使用 `:` 后跟数字。
- **主机**：统一按小写比较。
- **IPv4**：只接受四段点分十进制，每段从 `0` 到 `255`，不能带前导零。不接受 `010.0.0.1`（八进制）、`0x0a.1` 和 `0x0a000001`（十六进制）、`10.1`（简写）或 `167772161`（单个数字），因为浏览器会将它们解释为其他形式的地址。
- **IPv6**：使用方括号，内部仅限十六进制数字和冒号，第一组要写全。例如 `[fd12:3456::1]`、`[fc00::1]`、`[fe80::1]`，以及必须按原样书写的 `[::1]`。不接受 `[fc0::1]`、`[::ffff:10.0.0.1]` 或任何带点的形式。
- **主机名**：允许字母、数字、点和连字符。首尾不能有点或连字符，中间不能有空标签（`a..corp`），末尾不能有点（`relay.corp.`）。单个标签如果全为数字，或由 `0x` 和十六进制数字组成，浏览器会将其视为 IPv4 地址，因此不予接受。`0xrelay` 则是有效的主机名。

其他名称（`relay.example.com`、`relay.corp.test`）和所有公网 IP 地址都必须使用 https。

## 普通 http 支持哪些功能

| 普通 http 可用 | 需要 https |
|---|---|
| 用系统相机扫码或粘贴链接，然后用 6 位数字码配对 | 应用内扫码（浏览器不允许普通 http 页面使用相机） |
| 会话、实时更新、提示词、审批、图片 | 通知（普通 http 没有 service worker 和推送） |
| 设置、语言、主题 | 将 Afar 作为应用添加到主屏幕 |
| PIN 码应用锁（由协议自身的代码计算哈希，在手机上需几秒） | 通行密钥应用锁（面容 ID、指纹） |
| 网络允许时，手机与电脑之间的直连 | 离线打开应用（普通 http 每次访问都要从中继加载） |

## 安全说明

与使用 https 时一样，消息、标题、提示词、输出和图片均采用端到端加密。中继和网络中的其他人只能看到密文。普通 http 无法保护网页本身。可以篡改网络流量的人，例如控制了路由器、伪造 Wi-Fi 接入点或位于 VPN 路径上的人，可能会替换应用，读取你输入的内容。请只在可信的内网中使用普通 http 试用，日常使用请选择 https。

普通 http 中继只能通过它自己提供的应用访问。之前从 Afar 托管的 https 应用配对的手机无法自动跟随，因为浏览器会阻止 https 页面访问普通 http。请从中继地址重新配对。使用普通 http 应用的手机之后仍可切换到 https 中继。

## 切换到 https

以下两种方式都需要用户打开新的 https 地址，并在每部手机上重新配对一次，因为手机按配对时使用的地址保存密钥。

- **使用 Caddy 自带的证书颁发机构**（`tls internal`），无需域名。在内网服务器的 Caddyfile 中写入：

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  使用 `--allow-origin https://10.0.0.5:8443` 重启中继。然后在每部手机和笔记本上安装 Caddy 根证书（Caddy 数据文件夹中的 `pki/authorities/local/root.crt`）。在 iPhone 上，打开证书、安装描述文件，然后前往“设置 > 通用 > 关于本机 > 证书信任设置”，启用完全信任。在 Android 上，前往“设置 > 安全 > 安装证书 > CA 证书”。在笔记本上，将证书加入系统的受信任根证书。
- **使用具有有效证书的内部域名**，例如 `afar.corp.example.com`。可以使用公司 CA 签发的证书，也可通过 DNS 验证从公共 CA 获取证书。让 Caddy 或平时使用的反向代理指向 `127.0.0.1:8787`，将 `--allow-origin` 设为相应的 https 源地址，然后重启中继。

最后将工作服务器指向 https 地址（`AFAR_RELAY_URL`，或在 `/afar relay` 中选择 **Other**），并从该地址为每部手机重新配对，即可使用通知、安装应用和通行密钥锁。
