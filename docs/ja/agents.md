# AI エージェントに Afar の設定を頼む

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · [简体中文](../zh-CN/agents.md) · **日本語** · [한국어](../ko/agents.md) · [Español](../es/agents.md) · [Português (Brasil)](../pt-BR/agents.md) · [Deutsch](../de/agents.md) · [Français](../fr/agents.md)</sub>

Afar は、普段の言葉で頼めばひととおり設定できます。Claude Code は Afar をインストールし、読み込み後は Afar のツールで各手順を進めます。インストールだけなら Codex、Cursor など、シェルコマンドを実行できるエージェントにも頼めます。Claude Code の再起動、スマホでの QR コードの読み取り、コンピューター上での確認、Cloudflare へのサインイン、Chrome のデベロッパー モードでの拡張機能の読み込みなど、本人の操作が必要なときはエージェントが案内します。

Claude Code 2.1.287 以降が必要です。Afar の設定ツール（`afar_status`、`afar_doctor`、`afar_pair_phone`、`afar_keep_on`、`afar_keep_off`、`browser_connect`、`afar_dashboard`）は、ターミナルまたは Claude Desktop の Claude Code 2.1.328 以降で使えます。以前のバージョンでも、対応する `/afar` コマンドを入力すれば各手順を実行できます。

## 1. インストール

このコンピューターでコマンドを実行できる Claude Code、Codex、Cursor などに、次の文を貼り付けます。

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

手動の場合は、同じコマンドを次のように実行します。

**Windows（PowerShell）**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

PowerShell が `claude` を認識しない場合は、ターミナル用の Claude Code がインストールされていないか、そのフォルダーに PATH が通っていません。Claude Desktop の構成によっては `claude` コマンドがないため、Claude Code のセッション内で `/plugin install afar --marketplace nk-batman21/afar` と入力してください。

**macOS と Linux（ターミナル）**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

SSH でサーバーを使う場合は、インストール後に `tmux` または `screen` の中で Claude Code を起動してください。SSH のウィンドウを閉じてもセッションが続きます。

## 2. インストール後の設定

Claude Code（ターミナルのセッションまたは Claude Desktop の Code タブ）を再起動します。Afar はセッションの開始時に読み込まれます。続いて Claude に頼むか、対応するコマンドを自分で入力します。

