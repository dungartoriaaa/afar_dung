# リレーとスマホアプリをデプロイする

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · [简体中文](../zh-CN/deploy.md) · **日本語** · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [Português (Brasil)](../pt-BR/deploy.md) · [Deutsch](../de/deploy.md) · [Français](../fr/deploy.md)</sub>

インターネットに公開するのは、リレー（Durable Objects を使う Worker）とスマホアプリ（別の Worker が専用のオリジンから配信する静的ファイル）の 2 つです。どちらも Cloudflare の無料プランで動きます。ほかに動かすサービスはありません。

前半では、手動または AI エージェントを使って自分のリレーを用意する方法を説明します。後半は、共有リレーとスマホアプリを運用するメンテナー向けの手順です。

## 自分のリレー

**実際に使うときは、自分のリレーを用意してください。** Afar からひとつの操作で設定でき、自分のコンピューターだけが無料で使えます。少し試したいときには、試験運用中の Afar の共有リレーも使えます。追加のインストールは不要で、ペアリングは 1 分ほどです。Cloudflare の無料プランを全員で共有するため、遅くなったり、一時的に使えなくなったりすることがあります。コンピューターに割り当てられた 1 日の利用枠を使い切ると、開いているスマホへのライブ更新は一時停止しますが、セッションの状態、承認要求とその回答、スマホからのメッセージは引き続き届きます。

おすすめは、手元のコンピューターと無料アカウントだけで始められる次の 2 通りです。**サーバーを置かずに、このコンピューターで動かす方法**では、コンピューター自身をリレーにして Tailscale Funnel で公開します。最も安定して長く使え、Cloudflare の利用枠を消費しません。必要なのは無料の Tailscale アカウントとコンピューター側への Tailscale のインストールだけです。スマホには何も入れません。どの方式でも、使う間はコンピューターをスリープさせずにおきます。OS 別の手順、Funnel の制限、エージェントに任せるためのプロンプトは [サーバーを使わない設定](no-server.md)を参照してください。**自分の Cloudflare 無料アカウントを使う方法**では、Afar が約 2 分でそのアカウントにリレーをデプロイします（後述）。チームや常時稼働のマシンには、Docker が動くサーバーも使えます。

### Afar からひとつの操作で設定する

まだスマホをペアリングしていないコンピューターで初めて `/afar` を開くと、QR コードより先にスマホからの接続方法（**How should your phone reach this computer?**）を聞かれます。最初の候補は、このコンピューターでリレーを動かせる場合はそのリレー、それ以外は自分の Cloudflare リレーです。試験運用中の共有リレー **Afar's shared relay (experimental)** は最後に表示されます。選択に応じて下表の手順が実行され、選んだリレーで QR コードが発行されます。ペアリング済みの場合は、`/afar` パネルの **Relay** 行で **Make it unlimited** を押します。この行はペアリング完了後の画面と **Setup** タブにあります。`/afar relay` と入力するか、Claude に「自分専用の Afar リレーを設定して」と頼んでもかまいません。Claude は mod の `relay_setup` ツールを呼び出します。使用中のリレーと今日の利用量が表示され、接続方法をひとつ尋ねられます。承諾するまで処理は始まりません。選んだ項目に応じて次のように進みます。

