// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/ja";

export default {
  path: "/ja/claude-in-chrome-alternative/",
  updated: "2026-12-14",
  title: "Claude Code 向け Claude in Chrome の代替ツール | Afar",
  description: "Claude Code に自分の Chrome プロファイルを使わせる方法。拡張機能にアカウントは不要です。ログイン、設定、対応ブラウザー、権限を Claude in Chrome と比較しました。",
  sections: [
    {
      type: "hero",
      title: "Claude Code 向け Claude in Chrome の代替ツール",
      lead: "Claude Code は、名前で指定した Chrome プロファイルで作業します。サイトはログイン済みのまま使えます。拡張機能にアカウントはありません。",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "項目ごとの比較",
      body: "このページの Claude in Chrome についての記述は、2026 年 12 月 14 日に確認した Claude Code のドキュメントに基づき、出典へのリンクを付けています。製品は変わることがあるため、リンク先の内容を優先してください。",
      head: ["項目", "Afar", "Claude in Chrome"],
      rows: [
        ["必要なもの", "Claude Code 2.1.328 以降。ターミナルでも Claude Desktop でも、今のログイン方法のまま使えます。", `Anthropic と直接契約したプランと \`/login\`。API キーを使っている場合、Claude Code では[オフのまま](${DOCS}#prerequisites)です。`],
        ["拡張機能のアカウント", "ありません。", `あります。Claude Code と同じ claude.ai アカウントと[組織](${DOCS}#extension-signed-in-to-a-different-organization)でログインします。`],
        ["ブラウザーへの接続", "同じコンピューターの中だけです。拡張機能は、そこで動く Afar のヘルパーと通信します。", `Claude Code から [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages) に接続できる必要があります。`],
        ["拡張機能の入れ方", "Chrome のデベロッパー モードで、プロファイルごとに一度だけ手動で読み込みます。その後の更新は Afar が行います。", `Chrome ウェブストアから入れます。[手順の案内](${DOCS}#install-the-extension-when-claude-asks)があります。`],
        ["対応ブラウザー", "Google Chrome で動作を確認しています。ヘルパーは Edge と Brave にも登録されますが、動作は未確認です。", `Chrome と Edge です。Brave、Arc、Vivaldi、Opera でも[接続できます](${DOCS}#prerequisites)。`],
        ["プロファイルが複数あるとき", "「Work プロファイルを使って」のように名前で指定すると、それが既定になります。1 つのセッションで、接続中のすべてのプロファイルのタブを使えます。", `複数のブラウザーが接続されているときは、[どれを使うか自分で選びます](${DOCS}#get-started-in-the-cli)。切り替えには \`/chrome\` を使います。`],
        ["ログイン済みのサイト", "使えます。そのプロファイルのログイン状態のままです。", `使えます。[ブラウザーのログイン状態を共有](${DOCS})します。`],
        ["Claude のタブの場所", "セッションごとのタブグループに入ります。すでに開いているタブを任せることもできます。", `セッションに紐づいた[タブグループ](${DOCS})に入ります。`],
        ["操作前の確認", "通常は Claude が判断します。プロファイルごとの慎重モードをオンにすると、新しいサイトを開く前と、送信・削除・支払いのボタンをクリックする前に確認します。", `[Claude Code に聞かれたとき](${DOCS}#manage-site-permissions)に、サイトを承認します。そのセッションの間ずっと許可することもできます。`],
        ["パスワードの入力", "自分で行います。パスワード、ワンタイムコード、カード番号の入力は、あなたに任せるよう Claude に指示しています。慎重モードでは Afar 自身もその欄への入力を拒否します。", `自分で行います。ログインページや CAPTCHA では Claude が[一時停止](${DOCS})し、対応を求めます。`],
        ["そのほか", "各操作とスクリーンショットは、ペアリングしたスマホにも表示されます。", `[GIF の録画](${DOCS}#record-a-demo-gif)と、拡張機能に保存する[ショートカットやスケジュールタスク](${DOCS}#extension-signed-in-to-a-different-organization)があります。`],
      ],
    },
    {
      type: "verdict",
      title: "どちらが合うか",
      sides: [
        {
          title: "Claude in Chrome が向いている場合",
          items: [
            `Claude のプランがあり、[Chrome ウェブストア](${DOCS}#prerequisites)から入れたい`,
            `何も設定しなくても、[新しいサイトのたびに確認](${DOCS}#manage-site-permissions)してほしい`,
            `[Arc、Vivaldi、Opera](${DOCS}#prerequisites) のどれかを使っている`,
            `[GIF の録画](${DOCS}#record-a-demo-gif)や、拡張機能のスケジュールタスクが必要`,
          ],
        },
        {
          title: "Afar が向いている場合",
          items: [
            `Claude Code を API キーで使っている（Claude in Chrome は[非対応](${DOCS}#prerequisites)）`,
            "ブラウザーでのログインをこれ以上増やしたくない",
            "仕事用と個人用の Chrome プロファイルを分けていて、Claude が使うほうを指定したい",
            "ブラウザーでの操作をスマホから見守りたい",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Chrome プロファイルを接続する",
      body: "先に Afar をインストールします（[2 つのコマンド](#install)）。続いて、プロファイルごとに一度だけ次の手順を行います。",
      steps: [
        "Claude に「Chrome につないで」と頼むか、`/afar chrome connect` と入力します。Afar がヘルパーをダウンロードして所定の SHA-256 と照合し、拡張機能の入ったフォルダーを知らせます。",
        "Claude に使わせたいプロファイルで `chrome://extensions` を開き、**デベロッパー モード**をオンにします。",
        "「**パッケージ化されていない拡張機能を読み込む**」をクリックし、そのフォルダーを選びます。",
        "「example.com を開いてページのタイトルを読んで」「localhost:3000 のタブに何も表示されないのはなぜ？」などと頼んでみてください。",
      ],
      after: `コンソール、ネットワーク、ページスクリプトを使うには「DevTools へのフルアクセス」が必要です。拡張機能のポップアップにあるスイッチで、オフにもできます。そのほかの説明は [Chrome のガイド](${GUIDE}/chrome.md)をご覧ください。`,
    },
    {
      type: "feature",
      title: "作業が見えて、止められます",
      body: "拡張機能のポップアップには、Claude のタブグループがセッションごとに並びます。このブラウザーで Claude を停止するボタンも 1 つあります。自分で開いたタブは、セッションを選んで 1 回クリックすると任せられます。",
      list: [
        "Claude があなたのタブを閉じるのは、頼まれたときだけです。移動することはありません。",
        "Claude が使っているタブに自分で入力すると、もう一度任せるまで Claude は待機します。",
        "Claude Code の設定にある拒否ルールは、Afar のブラウザーツールにも適用されます。",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "追加のログインなしで Claude in Chrome の代わりに使えるものはある？" },
        { docs: "ログイン済みの Chrome をそのまま Claude Code に操作してもらうには？" },
        { docs: "Claude が使う Chrome プロファイルを指定するには？" },
        { docs: "複数のセッションで同時に Chrome を使うとタブが混ざる？" },
        { docs: "Microsoft Edge や Brave でも使える？" },
        { q: "ブラウザーで Claude が危険な操作をするのを防ぐには？", a: "パスワード、ワンタイムコード、カード番号の入力は、あなたに任せるよう Claude に指示しています。プロファイルの**慎重モード**をオンにすると、Afar 自身もこれらの欄への入力を拒否し、Claude が新しいサイトを開く前や、支払い、送信、削除のボタンを押す前に確認します。拡張機能のポップアップには、そのブラウザーでの Claude の操作をすぐに止めるボタンもあります。" },
      ],
    },
    { type: "guides" },
  ],
};
