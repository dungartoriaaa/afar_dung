# 自建中继

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · **简体中文** · [日本語](../ja/self-hosted-relay.md) · [한국어](../ko/self-hosted-relay.md) · [Español](../es/self-hosted-relay.md) · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · [Deutsch](../de/self-hosted-relay.md) · [Français](../fr/self-hosted-relay.md)</sub>

在自己的 Linux 服务器上通过 `afar-core relay serve` 运行 Afar 中继。只需一个小程序，无需另装运行时或 Docker。它把房间数据保存在文件夹中，并通过自己的地址提供手机应用。整个团队可以共用一个中继。

有两种运行方式：

- **手动运行**：按下文操作，无需 root 权限，适合试用或单人使用。
- **作为 systemd 服务运行**：使用 `scripts/afar-team-relay.sh` 安装权限受限的服务，开机自动启动（[在自己的服务器上运行团队中继](deploy.md#在自己的服务器上运行团队中继)）。

运行中继的服务器和运行 Claude Code 的电脑可以是不同机器。示例中的 `10.0.0.5` 是服务器的私有地址，`relay.example.com` 是域名，请替换为自己的地址或域名。

## 1. 获取 afar-core

在服务器上，从 GitHub 最新的 `core-v*` 发行版下载 Linux 构建，并校验 SHA-256：

```sh
mkdir -p ~/afar && cd ~/afar
VERSION=0.1.0   # the latest core-v* release
ARCH=x86_64     # or aarch64
BASE=https://github.com/nk-batman21/afar/releases/download/core-v$VERSION
curl -fLO $BASE/afar-core-$ARCH-unknown-linux-musl
curl -fLO $BASE/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
mv afar-core-$ARCH-unknown-linux-musl relay-core && chmod 755 relay-core
```

## 2. 生成访问密钥

启动团队模式前必须设置 `RELAY_ACCESS_KEY`。密钥只需生成一次，请妥善保存，重启和更新时继续使用。每台电脑创建房间时都需要提供访问密钥，手机则使用自己的房间令牌。

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. 运行中继

任选以下一种方式。

### A. 在私有网络中使用 http

手机必须在同一网络中。普通 http 不支持通知或添加到主屏幕（[http 支持哪些功能](private-network.md)）。

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. 通过 Caddy 在域名上使用 https

先将域名指向服务器，并开放 80 和 443 端口。中继只在服务器本机监听，由 Caddy 处理 https。

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

将以下内容加入 `/etc/caddy/Caddyfile`，然后运行 `sudo systemctl reload caddy`：

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

第二个 `--allow-origin` 允许已打开 Afar 托管应用的手机使用你的中继。

## 4. 检查中继

在服务器上运行：

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

返回内容应包含 `"afar":1` 和 `"keyRequired":true`，日志应显示中继已就绪，可容纳至少数百个连接。然后在运行 Claude Code 的电脑上，对中继地址执行相同的 `curl`，也必须收到响应。

## 5. 连接电脑

在电脑上的 Claude Code 中输入：

```text
/afar relay use http://10.0.0.5:8788
```

（或 `https://relay.example.com`）。Afar 会检查中继能否响应，然后询问访问密钥。请粘贴 `relay.key` 的内容。密钥只保存在这台电脑上。

## 6. 配对

输入 `/afar` 并扫描二维码，或输入 `/afar pair link`，在浏览器中打开链接。通过 `/afar doctor` 可确认当前使用的中继。

## 故障排查

| 现象 | 解决方法 |
| --- | --- |
| `No Afar relay answers at ...`，且未提示输入密钥 | 电脑无法连接中继。在这台电脑上重新执行第 4 步。 |
| `Connection refused` | 中继没有运行（`ss -ltn` 没有列出该端口），或在其他地址监听（查看 `relay.log`）。重新执行第 3 步。 |
| `Connection timed out` | 防火墙阻止了该端口。例如可以执行 `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`。 |
| 配对页面停在 Loading，`relay.log` 显示 `connections capped at 0` | 可打开的文件数量上限过低。停止中继，运行 `ulimit -n $(ulimit -Hn)`，然后重新执行第 3 步。 |
| 重启后中继消失 | 手动启动的中继不会自动重启。请重新启动它，或使用 [systemd 脚本](deploy.md#在自己的服务器上运行团队中继)。 |

## 停止并移除中继

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

然后使用 `/afar relay` 让电脑切换到其他中继。

## 参数

`relay serve` 的所有参数（`--max-rooms`、`--max-connections`、`--rooms-per-hour`、`--trusted-proxy`）及对应的环境变量均列于 [deploy.md](deploy.md#在自己的服务器上运行团队中继)。