| 選択肢 | 選択後の動作 |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)**<br>このコンピューターで動かす（サーバー不要、Tailscale Funnel。常に先頭に表示） | Tailscale にサインイン済みなら、承諾後に Afar がここで `afar-core relay serve` を起動し、ログイン時に毎回起動するよう設定します。`tailscale funnel --bg 8788` で公開し、スマホの接続先を `https://<machine>.<tailnet>.ts.net` に切り替えます。Tailscale がなければこの OS 用のインストールコマンドを、未サインインならサインイン方法を、Funnel が無効なら有効化するリンクを表示します（[設定手順](no-server.md)）。 |
| **Run my own relay here, reachable through my Tailscale**<br>ここで自分のリレーを動かし、Tailscale 経由で接続する（Docker と起動中の Tailscale が見つかった場合） | [サーバーの設定手順](#自分のサーバーや常時稼働のコンピューターを使う)に沿って、アクセスキーを非公開の環境変数ファイルに保存し、Docker でリレーを起動します。HTTPS アドレスには Tailscale Funnel を使います。 |
| **Run my own relay here**<br>ここで自分のリレーを動かす（Docker があり、Tailscale がない場合） | [サーバーの設定手順](#自分のサーバーや常時稼働のコンピューターを使う)に沿って、キーファイルを指定してコンテナを起動し、**Other** に HTTPS アドレスを入力します。 |
| **My own Cloudflare relay (free, about 2 minutes)**<br>自分の Cloudflare リレーを使う（無料、約 2 分） | 承諾後は Afar が設定します（後述）。ブラウザーで Cloudflare にサインインすると、Afar がそのアカウントにリレーをデプロイし、アクセスキーを設定します。応答を確認してからスマホを移します。 |
| **My own server or always-on computer**<br>自分のサーバーか常時稼働のコンピューターを使う（ここに Docker がない場合） | サーバー側の手順を案内し、その後でアドレスの入力を求めます（後述）。 |
| **I already have a relay address**<br>すでにあるアドレスを使う | **Other** に入力します。 |
| **Keep the shared relay**<br>共有リレーを使い続ける | 今の設定を維持します。 |

Afar はそのアドレスの `GET /v1/info` がスマホアプリからの接続を許可する Afar リレーとして応答することを確認し、ペアリング済みのスマホを移します。スマホで次に Afar を開いたときに切り替わるので、QR コードを読み取り直す必要はありません（[移行の仕組み](../dev/architecture.md#self-hosting)）。7 日以内に開かなかったスマホは再度ペアリングしてください。`/afar relay use <https address>` と `/afar relay reset`（共有リレーに戻す）でも、選択画面を経由せずに同じ操作ができます。スマホの接続先が `AFAR_RELAY_URL` に指定したリレーに切り替わった後は、その設定が優先されます（後述）。

### 自分のドメインでスマホアプリを配信する

自分のリレーはスマホアプリも配信します。QR コードはリレー自身のアドレス（`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`、サーバーのドメイン、または `https://<machine>.<tailnet>.ts.net`）でアプリを開くので、Afar がホスティングするアプリに依存しません。配信するのはホスティング版と同じビルドです。リレーと一緒にデプロイされ、追加設定は不要です。詳しくは [リレーからアプリを配信する仕組み](../dev/architecture.md#the-app-on-a-relay-of-your-own)を参照してください。

1. 上のいずれかの方法でリレーを設定します。Afar からの設定、`pnpm deploy:own-relay --access-key`、キーファイルを指定して起動する Docker イメージのいずれでもかまいません。
2. `/afar` と入力するか、**New code** を押します。パネルの QR コードの下に **The app now loads from your own address: &lt;host&gt;** と表示されます。
3. QR コードを読み取ってペアリングします。iPhone では、そのアドレスから Afar をホーム画面に追加します。

ペアリング済みのスマホは、インストール元のアドレスを維持したまま、これまでどおりリレーの変更に追従します。新しいアドレスからも Afar を追加したい場合は、スマホで開いてホーム画面に追加し、新しいコードでペアリングしてください。後から Afar が設定するリレーも、以前のアドレスでペアリングしたスマホを受け入れます。

うまくいかないときは、次の点を確認してください。

- **QR コードがまだホスティング版を開く。** `curl <relay>/v1/info` の応答に `"app"` があるか確認します。なければ、ヘルパーが使えず Cloudflare リレーにアプリが同梱されなかった（その旨が 1 行で表示されるので再設定）、Docker イメージが古い（もう一度 pull）、またはプロキシの背後でリレーをサブパスに置いている可能性があります。アプリにはアドレスのルートが必要です。`AFAR_APP_ORIGIN` を設定している場合はそちらが優先されます。
- **プロキシの背後にあるサーバーでアプリが `origin-refused` を返す。** プロキシは元の `Host` ヘッダーを渡すか、`X-Forwarded-Host` を設定する必要があります。Caddy は両方を行います。nginx では `proxy_set_header Host $host;` を追加してください。
- **手動で運用しているリレーへスマホを移すと「does not let the phone app in」と表示される。** そのリレーの `ALLOWED_APP_ORIGINS` に、Afar が示すアドレス（ホスティング版アプリと各スマホがペアリングしたアドレス）をカンマ区切りで設定し、もう一度試してください。

### Afar に自分の Cloudflare アカウントを設定してもらう

Afar は同梱のリレーをプラグインのデータフォルダーに書き出します。共有リレーと同じ Worker で、プラグインの `relay-bundle/` に `wrangler.toml` と一緒に入っています。2 つの Durable Objects とそのマイグレーションを含み、コンピューターごとの利用枠はありません。そのフォルダーで `npx --yes --ignore-scripts wrangler@4.164.0` を実行し、Cloudflare のツール Wrangler を起動します。`relay/package.json` が指定するリリースを取得するだけで、デプロイに不要なパッケージのインストールスクリプトは一切実行しません。

1. `afar-relay-` に英数字 6 文字を付けた固有名で `wrangler deploy` を実行します。スマホアプリは Worker の静的アセットとして一緒にデプロイされます。ファイルを書き出すのは Afar のヘルパーで、そのヘルパーに含まれるビルドを使います。Wrangler が未サインインなら `wrangler login` がブラウザーで Cloudflare を開きます。サインインするか無料アカウントを作成すると、デプロイを再試行します。サインイン情報は Wrangler が管理し、Afar が読み取り、表示、保存することはありません。
2. Cloudflare アカウントが複数ある場合は Afar がどれを使うか尋ねます。Worker を初めてデプロイするアカウントには無料の `workers.dev` 名が必要です。Afar が案内する Cloudflare のページで名前を選ぶと、デプロイを再試行します。
3. Afar は Wrangler が表示したアドレス `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev` の応答を待って、アクセスキーの設定を確認します。新しい `workers.dev` 名が使えるようになるまで数分かかることがあります。初回は Afar がキーを生成し、Worker のシークレット `RELAY_ACCESS_KEY` に設定します。`/v1/info` が `"keyRequired": true` を返すようになってから、このコンピューターにキーを保存し、スマホの接続先を移します。更新時にリレーがキーを要求し、Afar にそのキーが保存されていれば、同じキーを使い続けます。既存のルームは引き続きそれぞれのトークンを使います。
4. Wrangler のサインイン情報はこのコンピューターに残り、Cloudflare アカウント全体を管理できます。Afar が再び必要とするのはリレーの更新時だけなので、最後に Wrangler のサインアウト用コマンド `npx --yes --ignore-scripts wrangler@4.164.0 logout` を案内します。

Node 22 以降が必要です。なければ Afar が 1 行で知らせ、[**Deploy to Cloudflare**](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) ボタン（リポジトリ公開後に使用可能）と Docker を使う手順を案内します。セットアップをやり直すと、同じ Worker が現在の Afar に含まれるリレーに更新されます。

Cloudflare 無料プランの 1 日の上限は、Worker が 100,000 リクエスト（[Workers の制限](https://developers.cloudflare.com/workers/platform/limits/)）、Durable Objects が 100,000 リクエスト、実行時間 13,000 GB 秒、読み取り 500 万行、書き込み 100,000 行です。ストレージは 5 GB です（[Durable Objects の料金](https://developers.cloudflare.com/durable-objects/platform/pricing/)）。1 日の利用枠は 00:00 UTC にリセットされ、上限に達するとそれまでリクエストが失敗します。追加請求はありません。自分のリレーでは 1 日分の枠をすべて使えます。共有リレーのコンピューター 1 台分の約 3 倍です。Workers Paid プランには日ごとの上限がなく、月間の利用枠も増えます（同じリンクを参照）。自分のサーバーを使う場合、Cloudflare の制限はありません。リレーは `DAILY_REQUEST_BUDGET` に対する当日の使用量を数え、80% に達すると警告します。

### 自分のサーバーや常時稼働のコンピューターを使う

サーバーと Afar を使うコンピューターで、それぞれ次の設定を行います。

**サーバー側**には Docker が動く常時稼働のマシンを用意します。

1. 自分が管理するディレクトリに、自分だけが読み書きできるキーファイルを一度だけ作成します。更新時にも使うので保管してください。

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   このファイルを指定してリレーを起動します。そのマシンのローカルポート 8787 でのみ待ち受け、データはボリュームに保存します。サーバーを再起動するとリレーも自動で

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   イメージはリレーのリリースごとに公開されます（後述）。初回リリース前は、チェックアウトしたソースから `docker build -f relay/Dockerfile -t afar-relay .` でビルドしてください。

2. 次のいずれかの方法で、変わらない HTTPS アドレスを割り当てます。

   - **Caddy** を使うには、ドメインの DNS をサーバーに向け、ポート 80 と 443 を開いて `caddy reverse-proxy --from relay.example.com --to localhost:8787` を実行します。証明書は Caddy が取得します。WebSocket を転送できるほかのリバースプロキシも使えます。
   - **名前付きの Cloudflare Tunnel** を使うには、Cloudflare で管理する自分のドメインが必要です。ダッシュボードで `http://localhost:8787` に転送する公開ホスト名を持つトンネルを作り、表示された `cloudflared tunnel run --token <token>` コマンドを実行します（[トンネルの作成](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)）。
   - **Tailscale Funnel** なら、独自ドメインを用意せず、固定の `*.ts.net` 名を使えます。`tailscale funnel --bg 8787` を実行してください。tailnet で HTTPS と `funnel` 属性を有効にしておく必要があります（[Tailscale Funnel](https://tailscale.com/kb/1223/funnel)）。

   クイックトンネル（`cloudflared tunnel --url` で取得する `trycloudflare.com` のアドレス）は使わないでください。起動のたびにアドレスが変わるため、再起動後にスマホからリレーに接続できなくなります（[クイックトンネル](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)）。

3. HTTPS アドレスの `/v1/info` が `"keyRequired": true` を返すことを確認し、そのアドレス（`https://relay.example.com` または `https://<machine>.<tailnet>.ts.net`）をコピーします。

**Afar を使うコンピューター側**で `/afar relay` を開き、**Other** にアドレスを入力します。キーを求められたら、サーバーの `relay.env` にある `RELAY_ACCESS_KEY=` の右側の値を入力してください。スマホは自動で切り替わります。

自分のサーバーには Cloudflare の上限がありません。Docker イメージではリレー全体とコンピューターごとの 1 日の上限を無効にしているため（`DAILY_REQUEST_BUDGET=0`、`ROOM_DAILY_BUDGET=0`）、利用枠が原因でリクエストが待たされることはありません。チームで 1 台のサーバーを使うなら、[afar-core](#自分のサーバーでチームのリレーを運用する) のほうが少ないリソースで動きます。

### ドメインを使わず社内ネットワークで運用する

試験運用なら、社内サーバーの `http://<private-ip>:<port>` にリレーを置き、ドメインも証明書も用意せずに試せます。業務サーバーの接続先をそのリレーに設定し、社内ネットワーク上のスマホやノート PC でリレーが配信するアプリを開きます。メッセージはエンドツーエンドで暗号化されますが、ページ自体は保護されません。通知、インストール、アプリ内のカメラ読み取り、パスキーロック、オフライン利用には HTTPS が必要です。手順、Afar が平文の HTTP で受け付けるプライベートアドレスの一覧、HTTPS への移行方法は [プライベートネットワークのガイド](private-network.md)を参照してください。

### アクセスキーでチームのリレーを保護する

自分で用意したリレーにルームを作るには、どの方式でもキーが必要です。スマホはペアリング用のチケットとルームのトークンを使います。キーの設定前に作成したルームもそのまま使えます。

- **このコンピューターで Tailscale Funnel を使う場合**、Afar がローカルのシークレットを作成します。ルームを作成できるのは、ループバックポートに直接接続してそのシークレットを提示したプログラムだけです。Funnel 経由で転送された作成要求は拒否されます。
- **自分の Cloudflare アカウントを使う場合**、セットアップ時に Afar が Worker のシークレットを設定し、このコンピューターに保存します。クローンしたソースから自分でデプロイする場合は、初回に `pnpm deploy:own-relay --access-key` を実行します。キーはターミナルに一度だけ表示されます。手動でデプロイした Worker には、その Worker の所有アカウントで `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` を実行し、`RELAY_ACCESS_KEY` を設定します。
- **自分のサーバーを使う場合**、Docker は上で作成した非公開の環境変数ファイルからキーを読み込みます。`afar-core relay serve --team` の起動には `RELAY_ACCESS_KEY` が必要です。チーム用のインストーラーを使うとキーが自動で生成されます。

サーバーまたは手動でデプロイした Worker の場合は、各コンピューターの `/afar relay` で **Other** を選び、アドレスを入力します。リレーの `GET /v1/info` が `"keyRequired": true` を返すと、Afar がそのコンピューターでキーの入力を求めます。`relay_setup` を使う場合も Afar のダイアログに入力してください。無人で設定する場合は、そのコンピューターの非公開の環境変数に `AFAR_RELAY_URL` と `AFAR_RELAY_KEY` の両方を設定します。

**`AFAR_RELAY_KEY`** は `AFAR_RELAY_URL` が指定するリレーのアクセスキーで、そのリレーにだけ送られます。サーバーのセットアップに `--relay <url> --relay-key <key>` を指定すると、この 2 つの変数として Claude Code に渡されます。`/afar relay` で入力したキーは、リレーのアドレスごとに、ルームのトークンと一緒に Afar 専用のストアに保管されます。キーを送るのは、そのコンピューターが対象のリレーでルームを作成するとき（初回のペアリング、移行、復旧）だけです。ペアリング用の QR コードやリンク、スマホ、会話記録、ログには入りません。

リレーがキーを拒否すると、ルームの作成は中止されます。Afar は保存していたキーを破棄し、再入力の方法を 1 行で表示します。リレーはキーを一定時間で比較し、キーがなければ `relay-key-required`、誤っていれば `relay-key-wrong` を付けて `401` を返します。1 つのアドレスからの作成数が 1 時間の上限を超えると、その時間枠が終わるまで `429 rate-limited` を返します。キーを使うリレーの上限は既定で 600 件なので、オフィスのアドレスを共有するチームでも同時に使い始められます。`RELAY_ROOMS_PER_HOUR` で件数を変更でき、0 は無制限です。Worker は誤ったキーの試行も件数に含めます。`afar-core relay serve` は 1 時間に 12 回誤ったキーを送ったアドレスも制限します。キーを変更するには、リレーに新しいキーを設定し、各コンピューターに配ります。既存のルームは固有のトークンで動き続けます。

### 自分のサーバーでチームのリレーを運用する

チームで社内サーバーを 1 台使うなら、`afar-core relay serve --team` が適しています。5 MB のプログラムひとつで動き、Docker もランタイムも要りません。ルームはフォルダーに保存され、同梱のスマホアプリをリレー自身のアドレスから配信します。試験運用では社内ネットワークから `http://<private IP>:<port>` でアクセスします。後で同じリレーを Caddy の背後に置き、ドメインと HTTPS に切り替えると、スマホも自動で追従します。

1. **マシンのサイズを決めます。** ノート PC での[測定](../dev/architecture.md#many-computers-on-one-relay)では、200 台のコンピューターがそれぞれ 3 台のスマホに同時配信しても、CPU 使用量は 0.34 コア分、メモリは 21 MB（ピーク時 29 MB）でした。コンピューター 50 台では 0.09 コア分と 12 MB です。開いているソケットごとに約 15 KB とファイル 1 個、使用中のルームごとにさらにファイル 1 個を消費します。利用量の多いユーザーが 30～40 人でも、1 vCPU、メモリ 512 MB、ディスク 2 GB の小さな VM で十分です。ルームごとのメールボックス上限は 20 MB で、スマホで閲覧中はほとんど保存されません。OS は systemd を使う Linux、アーキテクチャは x86-64 または ARM64 です。
2. **Linux 用の afar-core を用意します。** 次のスクリプトは固定されたリリースをダウンロードし、SHA-256 を照合します。最初の `core-v*` リリースがスクリプトに指定されるまでは、スマホアプリを同梱して自分でビルドし、そのパスを渡します。`pnpm -C packages/protocol build && pnpm -C web build`、続いて `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl`（または `aarch64-unknown-linux-musl`）を実行し、`target/<target>/release/afar-core` をサーバーにコピーしてください。
3. **スクリプトを実行します。** サーバーにチェックアウトしたソースから root 権限で実行します。社内で試す場合は、サーバーのプライベートアドレスを指定します。

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   `--bind` を省略すると、サーバーが外向きの通信に使うプライベートアドレスを選びます。`--bind 0.0.0.0` はすべてのアドレスで待ち受けますが、案内に使うアドレスは同じです。スクリプトはプログラムを `/usr/local/bin` にインストールし、ログインできないシステムユーザー `afar-relay` を作成します。アクセスキーを `/etc/afar-relay/relay.env` に一度書き込み（`umask 077`、モード 0600、root のみアクセス可）、`afar-relay.service` を起動します。起動オプションは `--team`、ルームの保存先は `/var/lib/afar-relay`（`StateDirectory`）、ファイル数の制限は `LimitNOFILE=65536` です。Linux ケーパビリティは付与せず、システムを読み取り専用にし、専用の `/tmp` とシステムコールフィルターを使います（`systemd-analyze security` の評価は 1.4、OK）。`GET /v1/health` の応答を待ってから、そのまま使える 2 通りの構成（平文 HTTP、または Caddy 経由の HTTPS）をキーと一緒に表示します。再実行してもキーとルームは保持され、相違点があるときだけ設定を更新してリレーを再起動します。
4. **キーを管理します。** コンピューターがルームを作るときに使います。スマホには不要です。`sudo cat /etc/afar-relay/relay.env` で値を確認できます。変更するにはキーの行を削除し、スクリプトを再実行して、各コンピューターに新しいキーを配ります。既存のルームは引き続き動作します。
5. **各コンピューターに接続先を一度設定します。** `~/.claude/settings.json` の `env` ブロックに `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"` を追加します。または `/afar relay` で **Other** を選び、アドレスを入力して、求められたらキーを入力します。サーバーのセットアップでは `--relay http://10.0.0.5:8787 --relay-key <key>` を指定できます。社内ネットワークのスマホは同じアドレスでアプリを開きます。プライベートアドレスの平文 HTTP で使える機能とスマホや mod での条件は、[プライベートネットワークのガイド](private-network.md)を参照してください。
6. **後から独自ドメインの HTTPS に切り替えます。** `relay.example.com` の DNS をサーバーに向け、Caddy をインストールして `sudo ./scripts/afar-team-relay.sh --domain relay.example.com` を実行します。リレーは 127.0.0.1 だけで待ち受け、Caddy の `X-Forwarded-For` を信頼します（`--trusted-proxy 127.0.0.1`）。そのため、アドレスごとの制限は Caddy 単位ではなく実際のクライアントごとに適用されます。`/etc/caddy/Caddyfile` に次を追加します。

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   続いて `sudo systemctl reload caddy` を実行します。`/afar relay use https://relay.example.com`（または新しい `AFAR_RELAY_URL`）でコンピューターの接続先を移します。スマホは再スキャンせずに追従します。
7. **動作を確認します。** `curl http://10.0.0.5:8787/v1/health` は `ok` とともにルーム数と接続数、それぞれの上限を返します。ログは `journalctl -u afar-relay` で確認できます。更新や再起動でリレーを起動し直すと（`systemctl restart afar-relay`）、メモリ上の内容を保存し、各ソケットに再接続を促して（切断コード 1012）、すべてのルームを復元します。スマホとコンピューターは数秒以内に再接続します。

| フラグ | 環境変数 | 既定値 | 動作 |
| --- | --- | --- | --- |
| `--team` | | オフ | ほかのコンピューターがルームを作成するにはアクセスキーが必要 |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` または `::` を指定すると全アドレスで待ち受ける |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64、チームは 2,000 | 超過時は `409 room-cap` |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256、チームは 10,000 | 起動時に開けるファイル数の上限をハードリミットまで引き上げる（macOS が拒否した場合は 10,240）。ルーム数と接続数を両方確保できない場合は、256 接続を維持するために先にルーム数を減らし、その旨を 1 行で表示する。16 接続を確保できない場合は `ulimit -n` と `LimitNOFILE` を示すエラーで停止する |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12、キーありは 600 | 接続元アドレスごとの上限。0 は無制限 |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | なし | ここに指定した接続元の `X-Forwarded-For` だけをクライアントのアドレスとして使う |
| | `RELAY_ACCESS_KEY` | なし | `--team` での起動に必須 |

**afar-core と TypeScript リレーの選び方。** 自分で運用するサーバーには `afar-core relay serve --team` が適しています。コンピューター 50 台にスマホ各 3 台の構成で、Claude Code がテキストを出力してからスマホが受信するまでの時間は p50 / p95 で 145 / 267 ms、200 台に各 3 台では 148 / 271 ms でした。使用量は CPU が 0.1～0.34 コア分、メモリが 12～29 MB です。共有版と同じコードの TypeScript リレーを `workerd`（Docker イメージ）で動かした場合は、50 台に各 3 台で 221 / 1,082 ms、0.64 コア分、211 MB でした。こちらには Docker が必要です（[測定の詳細](../dev/architecture.md#many-computers-on-one-relay)）。サーバー不要の Cloudflare 無料プランで使う場合や、チームがすでに Docker でサービスを運用している場合には TypeScript リレーを選べます。

### AI エージェントに設定を任せる

ここまでの設定は、エージェントに普段の言葉で頼んでも進められます。

**Afar をインストールした Claude Code の場合。** mod は Claude に 3 つのツールを提供します。`relay_status` は使用中のリレー、当日の使用量、このコンピューターの割り当てを確認します。`relay_setup` はパネルのボタンと同じ設定を行います。`relay_setup_here` はサーバーを使わず、このコンピューターにリレーを設定します（[エージェントに任せる手順](no-server.md#ai-エージェントに設定を頼む)）。どちらの設定ツールも、変更前にコンピューター上で確認を求めます。次のいずれかを貼り付けてください。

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

**mod のツールを使わず、クローンしたソースから設定する場合。** 自分のターミナルで `pnpm install`、続いて `pnpm deploy:own-relay --access-key` を実行します。Wrangler がサインイン用にブラウザーを開くことがあります。コマンドはリレーのアドレスとキーを一度だけ表示します。両方を Afar のリレー設定ダイアログに貼り付けてください。または、このコンピューターの非公開の環境変数に `AFAR_RELAY_URL` と `AFAR_RELAY_KEY` を設定し、Claude Code を再起動します。キーはチャットに貼り付けないでください。後から更新するには、同じ Worker 名を指定して `pnpm deploy:own-relay --name=afar-relay-xxxxxx` を実行します。既存のシークレットはそのまま使えます。

次回の起動時、`AFAR_RELAY_URL` がスマホの現在の接続先と異なるリレーを指していれば、Afar はコンピューター上にそのアドレスを表示して移行を確認します。リポジトリに含まれるプロジェクトの `.claude/settings.json` にもこの変数を書けるため、本人の承諾があるまでは何も移しません。

承諾前や、応答できる人がいない環境（`claude -p`、SDK のプログラム、バックグラウンドホスト）では、コンピューターはスマホと同じリレーを使い続けます。`/afar status` には変数で指定したリレーが別に表示されます。承諾後、Afar は `GET /v1/info` の応答から、接続先がスマホアプリを許可する Afar リレーであることを確認します。その後、ペアリング済みスマホを暗号化した手順で移し、会話記録に 1 行残します。結果は保存されるため、再確認はありません。拒否した場合もそのアドレスに対する回答を記録しますが、後から `/afar relay use <address>` で移行できます。共有リレーやローカルの `http://` アドレスにはこの動作は適用されません。リレーがまだ応答しなければ Afar は現在の接続先を維持し、その旨を伝え、次回の起動時に再確認します。

## 共有リレーとスマホアプリの運用（メンテナー向け）

### 1. Cloudflare にサインインする

```sh
pnpm --filter @afar/relay exec wrangler login
```

ブラウザーが開き、Cloudflare アカウントで Wrangler の利用を許可するよう求められます。この操作に支払い方法の登録は不要です。

### 2. リレーをデプロイする

```sh
pnpm deploy:shared-relay
```

このコマンドは `pnpm deploy:relay` にコンピューターごとの 1 日の枠（`ROOM_DAILY_BUDGET=30000`、[見積もりの根拠](../../relay/README.md#budget-and-storage)）を設定したものです。自分のリレーではこの枠を設定しません。Wrangler が `https://afar-relay.<account>.workers.dev` のようなアドレスを表示します。ブラウザーで開くと、Afar のリレーが稼働中であることを知らせる短いページが表示されます。

### 3. スマホアプリをデプロイする

次のコマンドでビルドして公開し、以後も `web/` を変更するたびに実行します。`web/wrangler.toml` を使い、`web/dist` を静的アセットとしてデプロイします。Cloudflare は新しい静的サイトを Workers から配信します。`relay/` から `wrangler pages project create` を実行すると、リレーがアプリ名でもう一度デプロイされてしまうので、Pages のそのコマンドは使わないでください。

```sh
pnpm deploy:web
```

Wrangler がアプリのアドレス `https://afar-app.<account>.workers.dev` を表示します。ブラウザーでどのパスにアクセスしても `index.html` を返す設定（`not_found_handling`）なので、`/settings` やセッションへのリンクも再読み込みできます。ビルドにはコンテンツセキュリティポリシーを指定した `_headers` が含まれており、そのアドレスをそのままスマホで使えます。

**アプリのオリジンは固定してください。** 各スマホのキーはそのオリジンに保存されます。後でアプリのアドレスを変えると、すべてのスマホでペアリングをやり直すことになります。独自ドメインを使う予定なら、誰かがペアリングする前に `afar-app` Worker に割り当てます。

### 4. アプリからリレーへの接続を許可する

リレーは一覧にあるアプリのオリジンからのブラウザーリクエストだけを受け付けます。アプリのアドレスを指定してもう一度デプロイします。

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

設定を保持するには、同じ値を `relay/wrangler.toml` の `[vars]` に追加し、コミットします。

### 5. プラグインの接続先を設定する

デプロイ先をプラグインに組み込む前に試すには、両方のアドレスを指定して Claude Code を起動します。

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

Windows PowerShell では、先に `$env:AFAR_RELAY_URL = "..."` と `$env:AFAR_APP_ORIGIN = "..."` を設定します。次に `/afar` を入力すると、デプロイ済みのアプリを開く QR コードが表示されます。

動作を確認したら、両方のアドレスを `plugin/src/config.ts` の `PUBLIC` に書き込みます。以後、インストールしたプラグインは設定なしでこのアドレスを使います。

## リレーのイメージをリリースする

`/afar relay` と上記の手順で使うイメージは、タグを基に **Release the relay image** ワークフロー（[ワークフロー定義](../../.github/workflows/release-relay.yml)）が公開します。

1. `relay/package.json` の `version`（リレーが `/v1/info` で返すバージョン）を設定し、コミットして `main` をプッシュします。
2. `git tag relay-v0.1.0` と `git push origin relay-v0.1.0` を実行します。タグが `relay/package.json` のバージョンと一致しなければワークフローは停止します。
3. ワークフローは x86-64 と ARM のランナーでそれぞれイメージをビルドし、`/v1/info` が応答することを確認して、両方のアーキテクチャ向けに `ghcr.io/nk-batman21/afar-relay:0.1.0` と `:latest` を公開します。
4. 初回のみ、GitHub でパッケージの設定を開いて公開にします。公開しないと、`docker run` でイメージを取得するのにログインが必要です。

## afar-core をリリースする

Chrome 用のヘルパーは GitHub リリースで配布し、mod がダウンロードして検証します（[配布の仕組み](../dev/chrome-link.md#distribution)）。

1. `core/Cargo.toml` の `version` を新しいバージョンに設定し、コミットして `main` をプッシュします。
2. そのコミットにタグを付けてプッシュします。タグが `core/Cargo.toml` のバージョンと異なると、ワークフローは停止します。

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. リポジトリの **Actions** タブで **Release afar-core** の完了を待ちます。リリース `core-v0.2.0` には 6 つの `afar-core-<target>` ファイルと `SHA256SUMS` が含まれます。
4. mod が使うバージョンを固定し、ビルドし直します。

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. `plugin/src/browser/core-release.ts` と `plugin/hooks/register.js` を一緒にコミットします。それ以降、`/afar chrome connect` がそのリリースをダウンロードします。
6. `scripts/afar-team-relay.sh` にも同じリリースを指定します。`PIN_VERSION`、`PIN_BASE_URL`（末尾が `/` のリリースダウンロードアドレス）と、`SHA256SUMS` にある `afar-core-x86_64-unknown-linux-musl` と `afar-core-aarch64-unknown-linux-musl` の SHA-256 を設定します。以降、スクリプトは `--binary` なしでインストールできます。

リリースせずにビルドを試す場合は、**Run workflow** で手動実行します。同じファイルがワークフローのアーティファクトとしてアップロードされます。

テストビルドではプラグインにヘルパーを同梱するので、どの OS も同じ手順でインストールできます（[配布の仕組み](../dev/chrome-link.md#distribution)）。`afar-core-<target>[.exe]` と `afar-net-<target>[.exe]` という名前でヘルパーファイルを同じフォルダーに置きます。`plugin/` で `node scripts/pin-bundle.mjs <that folder>`、`node scripts/build.mjs` の順に実行し、パッケージ化したプラグインの `bin/` にも同じファイルをコピーします。テスターは `claude plugin marketplace add <folder>/afar` と `claude plugin install afar@afar` を実行します。このテスト用の固定設定はコミットしないでください。`pin-core.mjs` がリリース用の設定で上書きします。

## 任意の設定：直接接続できないスマホのための TURN

必要になるのは直接接続機能のリリース後です。TURN 用の環境変数とシークレットは [リレーの README](../../relay/README.md#cloudflare-setup) にあります。TURN を有効にする前に Cloudflare で支払い方法の登録を求められることがあります。リレーは使用量を監視し、月間の無料枠 1,000 GB に達するよりも十分早く認証情報の発行を止めます。
