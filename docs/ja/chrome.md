# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · [简体中文](../zh-CN/chrome.md) · **日本語** · [한국어](../ko/chrome.md) · [Español](../es/chrome.md) · [Português (Brasil)](../pt-BR/chrome.md) · [Deutsch](../de/chrome.md) · [Français](../fr/chrome.md)</sub>

Claude Code は、自分のコンピューターの Chrome を、普段サイトにログインしているプロファイルで操作できます。開いているタブを読む、画面を順にクリックする、フォームに入力する、スクリーンショットを撮る、ページのコンソールエラーやネットワークリクエストを調べるといった作業を、コンピューターからでもスマホからでも頼めます。操作とスクリーンショットはセッションに表示されます。

ターミナルまたは Claude Desktop の Claude Code 2.1.328 以降が必要です。

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="左側の Chrome には料金ページが開いており、青い「Check pricing」グループに Claude のタブが 2 つある。Afar Browser Link は接続中。右側の Afar の同じセッションには、選んだプロファイル、開いたページ、Yearly をクリックした操作、前後のスクリーンショットが並ぶ。">
</picture>

## 画面で確認できること

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="スマホのセッション。Claude が Work プロファイルを選び、example.com/pricing を開いてスクリーンショットを撮り、Yearly をクリックしてもう一度撮影している。"></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="Afar Browser Link のポップアップ。接続中の表示、このタブが Claude のグループにあること、セッション別のタブグループ、DevTools へのフルアクセスと慎重モードのスイッチ、停止ボタンが見える。"></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="自分で開いたタブのポップアップで「Fix checkout flow」セッションを選び、「このタブをClaudeに任せる」をクリックする。"></td>
</tr>
<tr>
<td valign="top"><b>セッションに残る操作履歴。</b>選ばれたプロファイル、ページ、クリック、フォームの操作、スクリーンショットを、コンピューターとスマホの両方で確認できます。</td>
<td valign="top"><b>拡張機能のポップアップ。</b>セッションごとのタブグループを確認し、「DevTools へのフルアクセス」と「慎重モード」を切り替えられます。「このブラウザでClaudeを停止」を押すと操作が止まります。</td>
<td valign="top"><b>タブを任せる。</b>開いているタブでセッションを選び、ボタンを押すと、そのタブがセッションのグループに加わります。</td>
</tr>
</table>

## Chrome プロファイルごとの初期設定

1. Claude に「Chrome につないで」と頼むか、`/afar chrome connect` と入力します。この操作が接続への同意となります。Afar がヘルパーをダウンロードして所定の SHA-256 と照合し、Afar Browser Link が入っているフォルダーを表示します。
   - Windows：`%LOCALAPPDATA%\Afar\extension`
   - macOS：`~/Library/Application Support/Afar/extension`
   - Linux：`~/.local/state/afar/extension`
2. Claude に使わせたい Chrome プロファイルで `chrome://extensions` を開き、「**デベロッパー モード**」をオンにします。
3. 「**パッケージ化されていない拡張機能を読み込む**」をクリックし、表示されたフォルダーを選びます。
4. 「example.com を開いてページのタイトルを読んで」「localhost:3000 のタブに何も表示されないのはなぜ？」などと頼んでみてください。

## Afar をアップデートするとき

デベロッパー モードで読み込んだ拡張機能は Chrome が自動更新しないため、Afar が更新します。Afar の更新後、次の Claude Code セッションが新しいバージョンを拡張機能の元のフォルダーに書き込み、拡張機能に再読み込みを指示します。自分で操作する必要はありません。拡張機能のバージョンが古く、自動で再読み込みできないと Claude に言われたら、そのプロファイルで `chrome://extensions` を開き、「**Afar Browser Link**」の再読み込みの矢印を 1 回クリックしてください。

## Claude が使うプロファイル

プロファイルの選択時に確認は表示されません。「Work プロファイルを使って」のように名前を指定すると、それが優先されます。指定しなければ、このコンピューターに保存したデフォルト、直近でタブを選択した接続中のプロファイル、最後に接続したプロファイルの順に選びます。複数のプロファイルが接続されているときは、Claude が使ったプロファイルと切り替え方を知らせます。名前で指定したプロファイルは、以降のセッションでもこのコンピューターのデフォルトになります。1 つのセッションから複数のプロファイルのタブを操作できるので、片方でページを読み、もう片方でフォームを入力することもできます。

## 操作と権限

- **通常は Claude が判断します。** Afar 独自の確認は入りません。送信、支払い、削除など、本人が頼んでいない取り消せない操作をする前に Claude が確認します。
- **慎重モード**はプロファイルごとの設定で、初期状態ではオフです。`/afar chrome careful on`、ダッシュボード、拡張機能のポップアップのいずれかからコンピューターで有効にします。スマホからは切り替えられません。オンにすると、新しいサイトを開く前と、送信や削除、フォーム送信を伴うクリックの前に Afar が確認します。それぞれ「**常に許可**」を選べます。支払いやアカウントのセキュリティ変更は毎回確認します。
- **パスワードとコード。** パスワード、ワンタイムコード、カード番号の入力欄では、Claude は欄の名前を伝え、本人またはパスワードマネージャーに入力を任せるよう指示されています。慎重モードでは Afar 自身もその欄への入力を拒否します。
- **自分で開いたタブ。** Claude のタブはセッション終了まで専用のグループにまとまります。Claude は本人のタブを移動せず、閉じるのは頼まれたときだけです。Claude が使用中のタブで本人が入力すると、拡張機能から再び操作を任せるまで Claude は待機します。
- **デバッグツール。** コンソール、ネットワーク、ページスクリプトの利用には「DevTools へのフルアクセス」が必要です。拡張機能のポップアップでオフにできます。
- **Claude Code の権限ルールも適用されます。** たとえば `mcp__afar__browser_eval` を `permissions.deny` に指定すると、そのツールは使えません。確認を求めるルールがある場合はコンピューターで確認します。
- **接続はローカルのみです。** クラウドを経由せず、Claude がつながるのはこのコンピューターの Chrome だけです。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `/afar chrome connect` | ヘルパーと拡張機能を設定、または再接続 |
| `/afar chrome status` | 接続したプロファイル、慎重モードの状態、常に許可した操作を表示 |
| `/afar chrome careful on` / `off` | プロファイルの慎重モードをオンまたはオフにする |
| `/afar chrome stop` | 接続を終了。拡張機能の停止ボタンでも同じ |
| `/afar chrome forget <site>` / `all` | 慎重モードで「常に許可」した設定を、指定したサイトまたはすべてのサイトから削除 |

内部の仕組みは [Chrome との接続](../dev/chrome-link.md)と[アーキテクチャ](../dev/architecture.md#local-chrome-control)を参照してください。
