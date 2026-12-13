# Afar ドキュメント

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · [简体中文](../zh-CN/README.md) · **日本語** · [한국어](../ko/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [Français](../fr/README.md)</sub>

初めての方は[はじめに](getting-started.md)をお読みください。使い方を詳しく知りたいときは、以下のガイドから探せます。

## 使い方ガイド

| ガイド | 内容 |
| --- | --- |
| [はじめに](getting-started.md) | インストール、最初のスマホやブラウザーとのペアリング、アンインストール |
| [スマホアプリ](phone-app.md) | セッション一覧、承認、プロンプトとファイルの送信、新規セッション、デスクトップでの画面構成 |
| [リレー](relays.md) | スマホからコンピューターに接続する方法、リレーの切り替え、利用上限 |
| [このコンピューターでリレーを動かす（Tailscale Funnel）](no-server.md) | サーバーを用意せずに、おすすめのリレーを使う手順 |
| [リレーのセルフホスト](self-hosted-relay.md) | 自分の Linux サーバーで `afar-core relay serve` を動かす手順 |
| [Cloudflare または Docker で自分のリレーを動かす](deploy.md#自分のリレー) | 自分の Cloudflare アカウントへのデプロイ、Docker イメージの起動 |
| [社内ネットワークで使う](private-network.md) | プライベートアドレスのリレーに HTTP で接続する方法 |
| [直接接続](direct-link.md) | スマホがリレーを介さずに通信する条件と、直接接続をオフにする方法 |
| [Chrome](chrome.md) | 自分の Chrome プロファイルで Claude に作業を頼む方法 |
| [アカウント](accounts.md) | 複数の Claude Code アカウントの使い分けとセッションの引き継ぎ |
| [SSH 経由でサーバーを使う](server.md) | 画面のない Linux サーバーで Claude Code を動かし、スマホやブラウザーから操作する手順 |
| [AI エージェントに設定を頼む](agents.md) | Claude、Codex などに Afar のインストールや設定を頼む方法 |
| [アップデート](updating.md) | 新しいバージョンへの更新手順と引き継がれるデータ |
| [よくある質問](faq.md) | スマホでの承認や通知、ウィンドウを閉じてもセッションを続ける方法、Chrome プロファイルや複数アカウントの使い方 |
| [トラブルシューティング](troubleshooting.md) | よくある問題と対処方法 |
| [プライバシーとセキュリティ](privacy-security.md) | 暗号化の対象、リレーから見える情報、ペアリングしたスマホでできること |

脆弱性の報告方法は [SECURITY.md](../../SECURITY.md)、プライバシーポリシーは [PRIVACY.md](../../PRIVACY.md) をご覧ください。

## 開発者向け資料

以下の表にある `dev/` ディレクトリの資料は英語です。

| ページ | 内容 |
| --- | --- |
| [開発者向け概要](../dev/README.md) | リポジトリの構成と開発の始め方 |
| [アーキテクチャ](../dev/architecture.md) | mod、ヘルパー、リレー、スマホアプリ、ストリーミング、脅威モデル |
| [プロトコル](../dev/architecture.md#protocol) | ルーム、メールボックス、エンベロープ、メッセージの種類。実装は [`packages/protocol`](../../packages/protocol/README.md) |
| [リレー経路](../dev/relay-paths.md) | 複数のリレー経由で同じコンピューターに接続する仕組み |
| [Chrome との接続](../dev/chrome-link.md) | ヘルパーと拡張機能の間の通信仕様 |
| [環境とアカウント](../dev/environments.md) | 1 台で複数の Claude Code 環境とアカウントを使う仕組み |
| [テスト](../dev/testing.md) | 各テストスイートと実行方法 |
| [リリース](../dev/releasing.md) | バージョン管理、ヘルパーのリリース、拡張機能とデプロイ |
| [共有リレーとアプリのデプロイ](deploy.md#共有リレーとスマホアプリの運用メンテナー向け) | ホスティングしているリレーとスマホアプリを配備するメンテナー向けの手順 |
