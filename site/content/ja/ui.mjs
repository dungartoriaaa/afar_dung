// Words every Japanese page shares.
export default {
  language: "日本語",
  ogLocale: "ja_JP",
  about: "Afar は無料でオープンソースの Claude Code 用プラグインです。スマホや別のブラウザーから Claude Code のセッションを確認・操作でき、ログイン済みの Chrome で Claude に作業を頼むこともできます。",
  socialAlt: "スマホから Claude Code を操作。ターミナルの Claude Code セッションと、スマホに表示した同じセッション。",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome"],
  skip: "本文へ移動",
  actions: { install: "インストール", github: "GitHub で見る" },
  code: { copy: "コピー", copied: "コピーしました" },
  viewer: { label: "画像", enlarge: "拡大", close: "閉じる" },
  nav: {
    label: "ページ",
    language: "言語",
    phone: "スマホから使う",
    server: "サーバーで使う",
    accounts: "アカウント",
    "api-key": "API キー",
    "remote-control": "Remote Control と比較",
    chrome: "Claude in Chrome と比較",
  },
  install: {
    title: "2 つのコマンドでインストール",
    lead: "`claude` コマンドが使えるシェルで実行します。Windows、macOS、Linux のどれでもかまいません。Claude Code 2.1.287 以降が必要です（`claude --version` で確認）。Claude Desktop には、これより新しいバージョンが入っています。",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "`/afar` と入力", body: "新しい Claude Code セッションで入力します。すでに開いているセッションでは、先に `/reload-plugins` と入力してください。スマホからこのコンピューターに接続する方法を聞かれるので、Enter を押しておすすめの方法を選びます。" },
      { title: "QR コードを読み取る", body: "スマホのカメラで読み取ると、スマホのブラウザーで Afar が開きます。アプリストアもログインも不要です。" },
      { title: "6 桁のコードを入力", body: "スマホに表示されたコードをコンピューターに入力します。ペアリングは一度だけです。再起動やアップデートのあとも、そのまま使えます。" },
    ],
    note: "iPhone では、Afar をホーム画面に追加し、そこから開いてペアリングしてください。iPhone で通知を受け取れるのは、ホーム画面のアプリだけです。詳しい手順は[はじめに](https://github.com/nk-batman21/afar/blob/main/docs/ja/getting-started.md)をご覧ください。",
  },
  guides: {
    title: "Afar をもっと詳しく",
    items: {
      phone: "Claude Code をスマホから操作する",
      server: "サーバーの Claude Code をスマホから使う",
      accounts: "1 台で複数の Claude Code アカウントを使い分ける",
      "api-key": "API キーのまま Claude Code をスマホから操作する",
      "remote-control": "Afar と Claude Code Remote Control を比較する",
      chrome: "Afar と Claude in Chrome を比較する",
    },
  },
  faq: {
    title: "よくある質問",
    more: "ほかの質問への回答は[ドキュメント](https://github.com/nk-batman21/afar/blob/main/docs/ja/faq.md)にあります。うまく動かないときは `/afar doctor` と入力してください。設定を点検し、対処方法を表示します。",
  },
  footer: {
    license: "Afar は無料のオープンソースソフトウェアです（MIT ライセンス）。",
    independent: "独立したプロジェクトであり、Anthropic による開発・推奨は受けていません。",
    label: "その他",
    links: [
      { label: "ドキュメント", href: "https://github.com/nk-batman21/afar/blob/main/docs/ja/README.md" },
      { label: "プライバシーとセキュリティ", href: "https://github.com/nk-batman21/afar/blob/main/docs/ja/privacy-security.md" },
      { label: "問題を報告", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
