# サーバー上の Claude Code をブラウザーから使う

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · [简体中文](../zh-CN/server.md) · **日本語** · [한국어](../ko/server.md) · [Español](../es/server.md) · [Português (Brasil)](../pt-BR/server.md) · [Deutsch](../de/server.md) · [Français](../fr/server.md)</sub>

利用者ごとに Linux サーバーを 1 台用意し、そのサーバーで Claude Code のサインイン画面から本人の Claude アカウントにサインインします。初期設定を済ませれば、あとはターミナルを開く必要はありません。Afar を使えば、ブラウザーやスマホから Claude Desktop と同じ感覚で操作できます。セッションはサーバー上で動くので、ノート PC を閉じても作業は続きます。

Claude アカウントは各自のサーバーで各自のものを使い、ログイン情報は共有しないでください。Afar が Claude のサインインコード、トークン、パスワードを読み取ったり、保存したり、転送したりすることはありません。Claude Code 本体にも変更を加えません。

Claude Desktop からも SSH 環境を使ってサーバーに接続できます。アプリをインストールできない PC や Chromebook、スマホなど、OS を問わず使いたいときや、手元の PC がスリープ中もセッションを動かしたいときには、Afar のブラウザーから操作できます。

## 手軽に始めるには SSH で tmux を使う

すでに SSH でサーバーの Claude Code を使っているなら、追加で必要なのはプラグインだけです。SSH ウィンドウを閉じてもセッションが続くように、`tmux` の中で Claude Code を起動します。

```sh
tmux new -s afar
claude
```

そこで [Afar をインストール](getting-started.md)し、`/afar` を入力してターミナルに表示される QR コードを読み取ります。`/afar pair link` でリンクを発行し、ブラウザーで開いてもかまいません。SSH ウィンドウを閉じてもセッションは続き、スマホから操作できます。ターミナルに戻るには `tmux attach -t afar` を実行します。

利用者がブラウザーからしかアクセスせず、ログアウト後や再起動後も Claude Code を使えるようにしておきたいサーバーには、以下の手順を使ってください。

## 管理者の作業

