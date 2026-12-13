const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/ja";

export default {
  path: "/ja/claude-code-on-a-server/",
  updated: "2026-12-14",
  title: "サーバーの Claude Code をスマホから使う | Afar",
  description: "SSH で接続した Linux サーバーで Claude Code を動かし、スマホやブラウザーから操作できます。SSH を閉じてもセッションは続きます。VPN もポート開放も不要です。",
  sections: [
    {
      type: "hero",
      title: "サーバーの Claude Code をスマホから使う",
      lead: "サーバーで Claude Code を起動したら、SSH は閉じてかまいません。セッションの続きは、スマホや好きなブラウザーから操作できます。",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "どんなときに役立つか",
      body: [
        "時間のかかる作業は、常時稼働のマシンで動かすのが向いています。ただ、SSH のウィンドウで許可を求められると、誰かがそのウィンドウに戻るまで作業が止まります。",
        "サーバーに Afar を入れておくと、その確認がスマホに届きます。ノート PC を閉じてもセッションは動き続け、どこにいても内容を読み、回答し、次のプロンプトを送れます。",
        "サーバーは外に接続するだけなので、NAT の内側にあっても使えます。ポート開放も VPN も不要です。",
      ],
    },
    {
      type: "install",
      title: "手軽な方法：SSH と tmux",
      lead: "サーバーにログインし、そこに Afar をインストールします。サーバーには Claude Code 2.1.287 以降と、SSH のウィンドウを閉じてもセッションを残すための `tmux` が必要です。",
      steps: [
        { title: "`tmux` で Claude Code を起動", body: "`tmux new -s afar`、`claude` の順に実行します。あとで戻るには `tmux attach -t afar` を実行します。" },
        { title: "`/afar` と入力", body: "ターミナルに表示された QR コードを読み取り、6 桁のコードを入力します。ブラウザーで使う場合は、代わりに `/afar pair link` で使い切りのリンクを表示できます。" },
        { title: "SSH のウィンドウを閉じる", body: "セッションはサーバーで動き続け、スマホからそのまま操作できます。" },
      ],
      note: "サーバーでは、それぞれが自分の Claude アカウントでログインします。Afar がログイン情報を見たり、保存したり、転送したりすることはありません。",
    },
    {
      type: "prose",
      title: "いつでも使えるサーバーにする",
      body: "ブラウザーやスマホだけで使い、ログアウトや再起動のあとも Claude Code を動かしておきたいサーバーには、セットアップスクリプトがあります。対応しているのは Ubuntu 22.04、Ubuntu 24.04、Debian 12 です。root ではなく、サーバーを使う本人のアカウントで実行してください。",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "`curl`、`tmux`、Claude Code、Afar プラグインのうち、入っていないものをインストールします。",
        "Claude Code を systemd のユーザーサービスとしてバックグラウンドで動かし、サーバーの起動時に自動で立ち上げます。",
        "ペアリングリンクを表示します。使えるのは 10 分以内に 1 回だけです。",
      ],
      after: `スクリプトは何度実行してもかまいません。2 回目以降は足りない部分だけを補います。複数のサーバー、チームのリレー、ソースからのインストールについては[サーバーのガイド](${GUIDE}/server.md)をご覧ください。`,
    },
    {
      type: "facts",
      title: "ほかの方法と、向いている場合",
      body: "Claude Code 自体にもリモートのマシンを使う方法があり、プラグインは不要です。",
      items: [
        { title: "SSH で Claude Desktop を使う", body: `Claude Desktop は[リモートのマシンでセッションを動かせます](${DOCS}/desktop#ssh-sessions)。操作はアプリの画面で行います。Claude Desktop を入れたコンピューターで作業する場合に向いています。` },
        { title: "サーバーで Remote Control を使う", body: `[tmux か screen の中で](${DOCS}/remote-control#limitations) \`claude\` を起動し、Claude アプリでセッションを開きます。Claude のプランがある場合に向いています。詳しくは[比較のページ](page:remote-control)をご覧ください。` },
        { title: "クラウドのセッション", body: `Claude Code は[クラウドで動かす](${DOCS}/claude-code-on-the-web)こともできます。リポジトリが GitHub にあり、作業に自分のサーバーが必要ない場合に向いています。` },
        { title: "Afar", body: "スマホやブラウザーを画面として使いたい、アプリは入れたくない、自分のリレーを使えるようにしたい、という場合に向いています。" },
      ],
    },
    {
      type: "prose",
      title: "チームで使う",
      body: "チームのサーバーをまとめて、チーム専用の 1 つのリレーにつなげます。リレーは自分たちのドメインにも、プライベートネットワークにも置けます。サーバーのアカウントと Claude へのログインは、一人ひとり別々のままです。",
      list: [
        "リレーを使えるコンピューターは、アクセスキーで決まります。スマホにキーは不要です。",
        "リレーが運ぶのは暗号化されたメッセージだけです。誰のセッションも読めません。",
        "プライベートネットワークの中では通常の http でも使えますが、通知、ホーム画面への追加、Face ID や指紋でのロックには https が必要です。",
      ],
      after: `まずは[自分のサーバーでリレーを動かす手順](${GUIDE}/self-hosted-relay.md)をご覧ください。`,
    },
    {
      type: "faq",
      items: [
        { docs: "SSH で接続したヘッドレスサーバーの Claude Code をスマホから使える？" },
        { docs: "VPN やポート開放、自分専用のサーバーは必要？" },
        { q: "systemd がないサーバーでも使える？", a: "はい。その場合は、セットアップスクリプトがバックグラウンドの Claude Code を直接起動し、利用者の crontab に `@reboot` の行を追加します。スクリプトがパッケージのインストールに使うのは apt だけなので、ほかの Linux ディストリビューションでは先に `curl` と `tmux` をインストールしてください。" },
        { q: "ペアリングリンクをほかの人に開かれたら？", a: "最初に開いた人のブラウザーがペアリングされ、そのサーバーの Claude Code を使えるようになります。リンクは必ず、本人だけに届くメッセージで送ってください。使えるのは 10 分以内に 1 回だけです。リンクによるペアリングはすべてサーバーのログに記録され、ペアリング済みのデバイスにも表示されます。デバイスはいつでも削除できます。" },
        { docs: "スマホの接続が切れたら Claude Code のセッションはどうなる？" },
      ],
    },
    { type: "guides" },
  ],
};
