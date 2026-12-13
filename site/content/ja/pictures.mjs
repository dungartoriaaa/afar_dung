// Every picture the Japanese pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-ja-light.webp`, dark: `screens/${name}-ja-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "デスクトップのブラウザーで開いた Afar。サイドバーにプロジェクト別のセッションが並び、開いている Claude Code セッションが npm run migrate:dev を実行してよいか確認している。" },
  home: { ...screen("home"), isPhone: true, alt: "スマホで開いた Afar のホーム画面。「要対応」に 2 件のセッションがあり、その下に最近のセッション、プロジェクトの順に並ぶ。" },
  approve: { ...screen("approve"), isPhone: true, alt: "スマホに「このコマンドを実行しますか？」と表示されている。コマンドは npm run migrate:dev で、選択肢は Yes、Yes, and don't ask again、No の 3 つ。" },
  thread: { ...screen("thread"), isPhone: true, alt: "Yes を選んだあとの同じセッション。マイグレーションは実行済みで、4 項目中 2 項目が完了し、Claude の返信が少しずつ表示されている。" },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "スマホのセッション。Claude が Chrome の Work プロファイルを選び、example.com/pricing を開いてスクリーンショットを撮り、Yearly をクリックした。" },
  server: { ...screen("server"), isPhone: true, alt: "スマホの Afar に、build-server というコンピューターのセッションが並ぶ。うち 2 件が回答待ち。" },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "スマホでセッションを始める画面。Claude Desktop、Work アカウントのターミナル、Personal アカウントのターミナル、VS Code が並ぶ。" },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "「別のアカウントで続ける」の画面。セッションは Work で動いていて、Personal を選べる。" },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "コピーか移動かを選ぶ画面。コピーすると両方のアカウントに会話が残る。移動できるのは、コンピューターでセッションが終了してから。" },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "Afar のダッシュボードの Accounts ページ。Claude Desktop、Personal、Work のそれぞれにメールアドレス、フォルダー、実行中のセッションが表示され、その下にアカウントの追加とセッションの移動が続く。",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome の Check pricing という青いタブグループに Claude のタブが 2 つあり、Afar Browser Link のポップアップは接続中と表示している。横のスマホでは、同じセッションにブラウザーの操作が 1 つずつ並ぶ。",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "Afar Browser Link のポップアップ。接続中の表示、セッション別の Claude のタブグループ、DevTools へのフルアクセスと慎重モードのスイッチ、このブラウザーで Claude を停止するボタンがある。" },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "自分で開いたタブのポップアップ。Fix checkout flow セッションを選び、「このタブをClaudeに任せる」をクリックする。" },
};
