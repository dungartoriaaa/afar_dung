# サーバーを用意せず、自分のコンピューターでリレーを動かす

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · [简体中文](../zh-CN/no-server.md) · **日本語** · [한국어](../ko/no-server.md) · [Español](../es/no-server.md) · [Português (Brasil)](../pt-BR/no-server.md) · [Deutsch](../de/no-server.md) · [Français](../fr/no-server.md)</sub>

Afar を長く使うのに向いた構成です。自分のコンピューターがリレーになるため、Afar のサーバーにも Cloudflare アカウントにも依存せず、別のサーバーを用意する必要もありません。スマホへのインストールも不要です。無料の Tailscale アカウントとコンピューター上の Tailscale があれば、初回は数分で設定でき、以降はログインのたびに自動で起動します。

`afar-core relay serve` が `127.0.0.1:8788` でバックグラウンド動作します。Afar の共有リレーと同じ API を使います（[core/README.md](../../core/README.md#home-relay)）。[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) が有効な証明書付きの固定公開アドレス `https://<machine>.<tailnet>.ts.net` を提供するため、スマホアプリからはほかの HTTPS サイトと同じようにどこからでも接続できます。ペアリング済みのスマホは再スキャンせずに移行し、通信は引き続きエンドツーエンドで暗号化されます。ヘルパーのソケットを使わない場合には、これが最も速い方法でもあります。Afar は `127.0.0.1` でリレーに問い合わせ、スマホからメッセージが届くまでリレーが応答を保留します。送信先も同じなので、タイマーを待つことも、通信が Funnel を往復することもありません。

必要なものは次のとおりです。

- 無料の [Tailscale アカウント](https://login.tailscale.com/start)と、このコンピューター上の Tailscale。スマホには Tailscale アプリも VPN も不要です。
- スリープしていないコンピューター。どの接続方法でも、セッション自体はコンピューター上で動きます。
- Afar を導入した Claude Code（[はじめに](getting-started.md#1-インストール)）。

Tailscale アプリがなくても、Afar 内蔵の Tailscale ノードでリレーを公開できます。ブラウザーで一度サインインすれば、インストールは不要です。アプリがない状態で **On this computer, no server** を選ぶと内蔵ノードが使われます。詳しくは[内蔵ノードのガイド](../dev/no-server-embedded.md)を参照してください。

## 自分で設定する

### 1. Tailscale をインストールする

| OS | コマンド | サインイン方法 |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e`（[Windows 版 Tailscale](https://tailscale.com/kb/1022/install-windows)） | タスクバーの Tailscale アイコンで **Log in** を選び、ブラウザーでサインイン |
| macOS | `brew install tailscale && sudo brew services start tailscale`（[Homebrew を使う手順](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)） | `sudo tailscale up --operator=$USER` を実行し、開いたブラウザーでサインイン |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh`（[Linux 版 Tailscale](https://tailscale.com/kb/1031/install-linux)） | `sudo tailscale up --operator=$USER` を実行し、開いたブラウザーでサインイン |

Mac では Tailscale の[配布形態の比較表](https://tailscale.com/kb/1065/macos-variants)で、Homebrew がインストールするオープンソース版 `tailscaled` のみが Funnel 対応とされています。App Store 版とスタンドアロン版には記載がなく、Tailscale はオープンソース版のテスト範囲が他より狭いと説明しています。すでにお使いの Tailscale アプリで Funnel が動く場合は、そのまま利用できます。`--operator=$USER` を指定すると、利用者自身が `sudo` なしでポートを公開できます（[CLI リファレンス](https://tailscale.com/kb/1080/cli)）。

### 2. Afar でリレーを設定する

Claude Code で `/afar relay` と入力し、**On this computer, no server (Tailscale Funnel)** を選びます。`/afar` パネルの Relay 行で **Make it unlimited**（自分のリレーを使用中なら **Change**）を押すか、Claude にこのコンピューターでリレーを動かすよう頼んでも構いません。まだスマホをペアリングしていない場合は、最初の `/afar` で QR コードが出る前に同じ選択肢が表示されます。利用できる環境ではこれがおすすめで、選択がそのまま同意となります。`/afar relay` から設定する場合は一度確認に同意します。あとは Afar が以下を行います。

1. Tailscale のサインインを確認し、コンピューターのアドレスを取得します。未インストール、サインアウト中、停止中の場合は、必要な操作（インストール、または Tailscale アイコンからのサインインや接続）を示し、接続後に自動で進みます。
2. ヘルパーを専用フォルダーにコピーしてリレーを起動し、ログイン時の自動起動を設定します。Windows ではスケジュールされたタスクとして Claude Desktop の外で動くため、Claude Code を終了しても動き続けます。macOS では LaunchAgent、Linux では lingering を有効にした systemd ユーザーサービスを使います。Linux ではログイン前のシステム起動時にも立ち上がります。
3. `tailscale funnel --bg 8788` を実行します。この設定は再起動後も有効です。
4. 公開アドレスが応答するまで待ち、ペアリング済みのスマホの接続先を移します。各スマホで次に Afar を開いたときに切り替わります。

### 3. Funnel を一度だけ許可する

初回には、tailnet の Funnel を有効にするためのリンクが Tailscale から返ることがあります。Afar に表示されたリンクを開き、許可してください。Tailscale の管理画面で必要な操作はこれだけで、tailnet の HTTPS 証明書も同時に有効になります。Afar は数秒おきに Funnel の状態を確認し、有効になれば自動で続けます。新しい証明書の発行には 1 分ほどかかる場合があります。

最初の `/afar` でこの方法を選んだ場合は、リレーの応答後に QR コードが表示され、そのまま自分のリレーでペアリングできます。ペアリング前に `/afar relay` で設定した場合は、`/afar` と入力して QR コードを読み取ってください。

## AI エージェントに設定を頼む

次の文を Claude Code、またはシェルを使える Codex や Cursor などのエージェントに貼り付けます。本人の操作が必要な箇所はエージェントが案内します。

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

本人が行うのは、Tailscale へのサインイン、初回の Funnel の許可、Afar の確認への同意、まだペアリングしていない場合の QR コードの読み取りです。

## アップデート

リレーのサービスは専用フォルダーにコピーした `afar-core` と、内蔵ノードを使う場合は `afar-net` を実行します。新しいバージョンのダウンロードが実行中のプログラムと競合することはありません。Afar の更新後に最初に起動した Claude Code セッションが、各コピーを現在使用するプログラム（Afar がバージョンを固定したリリース、または `AFAR_CORE_BIN` や `AFAR_NET_BIN` の指定先）と比較します。違いがあれば `data` 内のルームを保持したままコピーを入れ替えてサービスを再起動し、会話の記録に「Updated the relay on this computer to afar-core &lt;version&gt;.」と表示します。`/afar doctor` の **Relay update** 行にも前回の更新が表示されます。処理はバックグラウンドで行われ、セッションのターンを待たせません。Afar のホットリロードだけでは更新は始まりません。

- **同時に更新するのは 1 セッションだけです。** 同時にいくつか起動しても、1 つのセッションが Afar のストアのリースを取得し、待機中も更新します。そのセッションが途中で終了した場合は、5 分後に別のセッションが引き継ぎます。
- **プログラムごとに 1 回試行します。** コピーを置き換えられなかった場合は元のプログラムで再起動し、プログラム自体が変わるまで再試行しません。次のアップデートや `AFAR_CORE_BIN` の指定先での再ビルドが該当します。すぐに再設定するには `/afar relay` を使います。
- **実行中の作業を妨げないタイミングを待ちます。** 再起動時に、Afar を開いているスマホは数秒かけて再接続します。コンピューターの作業を中断しないよう、スマホに配信中のメインターンも回答待ちの承認や質問もなくなった時点で更新します。バックグラウンドのエージェントやコマンドは待機の対象外です。30 分以内に条件が揃わない場合、その後初めて回答待ちの項目がなくなった時点で進めます。スマホに「Afar がパソコンのリレーを更新しています。数秒で戻ります」と表示してから、リレーを停止し、新しいプログラムをコピーして再起動します。Windows では、停止した実行ファイルが解放されるまで数秒間コピーを再試行します。セッションが先に終了した場合は、次のセッションが処理します。
- **コンピューターから今すぐ更新することもできます。** 更新待ちの場合、`/afar doctor` の **Relay update** 行に表示されます。このコンピューターで `/afar relay update` と入力すれば待たずに更新できます。この場合も一度に 1 セッションだけが実行し、以前に失敗したプログラムも再試行します。スマホ、プラグイン、Claude からは実行できません。リレーの優先度が変更されたバージョンへの更新後は、一度実行して Windows では通常より高い優先度、macOS では標準の LaunchAgent で再起動してください（[アップデート](updating.md#このコンピューターでリレーを動かしている場合の追加手順)）。
- **短い再接続のあとに動作を確認します。** Afar はローカルポートと公開アドレスの両方でリレーを確認します。およそ 1 分以内に復帰すれば結果を 1 行で表示します。それ以上かかれば、まずスマホの再接続中と表示し、接続できた時点で 2 行目を出します。4 分経っても復帰しなければ、問題と対処方法がここにも `/afar doctor` にも表示されます。
- **Afar が検証しないプログラム。** `AFAR_CORE_BIN` または `AFAR_NET_BIN` で指定したプログラムは、設定時に承認したパスと同じ場合に限り、確認なしで実行されます。そのファイルを変更するにはすでにアカウントへのアクセスが必要なので、同じパスで再ビルドしても再承認は不要です。各コピーの SHA-256 は参考情報として保存します。新しいパスはコンピューターで一度だけ確認を求めます。スマホには質問が表示されますが回答はできません。拒否した場合や、無人の常時接続用ホストで回答できない場合には、リレーは既存のコピーを使い、`/afar doctor` に理由を表示します。
- **対象は Afar が設定したサービスだけです。** このコンピューターで Afar がリレーを設定し、サービスファイルが設定時の場所にある場合だけ処理します。Docker のリレーは対象外です。

## 自分のアドレスからアプリを開く

このコンピューターでリレーを動かすと、スマホアプリも自分のアドレスから読み込まれます。QR コードのリンク先は `https://<machine>.<tailnet>.ts.net/` で、リレーと同じヘルパーが配信します。Afar が公開しているアプリには依存せず、追加設定も不要です。

1. 上の手順でリレーを設定します。すでに動作していれば次に進みます。
2. `/afar` と入力し、すでに QR コードがある場合は **New code** を選びます。コードの下に「The app now loads from your own address: `<machine>.<tailnet>.ts.net`」と表示されます。
3. スマホのカメラで読み取り、通常どおりペアリングします。iPhone で通知を受け取るには、そのアドレスを開いて共有メニューの「ホーム画面に追加」を選びます。

Afar が公開しているアプリで以前にペアリングしたスマホも、自動でこのリレーに切り替わり、そのまま使えます。自分のアドレスからアプリを追加するかは任意です。追加する場合は、スマホでアドレスを開いてホーム画面に追加し、新しいコードでペアリングしてから、コンピューターの `/afar` の Devices で古い登録を削除します。

うまく動かないときは、次の点を確認してください。

- **QR コードがまだ `afar-app.afarhq.workers.dev` を開く場合。** リレーを動かしているヘルパーがこの変更より前のバージョンです。新しい Claude Code セッションを開くと Afar が更新します（上の「アップデート」を参照）。`/afar relay` で再設定しても構いません。`AFAR_APP_ORIGIN` を設定している場合はその値が優先されます。
- **ページは開くのにリレーに接続できない場合。** 外部から `curl https://<machine>.<tailnet>.ts.net/v1/info` を実行し、応答に `"app"` が含まれるか確認してください。Funnel がオフの場合は、`/afar relay` に有効化のリンクが表示されます。
- **設定直後に白いページや証明書の警告が出る場合。** 新しい Funnel 証明書の発行には 1 分ほどかかることがあります。少し待って再読み込みしてください。
- **あとで別のリレーに移行した場合。** このアドレスから追加したスマホアプリは、コンピューターが配信を続けている間はそのまま使えます。リレーを停止したあとは、新しいアドレスから再度ペアリングするまで、スマホに保存されているコピーが更新されずに動作します。

## 利用条件と制限

- **コンピューターの電源を入れ、スリープさせないでください。** どの方式でも、スリープ中はセッションの実行やスマホへの応答が止まります。判断を待つ項目は復帰までコンピューターに残ります。
- **Funnel の利用条件。** Funnel は Tailscale の全プランで利用でき、非商用向けの無料 Personal プランも含まれます（[料金](https://tailscale.com/pricing)）。Funnel の通信には利用者が変更できない帯域制限があり、具体的な数値は公表されていません（[Funnel](https://tailscale.com/kb/1223/funnel)）。Afar の通信は主に暗号化したテキストで、1 時間の閲覧に数 MB ほどです。Funnel は TLS でのみ動作し、ポートは 443、8443、10000 のいずれかに限られます。
- **チームで使う場合。** Tailscale の無料プランは個人向けです。チームや企業には Tailscale の有料プランが必要です。代わりに独自の Cloudflare アカウントやサーバーのリレーも使えます（[デプロイガイド](deploy.md#自分のリレー)）。
- **アドレスは公開情報です。** Funnel の証明書により `<machine>.<tailnet>.ts.net` が公開の証明書透明性ログに記録されます（[Tailscale での HTTPS](https://tailscale.com/kb/1153/enabling-https)）。リレーが保存するのは暗号文とトークンのハッシュのみです。ルームを作成できるのは、このコンピューターでリレーのデータフォルダーからシークレットを読めるプログラムだけです。Funnel や他のフロントエンド経由のリクエストには読めないため、第三者がアドレスを見つけてもデータを保存できません。
- **コンピューター 1 台につきリレーは 1 つです。** そのコンピューターとペアリングしたスマホの通信を扱います。別のコンピューターには別のリレーを用意します。
- **TURN は利用できません。** このリレーは TURN の認証情報を発行しません。共有リレーの場合と同様にリレー経由で通信します。

## リレーを停止する

`/afar relay off` と入力するか、Claude にこのコンピューターの Afar リレーを止めるよう頼みます（`net_setup` ツールの `way: "off"` を使い、先に本人に確認します）。スマホがリレーを使用中なら停止を拒否します。それ以外の場合は、ログイン時にリレーと内蔵 Tailscale ノードを起動する設定を削除し、両方を停止して、Afar が作った Funnel のマッピングだけを解除します。内蔵ノードを Tailscale からサインアウトするかも確認します。ルームは `~/.claude/afar-relay/data` を自分で削除するまで残ります。

スマホを別のリレーに移すと（`/afar relay` の **Go back to the shared relay**、`/afar relay reset`、または別のリレーを選択）、このリレーは自動で停止します。移行を通知するスマホがなければすぐに、あればすべてのスマホで Afar を開いて切り替わった時点で停止し、待つのは最長 7 日間です。それまでに開かなかったスマホは再度ペアリングします。`/afar relay off` はこの期間を待ちません。

スマホを別のリレーに移してから、下記の手順で手動で停止することもできます。`dir` は Claude Code の設定フォルダー内の `afar-relay` を指します。設定フォルダーは通常 `~/.claude` で、`CLAUDE_CONFIG_DIR` が設定されていればその場所です。

**Windows（PowerShell）。** タスクを止めても、そこから起動したプログラムは終了しません。該当するプロセスも停止します。

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS。** `launchctl bootout` だけでは LaunchAgent のファイルが残り、次回ログイン時にリレーが再び起動します。

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux（systemd ユーザーユニット）。**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

リレーの設定時には、無効だった場合に限り lingering（`loginctl enable-linger`）を有効にしています。これによりログアウト中もユーザーサービスが動きます。以前から有効だった場合や他のサービスが必要としている場合を除き、`loginctl disable-linger "$USER"` で解除できます。Afar の常時接続（`afar-host.service`）にも lingering は必要です。

**Tailscale アプリの Funnel。** `tailscale serve status` には、`https://<machine>.<tailnet>.ts.net` から `http://127.0.0.1:8788` に転送する Afar のマッピングが表示されます。Afar が設定した `tailscale funnel --bg 8788` に対応するこのマッピングだけを、次のコマンドで削除します。

```sh
tailscale funnel --https=443 off
```

`tailscale funnel reset` はこのコンピューターの他の Serve や Funnel の設定まですべて消去するため使わないでください（[CLI](https://tailscale.com/kb/1311/tailscale-funnel)）。内蔵ノードの場合、ノードを止めると Funnel も停止するので、削除する設定はありません。

**内蔵ノードをサインアウトする場合**は、上の手順のあとリレーのフォルダーで `afar-net logout --state <dir>/net` を実行します（[内蔵ノードをシェルで扱う方法](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell)）。これは任意で、サインアウトした場合は次回の設定時に再度サインインが必要です。ノードがまだ起動している間は実行できません。
