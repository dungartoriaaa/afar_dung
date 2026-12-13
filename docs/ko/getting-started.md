# 시작하기

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · [日本語](../ja/getting-started.md) · **한국어** · [Español](../es/getting-started.md) · [Português (Brasil)](../pt-BR/getting-started.md) · [Deutsch](../de/getting-started.md) · [Français](../fr/getting-started.md)</sub>

Afar를 쓰면 휴대폰, 태블릿, 데스크톱 브라우저에서 내 컴퓨터의 Claude Code 세션을 보고 제어할 수 있습니다. 설치부터 첫 휴대폰 페어링까지 몇 분이면 됩니다.

## 준비물

- 터미널이나 Claude Desktop에서 실행되는 Claude Code 2.1.287 이상(`claude --version`으로 확인). Claude Desktop에는 더 최신 버전이 포함되어 있습니다.
- Windows, macOS 또는 Linux 컴퓨터.
- QR 코드를 스캔하거나 링크를 열 수 있는 휴대폰 또는 브라우저.

## 1. 설치

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

설치 전에 열어 둔 세션에서는 `/reload-plugins`를 입력해야 Afar가 로드됩니다. 새 세션을 열어도 됩니다.

Claude에게 “nk-batman21/afar에서 Afar 플러그인 설치해 줘”라고 부탁할 수도 있습니다. Codex나 Cursor, 일반 셸에서 설치하려면 [AI 에이전트로 설정하기](agents.md)를 보세요.

## 2. 휴대폰과 컴퓨터를 연결할 방법 선택

`/afar`를 입력합니다. 처음 열면 Afar 패널에서 휴대폰이 이 컴퓨터에 연결할 방법을 묻습니다. 권장 방식이 맨 위에 표시됩니다. **Enter**를 눌러 선택하세요.

| 패널에 표시되는 항목 | 선택하면 |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | 사용할 수 있는 환경에서는 이 방식을 권장합니다. 요청이 뜨면 Tailscale에 한 번 로그인하세요. 나머지는 Afar가 설정합니다([안내서](no-server.md)). |
| **Your own free Cloudflare relay (about 2 minutes)** | 브라우저에서 Cloudflare에 로그인하면 Afar가 내 계정에 릴레이를 배포하고 내 컴퓨터만 쓰도록 액세스 키를 설정합니다. 이 컴퓨터에 Tailscale을 설정하지 않았다면 이 방식을 권장합니다. |
| **Your own server (an https address)** | 직접 운영하는 릴레이의 주소와 액세스 키를 입력합니다([릴레이 직접 운영하기](self-hosted-relay.md)). |
| **Afar's shared relay (experimental)** | 잠깐 시험해 볼 때 별도 설정 없이 바로 쓸 수 있습니다. 모두가 함께 쓰므로 느려지거나 접속이 안 될 수 있습니다. |

나중에 `/afar relay`로 바꿀 수 있습니다. 페어링한 휴대폰도 자동으로 전환됩니다. 자세한 내용은 [릴레이](relays.md)를 보세요.

## 3. 페어링

1. 컴퓨터의 패널에 뜬 QR 코드를 휴대폰 카메라로 스캔합니다. 휴대폰에 이미 Afar가 열려 있다면 **코드 스캔**을 눌러도 됩니다.
2. 휴대폰에 표시된 6자리 코드를 컴퓨터의 패널에 입력합니다.
3. 원하면 휴대폰에서 앱 잠금과 알림을 켭니다. 이어서 이 컴퓨터의 세션 목록이 표시됩니다.

한 번 페어링하면 휴대폰과 컴퓨터를 다시 시작하거나 업데이트해도 연결 정보가 유지됩니다.

### iPhone

Safari의 공유 메뉴에서 **홈 화면에 추가**를 누르세요. 홈 화면에서 Afar를 열고 한 번 더 페어링하세요. 홈 화면 앱은 페어링 정보를 따로 저장합니다. iPhone에서 알림을 받으려면 홈 화면 앱과 iOS 16.4 이상이 필요합니다.

### 데스크톱 브라우저

`/afar pair link`를 입력하세요. Afar가 출력한 일회용 링크를 10분 안에 처음 여는 브라우저가 코드 입력 없이 페어링됩니다. 넓은 화면에서는 세션 목록이 있는 사이드바와 파일 패널이 표시됩니다([데스크톱 브라우저](phone-app.md#데스크톱-브라우저에서)).

## 4. 사용해 보기

- Claude Code에서 작업을 시작하고 휴대폰에서 진행 상황을 확인합니다.
- Claude에게 명령을 실행해 달라고 하고 휴대폰에서 승인합니다.
- 휴대폰 첫 화면에서 새 세션을 시작합니다.
- 컴퓨터 화면을 잠근 뒤 휴대폰에서 이어서 작업합니다.

Claude Desktop을 쓴다면 앱을 열어 두세요. 잠든 세션은 휴대폰에서 메시지를 보내면 깨어납니다.

## 컴퓨터에 계속 연결할 수 있게 하기

컴퓨터에 Claude Code가 열려 있는 동안 휴대폰에서 연결할 수 있습니다. 창을 모두 닫은 뒤에도 연결하려면 페어링 후 Afar가 물을 때 **Turn on**을 선택하거나 나중에 `/afar keep-on`을 입력하세요. 관리자 권한 없이 사용자 로그인 항목을 추가하며, 로그인하면 백그라운드에서 Claude Code가 시작됩니다. 턴을 시작하거나 모델을 호출하지는 않습니다. `/afar keep-off`로 로그인 항목을 제거할 수 있습니다. 컴퓨터가 잠자기에 들어가면 Claude Code도 멈춥니다.

## 문제가 생겼을 때

`/afar doctor`를 입력하세요. 플러그인, 헬퍼, 릴레이를 점검하고 해결 방법을 알려 줍니다. 흔한 문제는 [문제 해결](troubleshooting.md)에서 찾아볼 수 있습니다.

## 제거

1. `/afar keep-on`을 켰다면 먼저 `/afar keep-off`를 입력합니다.
2. `claude plugin uninstall afar@afar`를 실행하고 이어서 `claude plugin marketplace remove afar`를 실행합니다.
3. 페어링과 설정까지 지우려면 Afar 데이터 폴더 `~/.claude/plugins/data/afar-afar`를 삭제합니다.