| やりたいこと | Claude への頼み方 | コマンド | 本人が行うこと |
| --- | --- | --- | --- |
| スマホをペアリングする | 「スマホをペアリングして」。Claude が `afar_pair_phone` で QR コード付きの Afar パネルを開きます。初めてのコンピューターでは、スマホからの接続方法を本人が選びます。 | `/afar` | 初回は接続方法を選びます（Enter でおすすめの方法を選択）。スマホのカメラ、または Afar の「**コードをスキャン**」で QR コードを読み取り、スマホに表示された 6 桁のコードをパネルに入力します。Claude にコードは見えません。 |
| 動作を確認する | 「Afar は動いてる？」。Claude が `afar_status` でスマホ、常時接続、リレー、Chrome の状態と未設定の項目を調べます。 | `/afar status` | 操作不要。 |
| 問題を診断する | 「スマホに通知が来ない」。Claude が `afar_doctor` を実行すると、Remote Control や tmux の外で動いている SSH セッションも含め、項目ごとに正常かどうか、問題があれば対処方法が 1 行ずつ表示されます。秘密情報を含まないので issue に貼り付けられます。 | `/afar doctor` | 操作不要。 |
| セッションをすべて閉じても接続できるようにする | 「外出中もコンピューターに接続できるようにして」。Claude が `afar_keep_on` を使います。 | `/afar keep-on` | コンピューター上で同意します。Afar はスリープを防がないので、電源につなぎ、スリープしないようにしてください。「オフにして」（`afar_keep_off`、`/afar keep-off`）で解除できます。 |
| ブラウザーで Afar を管理する | 「Afar のダッシュボードを開いて」。Claude が `afar_dashboard` を使います。 | `/afar dashboard` | 標準ブラウザーにローカルページが開きます（127.0.0.1 のみ。リンクは 1 分以内に 1 回だけ有効）。ペアリングを含むすべての変更はページ上で確認します。パネルと同じ手順でのリレー設定（Tailscale のサインイン用リンクと QR コード）、別アカウントからのセッション移動、各 Chrome プロファイルの DevTools スイッチやこのセッションの直近の Afar の記録の確認ができます。`/afar dashboard stop`、ページを閉じる操作、15 分間の無操作のいずれかで終了します。Claude が受け取るのは「opened」だけで、ブラウザーツールからはダッシュボードにアクセスできません。 |
| Claude に自分の Chrome を使わせる | 「Chrome につないで」。Claude が `browser_connect` を使います。 | `/afar chrome connect` | 接続を頼む操作自体が同意となります。使わせたい Chrome プロファイルで `chrome://extensions` を開き、デベロッパー モードをオンにして「**パッケージ化されていない拡張機能を読み込む**」を選び、Afar が示すフォルダーから Afar Browser Link を追加します。 |
| 自分のリレーを使う | 「自分用の Afar リレーを設定して」。 | `/afar relay` | Cloudflare の場合はブラウザーでサインインし、サーバーを使う場合はそこで指定のコマンドを 1 つ実行します。すべての方法は[リレー](relays.md)と[デプロイ手順](deploy.md#自分のリレー)を参照してください。 |
| 専用サーバーを使わない | [サーバーを用意しない手順](no-server.md)に従います。このコンピューターでリレーを動かし、Tailscale Funnel で公開します。 | | |
| サーバーも Tailscale アプリも使わない | 「サーバーを用意せずに Afar を使いたい」。Claude が `net_setup` を呼び出し、このコンピューターで動くリレーを Afar 内蔵の Tailscale ノードで公開します。`net_status` で進捗を確認できます。 | `/afar relay` で **On this computer, no server** を選択 | 確認に同意し、パネルに表示されたリンクまたは QR コードから、ブラウザーで Tailscale に一度サインインします。求められたら HTTPS と Funnel を許可します。詳しくは[内蔵ノードのガイド](../dev/no-server-embedded.md)を参照してください。 |

再起動後に Claude Code に貼り付けて使える例です。

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## ツールの確認方法

- `afar_keep_on` と `afar_keep_off` は、項目を追加または削除する前に、コンピューターの Claude Code の確認ダイアログで同意を求めます。スマホからは回答できません。`browser_connect` は Chrome の利用が必要な依頼で Claude が呼び出し、追加の確認は行いません。実行前にヘルパーを所定の SHA-256 と照合します。`afar_status` と `afar_doctor` は読み取り専用です。
- 接続後は `browser_act` で 1 ステップ操作し、`browser_fill` でフォームの複数のテキスト欄をまとめて入力できます。フォームの送信は行いません。パスワード、ワンタイムコード、カード番号を入力しないよう Claude に指示しており、慎重モードでは Afar もその欄への入力を拒否します。`browser_upload` はコンピューターのファイルをページのファイル欄に添付しますが、`.env` や鍵などの秘密ファイルはアップロードしません。`browser_batch` は最大 10 件の `browser_act` を順に実行し、最初に失敗した時点、または本人の判断を必要とした操作の直後に停止します。通常は Claude が判断し、本人が依頼していない送信、支払い、削除などの取り消せない操作の前にチャットで確認します。プロファイルの慎重モード（[Chrome](chrome.md)）をオンにすると、新しいサイトを開く前、購入・支払い・送信・投稿・削除・フォーム送信・アカウント変更とみられるクリックの前、ファイルのアップロード前（名前を表示）に、コンピューターまたはペアリング済みのスマホで Afar が確認します。ページが実際にフォームの送信、支払い、アップロード、ダウンロードを試みる際にも再度確認します。その操作について Claude がチャットでもう一度尋ねることはなく、拒否した場合に別の方法を試すこともありません。
- ペアリングでは必ず本人がスマホを使います。Claude が受け取るのは QR コードが表示されているかどうかだけで、リンクやコードの中身は見えません。
- Claude Code の権限設定も適用されます。たとえば `mcp__afar__afar_keep_on` を拒否するルールがあれば、そのツールは実行できません。
- 応答できる人がいない場合（`claude -p` や SDK 経由で Claude Code を動かすアプリ）、本人の操作を必要とするツールは実行を断り、代わりに入力するコマンドを示します。`afar_status` と `afar_doctor` はそのまま応答します。

## Afar を読み込まないエージェントの場合

Codex、Cursor などのシェルエージェントでも、上記のインストールと `claude plugin list` での確認ができます。Afar のツールが動くのは Claude Code セッション内です。以降の手順はコンピューターで Claude Code を開き（ターミナルまたは Claude Desktop）、Claude に頼むか表のコマンドを入力してください。`claude -p "pair my phone"` を実行しても、QR コードを読み取る人がいないのでペアリングは行われません。
