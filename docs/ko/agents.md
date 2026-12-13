# AI 에이전트로 Afar 설정하기

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · [简体中文](../zh-CN/agents.md) · [日本語](../ja/agents.md) · **한국어** · [Español](../es/agents.md) · [Português (Brasil)](../pt-BR/agents.md) · [Deutsch](../de/agents.md) · [Français](../fr/agents.md)</sub>

Afar를 설정할 때 필요한 작업은 평소 말투로 부탁할 수 있습니다. Claude Code는 Afar를 설치하고, 플러그인이 로드되면 Afar의 도구로 각 단계를 진행합니다. Codex, Cursor처럼 셸 명령을 실행할 수 있는 에이전트도 설치할 수 있습니다. 직접 해야 할 단계에서는 에이전트가 알려 줍니다. Claude Code 재시작, 휴대폰으로 QR 코드 스캔, 컴퓨터에서 질문에 답하기, Cloudflare 로그인이 여기에 해당합니다. Chrome에서 개발자 모드로 확장 프로그램을 로드하는 단계도 직접 진행합니다.

Claude Code 2.1.287 이상이 필요합니다. Afar 설정 도구(`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect`, `afar_dashboard`)는 터미널과 Claude Desktop 양쪽 모두 Claude Code 2.1.328 이상에서 쓸 수 있습니다. 이전 버전에서도 `/afar` 명령을 직접 입력하면 모든 단계를 진행할 수 있습니다.

## 1. 설치

Claude Code, Codex, Cursor 등 이 컴퓨터에서 명령을 실행할 수 있는 에이전트에 다음을 붙여 넣으세요.

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

직접 설치하려면 다음 명령을 실행하세요.

