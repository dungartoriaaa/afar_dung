// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/ja/claude-code-remote-with-api-key/",
  updated: "2026-12-14",
  title: "Claude Code を API キーのままリモート操作 | Afar",
  description: "API キーや独自の ANTHROPIC_BASE_URL で動く Claude Code をスマホから操作。claude.ai へのログインが必要なものと不要なもの、テスト済みの範囲をまとめました。",
  sections: [
    {
      type: "hero",
      title: "API キーのまま、Claude Code をスマホから操作する",
      lead: "Afar は Claude Code の中で動き、ログイン方法には手を加えません。そのため、API キーでも独自のベース URL でも使えます。",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "claude.ai へのログインが必要なもの",
      body: "Claude Code には、リモート操作の機能と Chrome に接続する機能が用意されています。どちらも claude.ai アカウントを経由するため、構成によっては使えません。",
      list: [
        `**Remote Control** には Pro、Max、Ultra、Team、Enterprise のいずれかのプランが必要で、API キーには対応していません。Amazon Bedrock、Google Cloud の Agent Platform、Microsoft Foundry でも使えず、\`ANTHROPIC_BASE_URL\` が LLM ゲートウェイなど別のホストを指している場合も使えません（[利用条件](${DOCS}/remote-control#requirements)）。`,
        `**Claude in Chrome** には、Claude の有料プランと \`/login\` でのログインが必要です。API キーを使っている場合はオフのままで、上記のクラウドプロバイダー経由でも使えません（[前提条件](${DOCS}/chrome#prerequisites)）。`,
      ],
      after: "Claude のプランがあるなら、この 2 つで足りるかもしれません。どんな場合に向いているかは、[Remote Control](page:remote-control) と [Claude in Chrome](page:chrome) それぞれの比較ページをご覧ください。",
    },
    {
      type: "facts",
      title: "Afar に必要なもの",
      items: [
        { title: "Claude Code（ログイン方法は問いません）", body: `Afar は Claude Code の中で動くプラグインです。この種のプラグインは、[モデルのプロバイダーがどこであっても動きます](${DOCS}/plugins/mods/overview#where-mods-run)。スマホから送ったプロンプトは、コンピューターで入力したときと同じように実行されます。` },
        { title: "スマホから接続できるリレー", body: "Tailscale Funnel を使う自分のコンピューター、自分の Cloudflare アカウント、自分のサーバーのどれかを使います。リレーは暗号化されたメッセージを運ぶだけで、中身は読めません。" },
        { title: "API キーには触れません", body: "Afar が API キーを読み取ったり、送信・中継したりすることはありません。モデルを直接呼び出すこともありません。" },
      ],
    },
    {
      type: "prose",
      title: "テスト済みの範囲",
      list: [
        "**API キーまたは独自のベース URL：** 2026 年 12 月 14 日に、Linux の Claude Code 2.1.346 で、`ANTHROPIC_API_KEY` と `ANTHROPIC_AUTH_TOKEN` のそれぞれを使って試しました。`ANTHROPIC_BASE_URL` の接続先はテスト用サーバーで、実際のプロバイダーではありません。スマホサイズのブラウザーから、ペアリング、セッションの表示、プロンプトの送信、コマンドの許可と拒否ができました。",
        `**Amazon Bedrock、Google Cloud の Agent Platform、Microsoft Foundry：** まだテストしていません。Afar がモデルのプロバイダーと通信することはないので、同じように動くはずです。動かない場合は、[問題を報告](${ISSUES})してください。`,
        "**Chrome：** Afar で Chrome につなぐときも、アカウントは不要です。Claude Code 2.1.328 以降と、拡張機能の Afar Browser Link が必要です（[仕組み](page:chrome)）。",
      ],
    },
    {
      type: "install",
      lead: "`claude` コマンドが使えるシェルで、いつもの環境変数を設定したまま実行します。Claude Code 2.1.287 以降が必要です。",
    },
    {
      type: "feature",
      title: "あとはスマホから使えます",
      body: [
        "すべてのセッションをリアルタイムで確認し、Claude Code と同じ選択肢でコマンドを許可または拒否できます。質問に答える、次のプロンプトを送る、Claude を停止する、といった操作もできます。",
        "スマホでできることは、すべて [Claude Code をスマホから操作する](page:phone)にまとめています。",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Afar を使うには Claude の特定のプランが必要？ API キーでも使える？" },
        { docs: "Claude Code の Remote Control の代わりになるものはある？" },
        { q: "Afar の通信はゲートウェイから見える？", a: "ゲートウェイから見えるのは、Claude Code 自体が送るリクエストだけです。スマホとコンピューターの間の通信は、エンドツーエンドで暗号化されて自分で選んだリレーを通り、モデルのプロバイダーを経由することはありません。" },
        { docs: "VPN やポート開放、自分専用のサーバーは必要？" },
        { docs: "追加のログインなしで Claude in Chrome の代わりに使えるものはある？" },
      ],
    },
    { type: "guides" },
  ],
};
