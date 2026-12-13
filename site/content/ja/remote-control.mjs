// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/ja/claude-code-remote-control-alternative/",
  updated: "2026-12-14",
  title: "Claude Code Remote Control の代替ツール | Afar",
  description: "Afar と Claude Code Remote Control の比較。ログイン、セッションを開ける人、間にあるサーバーから見える内容、権限モード、設定方法を出典付きでまとめました。",
  sections: [
    {
      type: "hero",
      title: "Claude Code Remote Control の代替ツール",
      lead: "Afar なら、スマホで Claude にログインしなくても Claude Code を操作できます。間にあるリレーはメッセージを読めません。",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "どちらが合うか",
      sides: [
        {
          title: "Remote Control が向いている場合",
          items: [
            `Claude のプランがあり、設定に手間をかけたくない（Claude Code で[コマンドを 1 つ](${RC}#start-a-remote-control-session)実行するだけ）`,
            `Anthropic のアプリを [App Store か Google Play](${DOCS}/mobile#get-the-app) から入れて使いたい`,
            `[VS Code の拡張機能](${RC}#start-a-remote-control-session)で作業している`,
            `ターミナルのセッションを[スマホから](${DOCS}/mobile#limitations) Accept edits や Auto に切り替えたい`,
          ],
        },
        {
          title: "Afar が向いている場合",
          items: [
            `Claude Code を API キーで使っている（Remote Control は[非対応](${RC}#requirements)）`,
            "スマホで Claude にログインしたくない",
            "間にあるサーバーは自分のものを使い、そのサーバーにも中身を読ませたくない",
            "拡張機能にログインせずに、自分の Chrome でも Claude を使いたい",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "いちばんの違いは、間にあるサーバー",
      body: "どちらも Claude Code とファイルはコンピューターに置いたままで、メッセージはサーバーを経由します。違うのは、そのサーバーに何が保管されるかです。",
      phone: { title: "スマホ", body: "QR コードと 6 桁のコードで、コンピューターごとにペアリングします。スマホでは Claude にログインしていません。" },
      relay: { title: "Afar のリレー", body: "暗号化されたメッセージを転送します。スマホがオフラインの間は、暗号化したまま保管します。ほとんどのメッセージは最長 1 日、判断待ちのリクエストは最長 1 週間です。" },
      computer: { title: "コンピューター", body: "会話はここに残ります。上にスクロールすると、過去のメッセージがここから読み込まれます。" },
      after: `プライバシーのために Afar に移る場合は、Remote Control もオフにしてください。接続している間、会話の記録が保存されるためです。設定項目は [\`disableRemoteControl\`](${RC}#connection-and-security) です。`,
    },
    {
      type: "compare",
      title: "項目ごとの比較",
      body: "このページの Remote Control についての記述は、2026 年 12 月 14 日に確認した Claude Code のドキュメントに基づき、出典へのリンクを付けています。製品は変わることがあるため、リンク先の内容を優先してください。",
      head: ["項目", "Afar", "Remote Control"],
      rows: [
        ["必要なもの", "Claude Code 2.1.287 以降。今のログイン方法のまま使えます。Afar がログイン情報に触れることはありません。", `Pro、Max、Ultra、Team、Enterprise のいずれかのプランと、claude.ai へのログイン。API キー、LLM ゲートウェイ、Amazon Bedrock などのプロバイダーでは使えません。[利用条件](${RC}#requirements)`],
        ["スマホで行うこと", "ログインは不要です。QR コードを読み取り、コンピューターに 6 桁のコードを入力します。Afar はスマホのブラウザーで動きます。", `Claude アプリか claude.ai/code を開き、Claude Code と同じアカウントと組織で[ログイン](${DOCS}/mobile#get-the-app)します。`],
        ["セッションを開けるデバイス", "そのコンピューターとペアリングしたスマホとブラウザーだけです。", `自分のアカウントでログインしているデバイスです。[Trusted Devices](${RC}#trusted-devices)（初期設定ではオフ）を使うと、登録したデバイスだけに限定できます。`],
        ["サーバーから見える内容", "入力した内容も、画面に表示される内容も見えません。メッセージはエンドツーエンドで暗号化されます。リレーからわかるのは、IP アドレス、通信のタイミング、サイズ、どのスマホがどのコンピューターと通信しているかです。", `通信は TLS で Anthropic API を経由します。接続している間、会話の記録は [Anthropic のサーバーに保存されます](${RC}#connection-and-security)。`],
        ["サーバーの持ち主", "自分です。Tailscale Funnel を使う自分のコンピューター、自分の Cloudflare アカウント、自分のサーバーのどれかを使います。少し試すための共有リレーもあります。", `Anthropic です。[自分で動かすものはありません](${RC}#connection-and-security)。`],
        ["ポート開放", "不要です。コンピューターから外に接続するだけです。", `不要です。[コンピューターから外に接続するだけ](${RC}#connection-and-security)です。`],
        ["セッションが動く場所", "ターミナルか Claude Desktop です。自分のコンピューターでも、SSH で接続したサーバーでも動きます。", `ターミナル、Claude Desktop、[VS Code](${RC}#start-a-remote-control-session) のいずれかです。`],
        ["スマホから選べるモード", "ターミナルのセッションではプランモードです。Claude Desktop のセッションでは Desktop が提供するどのモードも選べます。確認が減るモードにするときは、コンピューターでも確認します。", `Manual、Accept edits、Plan、Auto です。[Bypass permissions は選べません](${DOCS}/mobile#limitations)。`],
        ["ウィンドウをすべて閉じたとき", "`/afar keep-on` を使うと、Claude Code のウィンドウを 1 つも開いていなくてもコンピューターに接続できます。", `\`claude\` のプロセスが止まるとセッションは[オフラインになり](${RC}#limitations)、自分で再開するまで戻りません。`],
        ["通知", "Claude が応答を求めたときや作業を終えたときに届きます。iPhone では、ホーム画面に追加したアプリと iOS 16.4 以降が必要です。", `Claude アプリからプッシュ通知が届きます。\`/config\` に[スイッチが 2 つ](${RC}#mobile-push-notifications)あります。`],
        ["開発元", "独立したオープンソースプロジェクトです。最初のリリースは 2026 年 12 月です。", `Anthropic です。[Claude Code の機能](${RC})の 1 つです。`],
      ],
    },
    {
      type: "install",
      title: "Remote Control と並べて試す",
      lead: "Afar が Claude Code の機能を置き換えることはなく、両方を併用できます。Claude Code 2.1.287 以降が必要です。",
    },
    {
      type: "faq",
      items: [
        { docs: "Claude Code の Remote Control の代わりになるものはある？" },
        { docs: "Afar を使うには Claude の特定のプランが必要？ API キーでも使える？" },
        { docs: "Claude Code の許可リクエストをスマホから承認するには？" },
        { docs: "スマホの接続が切れたら Claude Code のセッションはどうなる？" },
        { docs: "スマホから自分のコードは見えますか？" },
        { docs: "何を、どの環境でテストしていますか？" },
      ],
    },
    { type: "guides" },
  ],
};
