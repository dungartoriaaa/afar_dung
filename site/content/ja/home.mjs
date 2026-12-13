export default {
  path: "/ja/",
  updated: "2026-12-14",
  title: "Afar: Claude Code をスマホから、普段の Chrome で Claude",
  description: "無料でオープンソースの Claude Code プラグイン。スマホからセッションの確認、コマンドの承認、プロンプトの送信ができ、Claude はログイン済みの Chrome で作業します。",
  sections: [
    {
      type: "hero",
      title: "Claude Code をスマホから。普段の Chrome で Claude。",
      lead: "無料の Claude Code 用プラグインです。コマンドの承認もプロンプトの送信も、どこからでもできます。スマホでのログインは不要です。",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "スマホで見られるもの",
      items: [
        { picture: "home", title: "すべてのセッション", body: "対応が必要なものが先頭に並び、その下に最近のセッションとプロジェクトが続きます。" },
        { picture: "approve", title: "承認待ちのコマンド", body: "コンピューターの Claude Code と同じ選択肢が表示されます。先に答えた側の判断が採用されます。" },
        { picture: "thread", title: "作業の様子", body: "Claude が書くそばから返信が表示されます。ファイルの編集は差分で見られます。" },
        { picture: "chromeSteps", title: "ブラウザーでの操作", body: "Claude が選んだプロファイル、開いたページ、クリックした場所、スクリーンショットがわかります。" },
      ],
      more: "スマホでできることと、コンピューター側で行う操作は、[Claude Code をスマホから操作する](page:phone)にまとめています。",
    },
    {
      type: "showcase",
      title: "普段使っている Chrome で Claude が作業します",
      body: "ページの確認、一連の操作、フォームの入力などを Claude に頼めます。Claude は、あなたが選んだ Chrome プロファイルを使います。ログイン済みのサイトはそのまま使えます。",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "再ログインは不要", body: "拡張機能に専用のアカウントはありません。各サイトのログイン状態もそのままです。" },
        { icon: "laptop", title: "このコンピューターの中だけ", body: "拡張機能が通信するのは、同じコンピューターの Afar だけです。クラウドは経由しません。" },
        { icon: "tabs", title: "専用のタブグループ", body: "Claude があなたのタブを移動することはありません。Claude が使っているタブに自分で入力すると、もう一度任せるまで Claude は待機します。" },
        { icon: "password", title: "パスワードは自分で入力", body: "パスワード、ワンタイムコード、カード番号の入力は、あなたに任せるよう Claude に指示しています。" },
      ],
      more: "設定方法、制限、Anthropic の拡張機能との違いは [Afar と Claude in Chrome](page:chrome) をご覧ください。",
    },
    {
      type: "feature",
      title: "仕事用と個人用のアカウントを 1 台で",
      body: [
        "1 台のコンピューターで複数の Claude Code アカウントを使えます。フォルダーもログインもアカウントごとに別々です。セッションを始めるときにアカウントを選んだり、別のアカウントで会話を続けたりできます。",
        "使い方は[複数の Claude Code アカウント](page:accounts)をご覧ください。",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "間にあるサーバーは、中身を読めません",
      body: "スマホとコンピューターは、どちらも自分の側からリレーに接続します。ポート開放も VPN も不要です。メッセージは一方で暗号化され、もう一方でのみ復号されます。",
      phone: { title: "スマホ", body: "QR コードと 6 桁のコードで、一度だけペアリングします。コンピューターからいつでも削除できます。" },
      relay: { title: "リレー", body: "わかるのは、IP アドレス、通信のタイミング、メッセージのサイズ、どのスマホがどのコンピューターと通信しているかです。プロンプト、出力、ファイル名、セッションのタイトルは見えません。" },
      computer: { title: "コンピューター", body: "Claude Code は今までどおり動きます。Afar が Claude のトークンや API キーを読み取ったり、送信・中継したりすることはありません。" },
      after: "自分専用のリレーを用意できます。自分のコンピューターで Tailscale Funnel を使う（おすすめ）、自分の無料の Cloudflare アカウントに置く、自分のサーバーで動かす、の 3 通りです。Afar の共有リレーは試験運用中で、少し試したいときのためのものです。詳しくは[リレーの比較](https://github.com/nk-batman21/afar/blob/main/docs/ja/relays.md)をご覧ください。",
    },
    { type: "guides", title: "目的から探す" },
    {
      type: "faq",
      items: [
        { docs: "料金はかかりますか？" },
        { docs: "アカウントは必要ですか？" },
        { docs: "Claude Code のどのバージョンに対応していますか？" },
        { docs: "コンピューターを何日もつけたまま、スマホだけで操作できますか？" },
        { docs: "Afar のコマンドを覚える必要はありますか？" },
        { docs: "何を、どの環境でテストしていますか？" },
      ],
    },
  ],
};
