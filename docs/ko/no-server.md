# 별도 서버 없이 내 컴퓨터에서 릴레이 실행하기

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · [简体中文](../zh-CN/no-server.md) · [日本語](../ja/no-server.md) · **한국어** · [Español](../es/no-server.md) · [Português (Brasil)](../pt-BR/no-server.md) · [Deutsch](../de/no-server.md) · [Français](../fr/no-server.md)</sub>

Afar를 꾸준히 사용하기에 가장 적합한 방법입니다. 컴퓨터가 자체 릴레이가 되므로 Afar 서버나 Cloudflare 계정, 별도의 서버가 필요 없고 휴대폰에는 아무것도 설치하지 않습니다. 무료 Tailscale 계정과 컴퓨터의 Tailscale만 준비해 처음 한 번 몇 분간 설정하면 로그인할 때마다 자동으로 시작됩니다.

`afar-core relay serve`가 `127.0.0.1:8788`에서 백그라운드로 실행됩니다. Afar 공유 릴레이와 API가 같습니다([core/README.md](../../core/README.md#home-relay)). [Tailscale Funnel](https://tailscale.com/kb/1223/funnel)은 유효한 인증서가 있는 고정 공개 주소 `https://<machine>.<tailnet>.ts.net`을 제공합니다. 휴대폰 앱은 다른 https 사이트처럼 어디서든 접속할 수 있습니다. Afar는 다시 스캔할 필요 없이 페어링된 휴대폰을 이 주소로 옮깁니다. 메시지는 다른 릴레이와 마찬가지로 종단 간 암호화됩니다. 헬퍼 소켓 없이 쓰는 방식 중에서는 속도도 가장 빠릅니다. Afar는 `127.0.0.1`의 자체 릴레이에 직접 메시지를 보내고 읽습니다. 릴레이는 휴대폰 메시지가 올 때까지 읽기 요청을 열어 두므로 타이머를 기다리거나 Funnel을 왕복할 필요가 없습니다.

준비물은 다음과 같습니다.

- 무료 [Tailscale 계정](https://login.tailscale.com/start)과 이 컴퓨터의 Tailscale. 휴대폰에는 Tailscale 앱이나 VPN이 필요 없습니다.
- 잠자기에 들어가지 않은 컴퓨터. 다른 방식과 마찬가지로 세션이 이 컴퓨터에서 실행됩니다.
- Afar를 설치한 Claude Code([시작하기](getting-started.md#1-설치)).

Tailscale 앱이 없어도 Afar에 내장된 Tailscale 노드로 릴레이를 공개할 수 있습니다. 브라우저에서 한 번 로그인하면 별도 설치가 필요 없습니다. 앱이 없을 때 **On this computer, no server**를 고르면 내장 노드가 사용됩니다. 자세한 내용은 [내장 노드 안내서](../dev/no-server-embedded.md)를 보세요.

## 직접 설정하기

### 1. 명령 하나로 Tailscale 설치하기

| 운영체제 | 명령어 | 설치 후 로그인 |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e`([Windows용 Tailscale](https://tailscale.com/kb/1022/install-windows)) | 작업 표시줄의 Tailscale 아이콘에서 **Log in**을 선택하고 브라우저에서 로그인합니다. |
| macOS | `brew install tailscale && sudo brew services start tailscale`([Homebrew 설치 방법](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | `sudo tailscale up --operator=$USER`를 실행하고 열린 브라우저에서 로그인합니다. |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh`([Linux용 Tailscale](https://tailscale.com/kb/1031/install-linux)) | `sudo tailscale up --operator=$USER`를 실행하고 열린 브라우저에서 로그인합니다. |

Mac의 경우 Tailscale의 [버전별 기능표](https://tailscale.com/kb/1065/macos-variants)에는 Homebrew로 설치하는 오픈 소스 `tailscaled`만 Funnel을 지원한다고 나옵니다. App Store판이나 독립 실행 앱은 여기에 포함되지 않으며, Tailscale은 오픈 소스판에 대한 테스트가 상대적으로 적다고 안내합니다. 이미 Tailscale 앱에서 Funnel이 작동한다면 Afar는 그대로 사용합니다. `--operator=$USER`는 현재 사용자가 `sudo` 없이 포트를 공개할 수 있게 합니다([CLI 문서](https://tailscale.com/kb/1080/cli)).

### 2. 나머지 설정을 Afar에 맡기기

Claude Code에서 `/afar relay`를 입력하고 **On this computer, no server (Tailscale Funnel)** 항목을 선택하세요. `/afar` 패널의 **Relay** 항목에서 **Make it unlimited**(이미 자체 릴레이를 쓰면 **Change**)를 누르거나 Claude에게 이 컴퓨터에서 릴레이를 실행해 달라고 해도 됩니다. 아직 페어링한 휴대폰이 없다면 처음 `/afar`를 입력할 때 QR 코드에 앞서 연결 방법을 묻습니다. 거기서 같은 항목을 선택하세요. 지원되는 환경에서는 권장 방식으로 나오며, 선택하면 바로 동의한 것으로 처리됩니다. `/afar relay`에서는 한 번 확인합니다. 이후 Afar가 다음 작업을 합니다.

1. Tailscale 로그인 상태와 컴퓨터의 주소를 확인합니다. Tailscale이 없거나, 로그아웃했거나, 중지되어 있으면 설치 또는 Tailscale 아이콘에서 로그인이나 연결 등 필요한 한 단계를 알려 줍니다. 연결되면 자동으로 계속합니다.
2. 비공개 폴더에 헬퍼를 복사하고 그곳에서 릴레이를 시작해 로그인할 때마다 재시작되도록 설정합니다. Windows에서는 Claude Desktop 밖에서 실행되어 Claude Code를 종료해도 남는 예약 작업, macOS에서는 LaunchAgent, Linux에서는 로그아웃 후에도 유지되는 systemd 사용자 서비스를 사용합니다. Linux에서는 로그인하기 전에도 부팅과 함께 실행됩니다.
3. `tailscale funnel --bg 8788`을 실행합니다. 재부팅 후에도 유지됩니다.
4. 공개 주소가 응답하면 페어링된 휴대폰을 옮깁니다. 휴대폰에서 다음에 Afar를 열 때 전환됩니다.

### 3. Funnel 한 번 승인하기

처음 사용할 때 Tailscale이 내 tailnet에서 Funnel을 켜는 링크를 출력할 수 있습니다. Afar가 보여 주는 링크를 열어 승인하세요. Tailscale 관리 콘솔에서 직접 누를 곳은 이 한 곳이며, tailnet의 HTTPS 인증서도 함께 활성화됩니다. Afar는 몇 초마다 Funnel 상태를 다시 확인하다가 켜지면 자동으로 계속합니다. 새 인증서를 발급하는 데 1분쯤 걸릴 수 있습니다.

처음 `/afar`에서 선택했다면 릴레이가 응답하는 즉시 QR 코드가 표시되고 휴대폰이 그 릴레이에서 페어링됩니다. 페어링 전에 `/afar relay`에서 설정했다면 `/afar`를 입력한 뒤 QR 코드를 스캔하세요. 곧바로 내 릴레이에서 페어링됩니다.

## AI에 설정 맡기기

아래 내용을 Claude Code나 셸을 사용할 수 있는 에이전트(Codex, Cursor 등)에 붙여 넣으세요. 직접 해야 할 단계도 안내합니다.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

직접 할 일은 Tailscale 로그인, Funnel 한 번 승인, Afar의 확인 질문에 동의하기입니다. 아직 페어링된 휴대폰이 없으면 QR 코드도 스캔하세요.

## 업데이트

릴레이 서비스는 자체 폴더의 `afar-core` 복사본을 실행합니다. 내장 노드를 사용하면 `afar-net`도 복사해 사용합니다. 새 버전을 내려받아도 실행 중인 파일과 충돌하지 않습니다. Afar 업데이트 후 첫 Claude Code 세션이 시작될 때 각 복사본을 현재 Afar가 사용하는 프로그램과 비교합니다. 지정된 릴리스이거나 `AFAR_CORE_BIN` 또는 `AFAR_NET_BIN`이 가리키는 프로그램입니다. 다르면 복사본을 교체하고 서비스를 재시작합니다. `data`의 룸은 보존되며 대화 기록에 “Updated the relay on this computer to afar-core &lt;version&gt;.”이 표시됩니다. `/afar doctor`의 **Relay update** 줄에서 마지막 업데이트를 확인할 수 있습니다. 업데이트는 백그라운드에서 진행되어 세션의 턴을 기다리게 하지 않으며, Afar를 핫 리로드할 때는 시작되지 않습니다.

- **한 번에 한 세션만 진행합니다.** 여러 세션이 동시에 시작되면 그중 하나가 Afar 저장소에서 임대를 받아 대기하는 동안 갱신합니다. 업데이트 중 세션이 종료되면 5분 뒤 다른 세션이 이어받습니다.
- **프로그램별로 한 번 시도합니다.** 복사본을 교체할 수 없으면 기존 파일로 재시작합니다. 이후 프로그램이 변경될 때(다음 업데이트 또는 `AFAR_CORE_BIN` 경로의 재빌드) 다시 시도합니다. `/afar relay`에서 바로 다시 설정할 수도 있습니다.
- **진행 중인 일을 끊지 않습니다.** 재시작하면 휴대폰이 다시 연결되는 몇 초 동안만 연결이 끊기고 컴퓨터의 작업은 계속됩니다. 주 턴이 실행되며 휴대폰에 스트리밍 중인 세션이 없고 대기 중인 승인이나 질문도 없을 때까지 기다립니다. 백그라운드 에이전트와 명령은 업데이트를 막지 않습니다. 30분 동안 기회가 없으면 이후 대기 중인 승인이나 질문이 없는 첫 시점에 진행합니다. 열려 있는 휴대폰 앱에는 먼저 “Afar가 내 컴퓨터의 릴레이를 업데이트하고 있어요. 몇 초 뒤에 다시 연결돼요”가 뜹니다. 이어서 릴레이를 중지하고 새 프로그램을 복사한 뒤 재시작합니다. Windows에서는 중지된 프로그램의 파일 잠금이 풀릴 때까지 몇 초 동안 복사를 재시도합니다. 세션이 먼저 종료되면 나중에 열리는 세션이 진행합니다.
- **컴퓨터에서 바로 적용할 수 있습니다.** 새 릴레이가 대기 중이면 `/afar doctor`의 **Relay update** 줄에 표시됩니다. 이 컴퓨터에서 `/afar relay update`를 직접 입력하면 한 세션씩 즉시 업데이트하며, 이전에 실패한 프로그램도 다시 시도합니다. 휴대폰이나 플러그인, Claude에서는 실행할 수 없습니다. 릴레이 우선순위를 높인 버전으로 업데이트한 뒤 한 번 실행하면 Windows에서는 보통보다 높은 우선순위, macOS에서는 표준 실행 에이전트로 재시작됩니다([업데이트](updating.md#이번-업데이트-후-이-컴퓨터의-릴레이에-새-설정-적용하기)).
- **잠시 끊어진 뒤 연결을 확인합니다.** Afar가 릴레이의 로컬 포트와 공개 주소를 모두 점검합니다. 약 1분 안에 돌아오면 한 줄로 완료를 알립니다. 그보다 오래 걸리면 휴대폰이 재연결 중임을 표시하고, 연결되면 다음 줄로 알려 줍니다. 4분이 지나도 응답이 없으면 원인과 해결 방법을 표시하며 `/afar doctor`에서도 볼 수 있습니다.
- **Afar가 검증하지 않는 프로그램에는 경로를 확인합니다.** `AFAR_CORE_BIN`이나 `AFAR_NET_BIN`으로 지정한 프로그램은 설정할 때 승인한 동일 경로에서만 질문 없이 실행됩니다. 해당 파일을 바꾸려면 이미 계정 접근 권한이 필요하므로 같은 경로에서 재빌드하면 다시 승인할 필요가 없습니다. 복사본별 SHA-256은 참고용으로 기록합니다. 새 경로는 컴퓨터에서 한 번 확인합니다. 휴대폰에서도 질문은 보이지만 답할 수 없습니다. 거부했거나 응답할 사람이 없는 백그라운드 상시 연결 호스트에서 실행 중이면 기존 복사본을 유지하고 `/afar doctor`가 이유를 알려 줍니다.
- **Afar가 설정한 서비스만 대상입니다.** 이 컴퓨터에서 Afar가 직접 릴레이를 설정했고 서비스 파일도 원래 작성한 위치에 있을 때만 처리합니다. Docker 릴레이는 건드리지 않습니다.

## 내 도메인에서 컴퓨터가 제공하는 앱 사용하기

이 컴퓨터에서 릴레이를 실행하면 휴대폰 앱도 내 주소에서 로드됩니다. QR 코드가 여는 `https://<machine>.<tailnet>.ts.net/` 주소에서 릴레이와 동일한 헬퍼가 앱을 제공합니다. 따로 켤 필요가 없고 Afar에서 호스팅하는 앱에 의존하지 않습니다.

1. 위에서 설명한 대로 릴레이를 설정합니다. 이미 실행 중이면 그대로 사용하세요.
2. `/afar`를 입력합니다. 이미 QR 코드가 보이면 **New code**를 선택하세요. QR 코드 아래에 “The app now loads from your own address: `<machine>.<tailnet>.ts.net`”이 표시됩니다.
3. 휴대폰 카메라로 스캔하고 평소처럼 페어링합니다. iPhone에서 알림을 받으려면 이 주소에서 공유를 누르고 홈 화면에 추가하세요.

이전에 Afar 호스팅 앱에서 페어링된 휴대폰은 자동으로 이 릴레이로 옮겨져 그대로 작동합니다. 내 주소로 홈 화면 앱을 쓰고 싶다면 휴대폰에서 주소를 열고 홈 화면에 추가한 뒤 새 코드로 페어링하세요. 컴퓨터 `/afar`의 Devices에서 이전 항목을 제거하면 됩니다.

문제가 생기면 다음을 확인하세요.

- **QR 코드가 아직 `afar-app.afarhq.workers.dev`를 엽니다.** 릴레이가 변경 전 헬퍼로 실행 중입니다. 새 Claude Code 세션을 열면 Afar가 릴레이를 자동으로 업데이트합니다(위 ‘업데이트’ 참고). `/afar relay`로 다시 설정해도 됩니다. `AFAR_APP_ORIGIN`이 설정되어 있다면 그 값이 우선합니다.
- **페이지는 열리지만 릴레이에 연결할 수 없다고 합니다.** 외부에서 `curl https://<machine>.<tailnet>.ts.net/v1/info`를 실행해 `"app"`이 나오는지 확인하세요. Funnel이 꺼져 있으면 `/afar relay`에 켜는 링크가 나옵니다.
- **설정 직후 페이지가 비어 있거나 인증서 경고가 표시됩니다.** 새 Funnel 인증서 발급에 1분쯤 걸릴 수 있습니다. 새로고침하세요.
- **나중에 다른 릴레이로 옮겼습니다.** 이 주소에서 설치한 휴대폰은 컴퓨터가 계속 앱을 제공하는 동안 그대로 사용합니다. 이 릴레이를 끄면 휴대폰에 저장된 복사본으로 동작하며 새 주소에서 다시 페어링할 때까지 앱 업데이트를 받지 못합니다.

## 사용 조건과 한계

- **컴퓨터가 켜져 있고 깨어 있어야 합니다.** 다른 방식과 마찬가지로 잠든 컴퓨터에서는 세션을 실행하거나 휴대폰에 응답할 수 없습니다. 승인 요청은 컴퓨터가 깨어날 때까지 대기합니다.
- **Funnel 이용 조건.** Funnel은 비상업적 용도로 제공되는 무료 Personal 플랜을 포함한 모든 Tailscale 플랜에서 사용할 수 있습니다([요금](https://tailscale.com/pricing)). Funnel 트래픽에는 사용자가 변경할 수 없는 대역폭 제한이 적용되며 Tailscale은 수치를 공개하지 않습니다([Funnel 문서](https://tailscale.com/kb/1223/funnel)). Afar가 주고받는 것은 주로 암호화된 텍스트이며 한 시간 동안 지켜봐도 몇 MB 정도입니다. Funnel은 TLS에서만 작동하며 포트는 443, 8443 또는 10000을 사용합니다.
- **팀 사용.** Tailscale 무료 플랜은 개인용입니다. 팀이나 회사는 유료 Tailscale 플랜이나 다른 릴레이(자체 Cloudflare 계정 또는 서버)를 사용하세요([배포 안내서](deploy.md#내-릴레이)).
- **주소가 공개됩니다.** Funnel 인증서를 발급하면 `<machine>.<tailnet>.ts.net`이 공개 인증서 투명성 로그에 기록됩니다([Tailscale의 HTTPS](https://tailscale.com/kb/1153/enabling-https)). 릴레이에는 암호문과 토큰 해시만 보관됩니다. 룸을 만들려면 이 컴퓨터의 프로그램이 데이터 폴더의 비밀 값을 읽어야 합니다. Funnel이나 다른 프런트엔드를 통한 요청은 읽을 수 없으므로 외부인이 주소를 알아내도 아무것도 저장할 수 없습니다.
- **컴퓨터마다 릴레이가 하나씩 필요합니다.** 이 릴레이는 이 컴퓨터와 페어링한 휴대폰을 담당합니다. 다른 컴퓨터는 자체 릴레이를 실행합니다.
- **TURN은 지원하지 않습니다.** 이 릴레이는 TURN 자격 증명을 발급하지 않습니다. 공유 릴레이와 마찬가지로 릴레이를 통해 통신합니다.

## 끄기

`/afar relay off`를 입력하거나 Claude에게 이 컴퓨터의 Afar 릴레이를 꺼 달라고 부탁하세요(`net_setup` 도구에 `way: "off"`를 지정하며 먼저 확인합니다). 휴대폰이 아직 이 릴레이를 사용하면 거부합니다. 다른 릴레이를 사용 중이면 로그인 시 릴레이와 Afar 내장 Tailscale 노드를 실행하는 항목을 제거하고 둘 다 중지합니다. Afar가 만든 Funnel 매핑만 제거하고 내장 노드를 Tailscale에서 로그아웃할지 묻습니다. 룸은 `~/.claude/afar-relay/data` 폴더를 직접 지우기 전까지 남습니다.

휴대폰을 다른 릴레이로 옮기면(`/afar relay`에서 **Go back to the shared relay**, `/afar relay reset` 또는 다른 릴레이 선택) 이 릴레이는 자동으로 꺼집니다. 전환 안내를 받을 휴대폰이 없으면 즉시 꺼집니다. 그 밖에는 각 휴대폰에서 Afar를 열어 전환할 때까지 최대 7일간 기다립니다. 그때까지 한 번도 열지 않은 휴대폰은 다시 페어링해야 합니다. `/afar relay off`는 전환을 기다리지 않습니다.

직접 중지하려면 먼저 휴대폰을 다른 릴레이로 옮기세요. 아래 `dir`은 Claude Code 설정 폴더 아래의 `afar-relay`입니다. `CLAUDE_CONFIG_DIR`를 설정하지 않았다면 설정 폴더는 `~/.claude`입니다.

**Windows(PowerShell).** 예약 작업만 중지하면 이미 실행한 프로그램은 남으므로 해당 프로세스도 종료합니다.

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** `launchctl bootout`만 실행하면 LaunchAgent 파일이 남아 다음 로그인 때 릴레이가 다시 시작됩니다.

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux(systemd 사용자 유닛)**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

릴레이를 설정할 때는 로그아웃 후에도 서비스를 실행하도록 lingering(`loginctl enable-linger`)을 켭니다. 원래 켜져 있었거나 다른 서비스가 필요로 하는 경우가 아니라면 `loginctl disable-linger "$USER"`로 끌 수 있습니다. Afar의 상시 연결 기능(`afar-host.service`)도 이 설정이 필요합니다.

**Tailscale 앱의 Funnel.** `tailscale serve status`에서 `https://<machine>.<tailnet>.ts.net`이 `http://127.0.0.1:8788`로 전달되는 Afar 매핑을 확인할 수 있습니다. Afar가 실행한 `tailscale funnel --bg 8788`에 대응하는 아래 명령으로 이 매핑만 제거하세요.

```sh
tailscale funnel --https=443 off
```

`tailscale funnel reset`을 실행하면 이 컴퓨터의 다른 Serve와 Funnel 설정까지 모두 지워집니다([CLI 문서](https://tailscale.com/kb/1311/tailscale-funnel)). 내장 노드를 사용한다면 따로 지울 것이 없습니다. 노드를 중지하면 Funnel도 종료됩니다.

**내장 노드 로그아웃(선택 사항).** 로그아웃하면 다음 설정 때 다시 로그인해야 합니다. 위 단계를 마친 뒤 릴레이 폴더에서 `afar-net logout --state <dir>/net`을 실행하세요([내장 노드 안내서](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell)). 노드가 아직 실행 중이면 로그아웃을 거부합니다.
