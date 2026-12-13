# リレーのセルフホスト

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · [简体中文](../zh-CN/self-hosted-relay.md) · **日本語** · [한국어](../ko/self-hosted-relay.md) · [Español](../es/self-hosted-relay.md) · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · [Deutsch](../de/self-hosted-relay.md) · [Français](../fr/self-hosted-relay.md)</sub>

自分の Linux サーバーで `afar-core relay serve` を実行すると Afar のリレーを運用できます。必要なのは小さなプログラム 1 つで、別途ランタイムや Docker を用意する必要はありません。ルームはフォルダーに保存し、スマホアプリはリレー自身のアドレスで配信します。1 台のリレーをチーム全員で使えます。

起動方法は 2 つあります。

- **手動で起動する方法**を以下で説明します。root 権限は不要で、試験運用や個人での利用に向いています。
- **systemd サービスとして起動する方法**では、`scripts/afar-team-relay.sh` が権限を制限したサービスをインストールし、サーバーの起動時にリレーを立ち上げます（[自分のサーバーにチーム用リレーを設置する](deploy.md#自分のサーバーでチームのリレーを運用する)）。

リレーと Claude Code は別々のマシンで構いません。例ではサーバーのプライベートアドレスを `10.0.0.5`、ドメインを `relay.example.com` としています。実際の値に置き換えてください。

## 1. afar-core を入手する

サーバーで GitHub の最新の `core-v*` リリースから Linux ビルドをダウンロードし、SHA-256 を照合します。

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

## 2. アクセスキーを作成する

チームモードを起動するには、`RELAY_ACCESS_KEY` の設定が必要です。キーは一度だけ作成し、再起動や更新の際にも同じものを使ってください。各コンピューターはルームの作成時にこのキーを送信します。スマホはルーム固有のトークンを使います。

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. リレーを起動する

どちらかの構成を選びます。

### A. プライベートネットワーク内で HTTP を使う

スマホは同じネットワークに接続してください。HTTP では通知とホーム画面への追加は使えません（[HTTP で使える機能](private-network.md)）。

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. ドメインを使い、Caddy 経由で HTTPS を提供する

サーバーを指すドメインを用意し、ポート 80 と 443 を開放します。リレーはサーバー内だけで待ち受け、外部からの HTTPS 接続は Caddy が受け付けます。

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

次の設定を `/etc/caddy/Caddyfile` に追加し、`sudo systemctl reload caddy` を実行します。

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

2 つ目の `--allow-origin` によって、Afar が公開しているアプリを開いたスマホもこのリレーを利用できます。

## 4. 動作を確認する

サーバーで次を実行します。

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

応答に `"afar":1` と `"keyRequired":true` が含まれ、ログにリレーが準備完了で少なくとも数百の接続を受け付けられることが表示されるか確かめます。次に Claude Code を使うコンピューターからも、リレーのアドレスに同じ `curl` を実行し、応答が返ることを確認します。

## 5. コンピューターを接続する

コンピューターの Claude Code で次を入力します。

```text
/afar relay use http://10.0.0.5:8788
```

HTTPS の場合は `https://relay.example.com` を指定します。リレーが応答するとアクセスキーを求められるので、`relay.key` の中身を貼り付けます。キーはそのコンピューターにだけ保存されます。

## 6. ペアリングする

`/afar` で表示した QR コードを読み取るか、`/afar pair link` で表示したリンクをブラウザーで開きます。`/afar doctor` でこのリレーが使われていることを確認できます。

## トラブルシューティング

| 症状 | 対処方法 |
| --- | --- |
| `No Afar relay answers at ...` と表示され、キーを求められない | コンピューターからリレーに接続できていません。そのコンピューターから手順 4 を繰り返します。 |
| `Connection refused` | リレーが動いていない（`ss -ltn` にポートが出ない）か、別のアドレスで待ち受けています（`relay.log` を確認）。手順 3 をやり直します。 |
| `Connection timed out` | ファイアウォールがポートをブロックしています。たとえば `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp` で該当ネットワークからの接続を許可します。 |
| ペアリング画面が読み込み中のままで、`relay.log` に `connections capped at 0` と出る | 開けるファイル数の上限が低すぎます。リレーを停止し、`ulimit -n $(ulimit -Hn)` を実行して手順 3 をやり直します。 |
| サーバーの再起動後にリレーが起動しない | 手動で起動したリレーは自動起動しません。もう一度起動するか、[systemd スクリプト](deploy.md#自分のサーバーでチームのリレーを運用する)を使います。 |

## 停止と削除

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

続いて `/afar relay` で各コンピューターを別のリレーに切り替えます。

## オプション

`relay serve` のオプション（`--max-rooms`、`--max-connections`、`--rooms-per-hour`、`--trusted-proxy` とそれぞれの環境変数）は[デプロイガイド](deploy.md#自分のサーバーでチームのリレーを運用する)に掲載しています。