**Windows(PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

PowerShell에서 `claude`를 인식하지 못하면 터미널용 Claude Code가 설치되지 않았거나 해당 폴더가 PATH에 없는 경우입니다. 일부 Claude Desktop 설치판에는 `claude` 명령이 없습니다. 이 경우 Claude Code 세션에서 `/plugin install afar --marketplace nk-batman21/afar`를 입력하세요.

**macOS와 Linux(터미널)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

SSH로 접속한 서버에서는 설치 후 `tmux`나 `screen` 안에서 Claude Code를 시작하세요. SSH 창을 닫아도 세션이 유지됩니다.

## 2. 설치 후 설정

Claude Code의 터미널 세션이나 Claude Desktop의 Code 탭을 재시작하세요. Afar는 세션이 시작될 때 로드됩니다. 그다음 Claude에게 부탁하거나 아래 명령을 직접 입력할 수 있습니다.

| 작업 | Claude에게 부탁하기 | 직접 입력 | 직접 해야 할 일 |
| --- | --- | --- | --- |
| 휴대폰 페어링 | “내 휴대폰 페어링해 줘.” Claude가 `afar_pair_phone`으로 QR 코드가 있는 패널을 엽니다. 처음 페어링하는 컴퓨터에서는 패널이 먼저 연결 방식을 묻고 사용자가 고릅니다. | `/afar` | 처음에는 연결 방식을 고르세요. Enter를 누르면 권장 방식을 선택합니다. 휴대폰 카메라로 QR 코드를 스캔하거나 Afar 앱에서 **코드 스캔**을 누른 뒤 휴대폰에 뜬 6자리 코드를 컴퓨터의 패널에 입력하세요. Claude는 코드를 볼 수 없습니다. |
| 동작 확인 | “Afar 잘 작동해?” Claude가 `afar_status`로 휴대폰, 상시 연결, 릴레이, Chrome 상태와 남은 설정을 확인합니다. | `/afar status` | 없음. |
| 문제 진단 | “휴대폰에 알림이 안 와.” Claude가 `afar_doctor`를 실행합니다. Remote Control이나 tmux 밖의 SSH 세션을 포함해 항목별로 정상 여부와 해결 방법을 한 줄씩 표시합니다. 비밀 정보가 없어 이슈에 붙여 넣을 수 있습니다. | `/afar doctor` | 없음. |
| 모든 세션을 닫아도 컴퓨터에 연결 | “자리를 비워도 내 컴퓨터에 연결되게 해 줘.” Claude가 `afar_keep_on`을 호출합니다. | `/afar keep-on` | 컴퓨터의 확인 질문에 동의하고, 전원을 연결한 채 컴퓨터가 잠들지 않도록 해 두세요. Afar 자체가 잠자기를 막지는 않습니다. “이제 꺼 줘”(`afar_keep_off`, `/afar keep-off`)라고 하면 제거됩니다. |
| 브라우저에서 Afar 관리 | “Afar 대시보드 열어 줘.” Claude가 `afar_dashboard`를 호출합니다. | `/afar dashboard` | 기본 브라우저에 로컬 페이지가 열립니다(127.0.0.1 전용, 1분 안에 한 번만 쓸 수 있는 링크). 휴대폰 페어링 등 변경할 때마다 페이지에서 확인합니다. 패널과 같은 절차로 릴레이를 설정하고(Tailscale 로그인은 링크와 QR 제공), 다른 계정에서 세션을 옮길 수 있습니다. Chrome 프로필별 DevTools 스위치와 현재 세션의 최근 Afar 메시지도 보입니다. `/afar dashboard stop`을 입력하거나 페이지를 닫거나 15분 동안 사용하지 않으면 중지됩니다. Claude는 “opened”만 읽을 수 있고 브라우저 도구는 대시보드 페이지에 접근할 수 없습니다. |
| Claude에 Chrome 연결 | “내 Chrome 연결해 줘.” Claude가 `browser_connect`를 호출합니다. | `/afar chrome connect` | 요청 자체가 동의이므로 확인 질문은 없습니다. 사용할 Chrome 프로필에서 `chrome://extensions`를 열고 개발자 모드를 켜세요. **압축해제된 확장 프로그램을 로드합니다**를 눌러 Afar가 알려 준 폴더에서 Afar Browser Link를 추가하세요. |
| 내 릴레이 설정 | “내 Afar 릴레이 설정해 줘.” | `/afar relay` | Cloudflare 릴레이는 브라우저에서 Cloudflare에 로그인하세요. 직접 운영하는 서버라면 그 서버에서 안내된 명령 하나를 실행하세요. 가능한 방식은 [릴레이](relays.md)와 [배포 안내서](deploy.md#내-릴레이)를 보세요. |
| 별도 서버 없이 사용 | [서버 없이 사용하기](no-server.md)를 따르세요. 이 컴퓨터에서 릴레이를 실행하고 Tailscale Funnel로 연결합니다. | | |
| 별도 서버와 Tailscale 앱 없이 사용 | “서버 없이 Afar 쓸 수 있게 해 줘.” Claude가 `net_setup`을 호출하면 컴퓨터에서 릴레이가 실행되고 Afar 내장 Tailscale 노드가 외부에서 연결할 주소를 제공합니다. `net_status`에서 진행 상황을 확인합니다. | `/afar relay`에서 **On this computer, no server** | 확인 질문에 동의하고 브라우저에서 Tailscale에 한 번 로그인하세요. 패널에는 링크와 QR 코드가 표시됩니다. Tailscale이 요청하면 HTTPS와 Funnel을 승인하세요. 자세한 내용은 [내장 노드 안내서](../dev/no-server-embedded.md)를 보세요. |

재시작 후 Claude Code에 붙여 넣을 수 있는 요청 예시입니다.

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## 도구가 확인을 요청하는 방식

- `afar_keep_on`과 `afar_keep_off`는 항목을 추가하거나 제거하기 전에 컴퓨터의 Claude Code 대화상자에서 묻습니다. 휴대폰으로는 대신 답할 수 없습니다. `browser_connect`는 따로 묻지 않습니다. 요청에 Chrome이 필요하면 Claude가 호출하되 실행 전에 헬퍼를 지정된 SHA-256 값과 비교합니다. `afar_status`와 `afar_doctor`는 읽기만 합니다.
- Chrome을 연결하면 Claude는 `browser_act`로 한 단계씩 조작합니다. `browser_fill`은 양식의 여러 텍스트 필드를 채우며 제출은 하지 않습니다. Claude는 비밀번호, 일회용 코드, 카드 번호를 채우지 말라는 지시를 받고 신중 모드에서는 Afar도 해당 필드를 거부합니다. `browser_upload`는 이 컴퓨터의 파일을 페이지의 파일 입력란에 첨부하지만 `.env`나 키 등 비밀 파일은 업로드하지 않습니다. `browser_batch`는 `browser_act`를 최대 10번 순서대로 실행하며, 실패하거나 사용자 결정이 필요했던 단계가 끝나면 멈춥니다. 기본 상태에서는 Afar가 별도로 묻지 않고 Claude가 판단합니다. 요청하지 않은 전송, 결제, 삭제처럼 되돌릴 수 없는 행동은 하기 전에 채팅에서 확인합니다. 프로필의 [신중 모드](chrome.md)를 켜면 새 사이트를 열기 전, 구매, 결제, 전송, 게시, 삭제, 양식 제출, 계정 변경으로 보이는 버튼을 누르기 전, 파일 업로드 전(파일 이름 표시)에 Afar가 컴퓨터나 페어링된 휴대폰에서 묻습니다. 이후 페이지가 양식 제출, 결제, 업로드, 다운로드를 시도할 때도 다시 묻습니다. 그 단계에 대해 Claude가 채팅에서 또 묻지는 않으며 거부하면 다른 방법으로 시도하지 않습니다.
- 페어링에는 반드시 사용자의 휴대폰이 필요합니다. Claude가 받는 결과에는 QR 코드 표시 여부만 있고 QR 안의 링크나 코드는 없습니다.
- Claude Code의 권한 설정도 그대로 적용됩니다. 예를 들어 거부 규칙에 `mcp__afar__afar_keep_on`이 있으면 해당 도구를 쓸 수 없습니다.
- 사용자가 응답할 수 없는 환경(`claude -p` 또는 SDK로 Claude Code를 구동하는 앱)에서는 응답이 필요한 도구가 작업을 거부하고 직접 입력할 명령을 알려 줍니다. `afar_status`와 `afar_doctor`는 계속 응답합니다.

## Afar를 직접 로드하지 않는 에이전트

Codex, Cursor 등 셸 에이전트는 위 명령으로 설치하고 `claude plugin list`로 결과를 확인할 수 있습니다. Afar의 도구는 Claude Code 세션 안에서 실행됩니다. 나머지 단계는 컴퓨터에서 터미널이나 Claude Desktop의 Claude Code를 열고 부탁하거나 표에 나오는 명령을 입력하세요. `claude -p "pair my phone"`만 실행하면 스캔할 사람이 없으므로 페어링되지 않습니다.
