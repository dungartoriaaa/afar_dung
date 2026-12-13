# Afar 문서

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · [简体中文](../zh-CN/README.md) · [日本語](../ja/README.md) · **한국어** · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [Français](../fr/README.md)</sub>

처음이라면 [시작하기](getting-started.md)에서 설치와 페어링부터 해 보세요. 다른 기능은 필요할 때 아래에서 찾아볼 수 있습니다.

## 사용 안내서

| 안내서 | 다루는 내용 |
| --- | --- |
| [시작하기](getting-started.md) | Afar 설치, 첫 휴대폰이나 브라우저 페어링, 제거 |
| [휴대폰 앱](phone-app.md) | 세션, 승인, 프롬프트와 파일, 새 세션, 데스크톱 화면 구성 |
| [릴레이](relays.md) | 휴대폰과 컴퓨터를 연결할 방법 선택, 릴레이 전환, 사용 한도 |
| [이 컴퓨터에서 릴레이 실행하기(Tailscale Funnel)](no-server.md) | 별도 서버 없이 권장 릴레이 실행 |
| [릴레이 직접 운영하기](self-hosted-relay.md) | 내 Linux 서버에서 `afar-core relay serve`를 실행하는 단계별 안내 |
| [Cloudflare 또는 Docker에서 내 릴레이 운영하기](deploy.md#내-릴레이) | 내 Cloudflare 계정에 릴레이 배포 또는 Docker 이미지 실행 |
| [회사 네트워크에서 사용하기](private-network.md) | 사설 주소에서 일반 http로 릴레이 사용 |
| [직접 연결](direct-link.md) | 휴대폰이 릴레이를 거치지 않는 조건과 직접 연결 끄기 |
| [Chrome](chrome.md) | Claude가 내 Chrome 프로필에서 작업하도록 설정 |
| [계정](accounts.md) | 여러 Claude Code 계정을 사용하고 세션을 다른 계정에 넘기기 |
| [SSH로 접속하는 서버](server.md) | 헤드리스 Linux 서버의 Claude Code를 휴대폰이나 브라우저에서 사용 |
| [AI 에이전트로 설정하기](agents.md) | Claude, Codex 등 에이전트에 Afar 설치와 설정 맡기기 |
| [업데이트](updating.md) | 새 버전 설치와 업데이트 후 유지되는 항목 |
| [자주 묻는 질문](faq.md) | 휴대폰에서 승인하고 알림 받기, 창을 닫아도 세션 유지하기, Chrome 프로필 선택과 여러 계정 사용 |
| [문제 해결](troubleshooting.md) | 자주 생기는 문제 해결 |
| [개인정보 보호와 보안](privacy-security.md) | 암호화하는 내용, 릴레이에 보이는 정보, 페어링된 휴대폰의 권한 |

취약점 신고 방법은 [SECURITY.md](../../SECURITY.md), 개인정보 처리방침은 [PRIVACY.md](../../PRIVACY.md)를 보세요.

## 개발자 문서

아래 표에서 `dev/` 폴더로 연결되는 문서는 영어로 제공됩니다.

| 문서 | 내용 |
| --- | --- |
| [개발자 개요](../dev/README.md) | 저장소 구성과 개발을 시작할 곳 |
| [아키텍처](../dev/architecture.md) | 모드, 헬퍼, 릴레이, 휴대폰 앱, 스트리밍, 위협 모델 |
| [프로토콜](../dev/architecture.md#protocol) | 룸, 메일함, 봉투와 메시지 유형. 구현은 [`packages/protocol`](../../packages/protocol/README.md)에 있습니다. |
| [릴레이 경로](../dev/relay-paths.md) | 여러 릴레이로 한 컴퓨터에 연결하기 |
| [Chrome 연결](../dev/chrome-link.md) | 헬퍼와 브라우저 확장 프로그램 간의 통신 규약 |
| [환경과 계정](../dev/environments.md) | 한 컴퓨터에서 여러 Claude Code 환경과 계정 사용 |
| [테스트](../dev/testing.md) | 테스트 모음과 실행 방법 |
| [릴리스](../dev/releasing.md) | 버전 관리, 헬퍼 릴리스, 확장 프로그램과 배포 |
| [공유 릴레이와 앱 배포](deploy.md#공유-릴레이와-휴대폰-앱유지관리자용) | 호스팅되는 릴레이와 휴대폰 앱의 유지관리자용 배포 절차 |
