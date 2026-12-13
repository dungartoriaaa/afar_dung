# はじめに

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · **日本語** · [한국어](../ko/getting-started.md) · [Español](../es/getting-started.md) · [Português (Brasil)](../pt-BR/getting-started.md) · [Deutsch](../de/getting-started.md) · [Français](../fr/getting-started.md)</sub>

Afar を使うと、コンピューターの Claude Code セッションをスマホ、タブレット、デスクトップのブラウザーで確認・操作できます。インストールから最初のスマホとのペアリングまでは数分です。

## 必要なもの

- ターミナルまたは Claude Desktop で動く Claude Code 2.1.287 以降。バージョンは `claude --version` で確認できます。Claude Desktop にはこれより新しいバージョンが入っています。
- Windows、macOS、Linux のいずれか。
- QR コードを読み取るか、リンクを開けるスマホまたはブラウザー。

## 1. インストール

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

すでに開いていたセッションで使うには `/reload-plugins` と入力するか、新しいセッションを開いてください。

Claude に「nk-batman21/afar から Afar プラグインをインストールして」と頼むこともできます。Codex、Cursor、シェルを使う場合は[エージェントを使った設定](agents.md)を参照してください。

## 2. スマホからこのコンピューターへの接続方法を選ぶ

`/afar` と入力します。初回は Afar パネルに接続方法の選択肢が表示されます。先頭がおすすめの方法です。**Enter** を押すと選択できます。

| パネルの選択肢 | 接続方法 |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | 利用できる環境では、この方法がおすすめです。求められたら一度 Tailscale にサインインしてください。その後の設定は Afar が行います（[手順](no-server.md)）。 |
| **Your own free Cloudflare relay (about 2 minutes)** | ブラウザーで Cloudflare にサインインすると、Afar がそのアカウントにリレーをデプロイし、自分のコンピューターだけが使えるようにアクセスキーを設定します。このコンピューターに Tailscale を設定していない場合におすすめです。 |
| **Your own server (an https address)** | 自分で運用するリレーのアドレスとアクセスキーを入力します（[リレーのセルフホスト](self-hosted-relay.md)）。 |
| **Afar's shared relay (experimental)** | 少し試したいときに、設定不要ですぐに使えます。全員で共有するため、遅くなったり使えなくなったりすることがあります。 |

あとから `/afar relay` で変更できます。ペアリング済みのスマホは新しいリレーに自動で切り替わります。詳しくは[リレー](relays.md)を参照してください。

## 3. ペアリング

1. パネルの QR コードをスマホのカメラで読み取ります。スマホで Afar を開いている場合は、「**コードをスキャン**」をタップします。
2. スマホに表示された 6 桁のコードを、コンピューターのパネルに入力します。
3. 必要に応じてスマホでアプリのロックと通知をオンにします。設定を終えると、このコンピューターのセッション一覧が表示されます。

ペアリングは一度で済みます。再起動やアップデートのあとも接続先は保存されます。

### iPhone の場合

Safari の共有ボタンから「**ホーム画面に追加**」を選びます。ホーム画面の Afar を開き、そこで改めてペアリングします。ホーム画面のアプリはペアリング情報を個別に保存します。iPhone で通知を受け取るには、このアプリと iOS 16.4 以降が必要です。

### デスクトップのブラウザーの場合

`/afar pair link` と入力します。表示されたリンクを 10 分以内に最初に開いたブラウザーが、コードを入力せずにペアリングされます。画面の横幅が広いと、セッションのサイドバーとファイルパネルも使えます（[デスクトップでの表示](phone-app.md#デスクトップのブラウザーで使う)）。

## 4. スマホから操作してみる

- Claude Code で作業を始め、スマホで進み具合を見ます。
- Claude にコマンドの実行を頼み、スマホから承認します。
- スマホのホーム画面から新しいセッションを始めます。
- コンピューターの画面をロックして、スマホから作業を続けます。

Claude Desktop を使う場合は、アプリを開いたままにしてください。スリープ中のセッションも、スマホからメッセージを送ると再開します。

## ウィンドウを閉じても接続できるようにする

通常、スマホから接続できるのはコンピューターで Claude Code が開いている間です。すべてのウィンドウを閉じた状態でも使うには ペアリング後に Afar が尋ねたとき **Turn on** を選ぶか、あとから `/afar keep-on` と入力します。次回からログイン時に Claude Code がバックグラウンドで起動するよう、ユーザーのログイン項目が追加されます。管理者権限は不要です。起動しただけでターンが始まったりモデルが呼び出されたりすることはありません。`/afar keep-off` でこの項目を削除できます。コンピューターがスリープすると Claude Code も一時停止します。

## うまく動かないとき

`/afar doctor` と入力してください。プラグイン、ヘルパー、リレーを確認し、見つかった問題の対処方法を表示します。[トラブルシューティング](troubleshooting.md)にもよくある問題をまとめています。

## アンインストール

1. `/afar keep-on` を有効にした場合は、先に `/afar keep-off` と入力します。
2. `claude plugin uninstall afar@afar` を実行し、続いて `claude plugin marketplace remove afar` を実行します。
3. ペアリングと設定も削除するには、Afar のデータフォルダー `~/.claude/plugins/data/afar-afar` を削除します。