1. Ubuntu 22.04、24.04、または Debian 12 のサーバーを用意し、利用者用に root 以外のアカウントを作成します。数個のセッションを同時に動かすなら、メモリは 2 GB あれば十分です。
2. 利用者のアカウントで SSH 接続するか、管理者自身のアカウントから `sudo -iu <their user>` を実行します。その後、次のコマンドを実行します。

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   この URL は `main` の最新版を指すので、試用時に限って使ってください。Afar のリリース公開後は、リリースタグからスクリプトを取得し、実行する前にリリースページのチェックサムと照合します。これで公開されたものと同じファイルを実行できます。`<tag>` と `<sha256>` はリリースページの値に置き換えてください。

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   チーム専用のリレーを使う場合は `--relay https://relay.example.com` を追加します（[後述](#複数のサーバーでひとつのリレーを使う)）。

   スクリプトは何度実行してもかまいません。再実行時は各手順の状態を確認し、不足分だけを補います。
   1. `curl` と `tmux` が未インストールなら apt でインストールします。必要に応じて sudo のパスワードを求めます。
   2. Anthropic の公式インストーラー（`https://claude.ai/install.sh`）で Claude Code をインストールします。
   3. マーケットプレイス（`nk-batman21/afar`）から Afar プラグインをインストールします。ブラウザーが初めて接続したときに、プラグインが指定するバージョンと照合して Afar のヘルパーも取得します。
   4. Afar 用の Claude Code をバックグラウンドで動かします。`/afar keep-on` が作成するものと同じ systemd ユーザーサービス `afar-host.service` を使い、linger を有効にして、OS の起動時に立ち上がり、ログアウト後も動くようにします。systemd がなければその場で起動し、利用者の crontab に `@reboot` の行を追加します。
   5. 利用者が Claude Code にサインイン済みか確認します。まだなら `claude` を起動するので、本人のアカウントで一度サインインします（後述）。
   6. 使い捨てのペアリングリンクを表示します。
3. リンクは共有チャンネルに載せず、ダイレクトメッセージなどで本人だけに送ってください。10 分以内に 1 回だけ使えます。有効期限が切れたら、ターミナルで `sh afar-server.sh pair-link` を実行して新しいリンクを発行します。ターミナルを割り当てない SSH 接続（`-t` を付けない `ssh`）では、セットアップはリンクの代わりにその旨を表示し、`pair-link` も実行を拒否します。

複数のサーバーを設定する場合は、各サーバーでそれぞれの利用者のアカウントから同じコマンドを実行します（次節）。本人の操作が必要なのはサインインだけです。

## 複数のサーバーでひとつのリレーを使う

チームの全サーバーが、自分たちのドメインで動かす Afar リレー（例：`https://relay.example.com`）を使うようにできます（[自分のリレーを運用する](deploy.md#自分のリレー)）。セットアップには次のようにアドレスを渡します。

```sh
sh afar-server.sh --relay https://relay.example.com
```

フラグの代わりに `AFAR_RELAY_URL` を設定してもかまいません。社内リレーには `--relay http://10.0.0.5:8787` のように平文の HTTP も使えます。セッションとペアリングはエンドツーエンドで暗号化されますが、リレーのアクセスキーはそのネットワークを平文で流れるため、信頼できるネットワークに限って使ってください。リレーにアクセスキー（`RELAY_ACCESS_KEY`、[アクセスキーの設定](deploy.md#アクセスキーでチームのリレーを保護する)）がある場合は、それも渡します。

Worker と `afar-core relay serve` はどちらも、ルーム作成時（`Authorization: Bearer <key>` を付けた `POST /v1/rooms`）にだけキーを確認します。キーが必要なリレーでは `/v1/info` が `"keyRequired": true` を返します。キーがない場合は `relay-key-required`、誤っている場合は `relay-key-wrong` で拒否され、誤ったキーを繰り返し送るアドレスには 1 時間単位の制限がかかります。ペアリング、スマホの参加、それ以降の呼び出しにはルーム固有のトークンを使うので、アクセスキーは不要です。キー設定前に作ったルームも引き続き使えます。つまり、第三者の新規利用を防げても、すでにルームを持つコンピューターのアクセスは止まりません。

キーを渡すには、自分だけが読めるファイルに入れて `--relay-key-file <file>` を指定するか、あらかじめシェルで `AFAR_RELAY_KEY=<key>` を設定します。`--relay-key <key>` も使えますが、コマンドラインはサーバー上のほかの利用者にもプロセス一覧から見えます。セットアップは改行などの制御文字を含むキーを受け付けません。

キーはバックグラウンドサービスの環境にだけ渡され、利用者本人だけが読めるユニットファイルに保存されます。systemd がない場合の保存先は、同じく本人だけが読める `~/.claude/afar-host/host.env` です。crontab、コマンドライン、ペアリングリンクへの書き込みや画面への表示はありません。ブラウザーからバックグラウンドの Claude Code を通じて開くセッションの環境にはキーが渡らず、Claude の Bash ツールからも見えません。Afar はルームのトークンと一緒に専用ストアでキーを管理します。

セットアップが受け付けるアドレスは HTTPS、またはプライベートネットワーク内でのみ到達できるホストへの平文の `http://` です。対象はループバック、IPv4 の 10/8、172.16/12、192.168/16、100.64/10、169.254/16、IPv6 の fc00::/7、fe80::/10、単一ラベルのホスト名、または .local、.lan、.internal、.intranet、.corp、.home.arpa、.localhost で終わる名前です。さらに `<relay>/v1/info` が Afar リレーとして応答するかを確認します。どれかに失敗すると理由を 1 行で示し、Claude Code のインストールやサービスの設定に進む前に停止します。

サーバーは最初から指定したリレーを使うため、確認や共有リレーからの移行はありません。リレーがアプリも配信していれば、ペアリングリンクはそのドメインのアプリを開きます。後から `--relay` なしで再実行しても、設定済みのリレーとキーは保持されます。`/afar keep-on` は実行したセッションの環境から同じサービスを書き直すので、`AFAR_RELAY_URL` と `AFAR_RELAY_KEY` が同じセッションでのみ実行するか、その後でもう一度このスクリプトを実行してください。

手元のコンピューターから、サーバーと利用者の組み合わせを順に設定する例です。

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

キーは SSH の暗号化された標準入力を介して、利用者本人だけが読めるファイルに渡されます。どちらのコンピューターでもコマンドラインには残りません。

各サーバーのセットアップが終わると、利用者に送るペアリングリンクが表示されます。ターミナルの割り当てがない場合（`-t` なしの `ssh`）、サインイン手順だけが表示され、サインイン画面は起動せず、リンクも発行されません。後で本人が `claude` でサインインし、ターミナルで `sh afar-server.sh pair-link` を実行すると新しいリンクを取得できます。

## 社内では社内リレー、社外では Tailscale を使う

同じサーバーに 2 通りの経路でアクセスできます。社内のデバイスはプライベートアドレスの社内リレーを使い、社外からは Tailscale Funnel の `https://<name>.<tailnet>.ts.net` で VPN なしで接続します。公開に使う Tailscale アカウントはひとつでも複数でもかまいません。それぞれが独自のアドレスを持つ接続用 ID になります。どの経路からも同じセッションにアクセスでき、複数の経路を知っているデバイスは、使用中の経路が応答しなくなると数秒以内に次の経路へ切り替えます（[リレーの接続経路](../dev/relay-paths.md)）。

1. 社内リレーのアクセスキーを自分だけが読めるファイルに保存します。ターミナル（`ssh -t`）でリレーを指定し、アカウントごとに `--tailscale` をひとつずつ付けてセットアップを実行します。

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. セットアップは接続用 ID ごとに Tailscale のサインインページを表示します。必ず自分で開き、対応するアカウントでサインインしてください。無料アカウントも使えます。最初に開いた人がそのノードの所有者になるので、このページを他人に送らないでください。Tailscale に求められたら、表示されたボタンで HTTPS と Funnel を有効にします。その後は Afar が自動で処理を続け、どのペアリング済みデバイスからも各アドレスが使えるようになります。
3. 各 ID の状態を確認したり、サインインページを再表示したりするには、次のコマンドを使います。

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. デバイスごとにペアリングリンクをひとつ発行します。

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   どの経路でペアリングしても、デバイスにはほかの経路も伝わります。社内のノート PC を自宅に持ち帰っても、そのまま使えます。
5. 後から別のリレーを追加するには、セッションを開いていなければ `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>` を使います。削除は `path remove <address>`、一覧表示は `path list` です。セッション内では `/afar relay add <address>` を使うか、パネルの **Relay** 行で **Add a path** を選びます。

再実行しても動作中の設定はそのままです。名前には英小文字、数字、ハイフンが使えます。アドレスや公開の証明書ログに載るので、個人名やサーバー自身の名前は使わないでください。各 ID は独立した systemd ユーザーサービスとして動き、最初の ID が `afar-net.service`、残りが `afar-net-<name>.service` です。どれもサーバーのループバックポートにある同じリレーを公開します。`/afar doctor` ではサービスごとのアドレスとキーの有効期限を確認できます。

## ソースからインストールする

サーバーから GitHub にアクセスできない場合や、独自ビルドを使う場合は、必要なものを一度ビルドし、各サーバーにコピーします。

- `afar-src.tar.gz` はソースのアーカイブです。`git archive --format=tar.gz -o afar-src.tar.gz HEAD` で作成でき、ビルド済みの `plugin/hooks/register.js` も含みます。
- Linux 用 `afar-core` にはスマホアプリと拡張機能を同梱します。`pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build` の後に `cargo build --release -p afar-core --target x86_64-unknown-linux-musl`（またはリリース時と同じ `cargo zigbuild`）を実行します。
- Linux 用 `afar-net` は、`net/` で `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .` を実行して作成します。

各サーバーで、利用者本人のアカウントから、ほかの人が書き込めない自分のフォルダーにこれらのファイルを置きます。ソースを展開してセットアップを実行します。

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>`（または `AFAR_SERVER_MARKETPLACE`）は、`.claude-plugin/marketplace.json` のあるフォルダーからプラグインをインストールします。Claude Code はそのフォルダーから直接プラグインを読むので、削除しないでください。更新時は新しいアーカイブを上書き展開するか、別のフォルダーに展開してそのフォルダーを指定して再度セットアップします。サーバーからアクセスできる場合は `owner/repo` も使えます。
- `--core-bin <path>` と `--net-bin <path>`（または `AFAR_CORE_BIN` と `AFAR_NET_BIN`）で、Afar のヘルパーと Tailscale ノードの絶対パスをバックグラウンドの Claude Code に渡します。利用者が実行できないプログラムや、他人が変更、差し替えできるパスは拒否されます。どちらにも照合用の固定バージョンがないため、画面のあるコンピューターでは Afar パネルの **Use it** を本人が押して初めて `AFAR_CORE_BIN` のヘルパーが動きます。サーバーにはパネルがないので、セットアップのコマンドラインに `--core-bin` を指定したことが承認に相当します。セットアップは `pair-link` と同じく専用フォルダー（`~/.claude/afar-host/links`）を通じて、バックグラウンドの Claude Code に承認の記録を依頼します。サービスに指定されたパスだけが記録され、その後セットアップがサービスを一度再起動するので、ヘルパーをすぐに使えます。環境変数から渡しただけのパスはサービスに設定されますが、それだけでは承認されません。`--tailscale` の各 ID と、それらがサーバー上で公開するリレーは、指定されたプログラムを使います。
- これらのフラグを省いて再実行すると、サービスに指定済みのパスが保持されます。`/afar keep-on` は実行したセッションの環境からサービスを書き直してパスの指定を消すため、この構成のサーバーでは代わりにセットアップスクリプトを再実行してください。

## 利用者の作業

1. **初回のサインイン。** 管理者のセットアップで案内されたら、サーバー上で `claude` を起動します。SSH 接続は管理者に開いてもらってもかまいません。初期画面に沿って自分の Claude アカウントでサインインし、`/exit` を入力します。サインインは Claude Code 自身が行い、Afar は関与しません。後からサインインだけをやり直す場合は `claude auth login` を使います。
2. **リンクを開く。** 普段使うブラウザー（Chrome、Edge、Safari、Firefox）で開きます。サーバーの名前と、管理者のセットアップで表示されたキーが一致することを確認し、ブラウザーに名前を付けて「**このブラウザをペアリング**」を押します。
3. **セッションを始める。**「**新しいセッション**」を押し、プロジェクトのフォルダーを選ぶか新しく作成して、メッセージを入力します。Claude Code はコマンドの実行前やファイルの編集前に確認し、その質問はブラウザーに表示されます。ノート PC を閉じてもセッションはサーバー上で動き続けます。ペアリング済みのブラウザーやスマホからいつでも再開できます。

スマホでも使う場合は、もうひとつリンクを管理者にもらい、スマホで開きます。ひとつのリンクでペアリングできるのは、ひとつのブラウザーまたはスマホです。

## ブラウザーを削除する

ブラウザーアプリで「設定」を開き、「**{computer} とペアリング済みのデバイス**」から使わなくなったブラウザーを削除します。ここで {computer} はサーバー名です。リンクで追加したデバイスには、サーバー側の `/afar` と同じく「**リンクでペアリング**」と表示されます。管理者はサーバーで `claude` を起動し、`/afar` の **Devices** から削除することもできます。

## ペアリングリンクの保護

- **リンクそのものが秘密情報です。** 有効期間中に最初に開いてペアリングしたブラウザーが、そのサーバーの Claude Code を使えます。そのため、リンクは本人だけに送り、サーバーでのコード入力は必要ありません。
- **使えるのは 1 回だけです。** リレーが受け付ける最初の接続要求はひとつだけで、最初のブラウザーとペアリングした時点でサーバーも受付を終了します。2 回目に開くと使用済みと表示されます。心当たりがなければリンクが漏れています。上の手順で見覚えのないブラウザーを削除し、新しいリンクを依頼してください。
- **有効期限は 10 分です。** 期限が来ると、リレーとサーバーの両方から削除されます。リンク機能に対応する前のリレーの期限は 5 分で、その場合リンクの表示は 4 分です。
- **発行数と試行回数には制限があります。** サーバーで同時に有効にできるリンクは 2 件、リレーが保持できるペアリングチケットは種類を問わずサーバーごとに 3 件です。リレーはアドレスごとのペアリング試行回数も制限します。
- **開いただけではペアリングされません。** チャットのリンクプレビューやセキュリティスキャナーがページを読み込んでも、ペアリング要求は送られません。ブラウザーにはまずサーバー名、キー、リレーが表示され、本人がボタンを押すとペアリングします。秘密情報はリンクの `#` 以降にあり、ブラウザーがその部分をサーバーに送ることはありません。
- **リンクを要求できるのは本人のアカウントから、ターミナル経由に限られます。** `pair-link` はその利用者だけが開けるフォルダー（`~/.claude/afar-host/links`、モード 700）に要求を書き込みます。バックグラウンドの Claude Code は応答前にそれを確認します。コマンドを実行するには標準入力と標準出力の両方がターミナルにつながっている必要があります。そのため、Claude の Bash ツールなど、同じ利用者で動作してもターミナルを持たないプロセスから直接実行することはできません。
- **リンクを使ったペアリングは記録し、既存のデバイスに知らせます。** 利用者の権限で動くプロセスがバックグラウンドの Claude Code に直接リンクを要求する余地はあります。たとえばセッション内でプロンプトインジェクションを受けた場合です。このためリンクでペアリングするたびに、サーバーの `~/.claude/afar-host/paired-by-link.log` に 1 行追加し、リンクを作成したセッション（`/afar pair link`）にも記録します。ペアリング済みのすべてのブラウザーとスマホには「新しいデバイスがリンクでペアリングされました：{name}」と表示され、閉じるまで残ります。知らない名前なら、そのデバイスを削除してください。
- ペアリング後の通信は、QR コードでスマホをペアリングした場合と同様にすべてエンドツーエンドで暗号化されます（[暗号化とペアリング](../dev/architecture.md#crypto-and-pairing)）。

## トラブルシューティング

| 症状 | 対処 |
| --- | --- |
| `Afar's background Claude Code did not answer` | `systemctl --user status afar-host` と `journalctl --user -u afar-host -n 50` で状態とログを確認し、`sh afar-server.sh` を再実行して修復します。 |
| ブラウザーにリンクが期限切れか使用済みと表示される | `sh afar-server.sh pair-link` で新しいリンクを依頼します。自分で使った覚えがない場合は、見覚えのないブラウザーを削除してください。 |
| ブラウザーにキーが一致しないと表示される | リンクが書き換えられたか、別のサーバー用のリンクです。ペアリングせず、管理者に新しいリンクを依頼してください。 |
| ブラウザーでサーバーがオフラインになっている | サーバーの電源が切れているか、バックグラウンドの Claude Code が停止しています。後者は `systemctl --user restart afar-host` で再起動します。 |
| 新しいセッションが始まらない | 理由はブラウザーに表示されます。サインインが必要なら `claude` を実行してから `/login` を入力します。初回の質問に回答していなければ `claude` を実行して回答します。バージョンが古い場合は `claude update` を実行します。 |
| 再起動後、誰かがログインするまで応答しない | linger が無効です。`sudo loginctl enable-linger <user>` で有効にします。 |
| 30 分間操作しないとセッションが終了する | tmux がなく、セッションがターミナルなしで動いています。`sudo apt-get install tmux` でインストールします。 |
| `sudo -iu` 経由で `could not start afar-host.service` と表示される | その利用者のサービスマネージャーがまだ起動していません。`sudo loginctl enable-linger <user>` を実行し、スクリプトを再実行します。 |

停止するには、サーバー上の Claude Code セッションで `/afar keep-off` を実行します。バックグラウンドの Claude Code を停止し、サービスを削除します。ブラウザーから開始済みのセッションは停止しません。サービスは自身のプロセスだけを停止する設定（`KillMode=process`）なので、ホストの再起動で作業が失われることはなく、作業中のセッション自体からも keep-off を実行できます。各セッションは tmux 内で動き続けます。`tmux ls` で `afar-...` という名前を確認でき、`tmux kill-session -t afar-...` で個別に終了できます。ウィンドウのないセッションは 30 分間操作がないと終了します。ホストを停止した後は、スマホやブラウザーからは接続できません。

ほかの OS では手順が異なります。macOS サーバーではスクリプトの代わりに Claude Code のセッションで `/afar keep-on` を実行します。LaunchAgent として動き、OS 起動時ではなくログイン時に起動します。ほかの Linux ディストリビューションでも `curl` と `tmux` がインストール済みなら使えます。スクリプトが対応するパッケージ管理ツールは apt のみです。systemd がない場合は cron がホストを起動します。`/afar keep-off` では該当行が消えないので、`crontab -e` で削除してください。
