# 문제 해결

<sub>[English](../troubleshooting.md) · [Tiếng Việt](../vi/troubleshooting.md) · [简体中文](../zh-CN/troubleshooting.md) · [日本語](../ja/troubleshooting.md) · **한국어** · [Español](../es/troubleshooting.md) · [Português (Brasil)](../pt-BR/troubleshooting.md) · [Deutsch](../de/troubleshooting.md) · [Français](../fr/troubleshooting.md)</sub>

먼저 Claude Code에서 `/afar doctor`를 실행하세요. 플러그인, 헬퍼, 릴레이를 점검하고 발견한 문제의 해결 방법을 알려 줍니다.

## 설치와 페어링

| 증상 | 해결 방법 |
| --- | --- |
| `Unknown command: /afar` | Afar 설치 전에 시작한 세션입니다. `/reload-plugins`를 입력하거나 새 세션을 여세요. 여전히 인식되지 않으면 `claude plugin list`에서 `afar@afar`가 있는지 확인하세요. |
| Claude Code 버전이 너무 낮다고 표시됨 | `claude update`로 Claude Code를 2.1.287 이상으로 업데이트하세요. Chrome 제어에는 2.1.328 이상이 필요합니다. |
| 휴대폰 카메라로 QR 코드를 열 수 없음 | 휴대폰에서 Afar를 열고 **코드 스캔**을 누르거나, 컴퓨터에서 `/afar pair link`를 입력한 뒤 링크를 여세요. |
| 6자리 코드가 거부됨 | 코드를 세 번 틀리거나, 다시 스캔하거나, 3분이 지나면 해당 페어링 시도가 끝납니다. `/afar`를 입력해 새 QR 코드를 받으세요. |
| iPhone 홈 화면에 추가했더니 다시 페어링하라고 함 | 홈 화면 앱은 페어링 정보를 별도로 보관합니다. 홈 화면 앱을 열고 한 번 더 페어링하세요. |

## 연결

| 증상 | 해결 방법 |
| --- | --- |
| 컴퓨터가 오프라인으로 표시됨 | 컴퓨터의 터미널이나 Claude Desktop에 Claude Code가 열려 있어야 합니다. 모든 창을 닫은 뒤에도 연결하려면 `/afar keep-on`을 사용하세요. |
| 컴퓨터가 잠자기 상태임 | Claude Code도 함께 멈춥니다. 그동안 보낸 메시지는 암호화된 채 대기하다 컴퓨터가 깨어나면 전달됩니다. |
| 실시간 텍스트는 멈췄지만 승인 요청은 도착함 | 시험 운영 중인 공유 릴레이에서 이 컴퓨터의 오늘 할당량을 모두 썼습니다. `/afar relay`를 입력해 내 릴레이로 전환하세요([릴레이](relays.md)). |
| “더 이상 페어링되어 있지 않아요” | 컴퓨터에서 이 기기를 제거했거나 페어링 정보를 초기화했습니다. **다시 페어링**을 누르고 새 코드를 스캔하세요. |
| Claude Desktop 세션이 응답하지 않음 | Claude Desktop을 열어 두세요. 잠든 세션은 메시지를 보내면 깨어납니다. 그래도 깨어나지 않으면 Claude Desktop을 업데이트하세요. |
| 휴대폰이 계속 릴레이를 쓰고 **직접 연결**이 표시되지 않음 | 네트워크가 직접 연결을 허용하지 않는 경우입니다. 모든 기능은 계속 릴레이를 통해 동작합니다. [직접 연결](direct-link.md)을 보세요. |
| 상태 줄에 **연결 느림**이 표시됨 | 컴퓨터가 응답하는 데 3초 넘게 걸립니다. 릴레이 경로가 여러 개면 휴대폰이 더 빠른 경로로 자동 전환합니다([릴레이](relays.md#여러-릴레이를-함께-사용하기)). 이 컴퓨터에서 릴레이를 운영한다면 업데이트 후 `/afar relay update`를 한 번 실행해 높아진 우선순위를 적용하세요. |

## 알림

| 증상 | 해결 방법 |
| --- | --- |
| 알림이 전혀 오지 않음 | https로 앱을 열어야 합니다. 일반 http 릴레이로는 알림을 받을 수 없습니다. |
| iPhone에서 알림이 오지 않음 | iOS 16.4 이상에서 Afar를 홈 화면에 추가하고 앱 설정에서 알림을 허용하세요. Safari 탭에서는 받을 수 없습니다. |
| 컴퓨터에서 작업하는 동안 휴대폰에 알림이 오지 않음 | 정상 동작입니다. 컴퓨터를 사용 중이면 휴대폰으로 알림을 보내지 않습니다. |

## 릴레이

| 증상 | 해결 방법 |
| --- | --- |
| `No Afar relay answers at ...` | 컴퓨터에서 해당 주소에 연결할 수 없습니다. `curl <address>/v1/info`로 확인하세요. |
| 릴레이가 키를 다시 요청함 | Afar가 저장한 키를 릴레이가 거부했습니다. 요청이 뜨면 현재 키를 입력하거나 `/afar relay use <url>`을 다시 실행하세요. |
| Tailscale Funnel이 시작되지 않음 | Tailscale에 로그인하고 승인 페이지가 열리면 내 tailnet에 HTTPS와 Funnel을 허용하세요([안내서](no-server.md)). |
| 직접 운영하는 릴레이가 작동하지 않음 | [직접 운영하는 릴레이의 문제 해결](self-hosted-relay.md#문제-해결)을 보세요. |

## Chrome

| 증상 | 해결 방법 |
| --- | --- |
| 확장 프로그램 팝업에 ‘연결 안 됨’이 표시됨 | `/afar chrome connect`를 다시 실행하고 이 명령이 안내한 폴더에서 확장 프로그램을 로드했는지 확인하세요. |
| Claude가 다른 프로필을 사용함 | “Work 프로필 써 줘”처럼 원하는 프로필을 지정하세요. Claude가 해당 프로필로 전환하며 이 컴퓨터의 기본값이 됩니다. |

## 그래도 해결되지 않는다면

개인정보를 지운 뒤 [이슈](https://github.com/nk-batman21/afar/issues)에 `/afar doctor` 출력, 운영체제, `claude --version` 결과, Claude Code를 사용하는 환경(터미널 또는 Claude Desktop)을 적어 주세요. 보안 문제는 [SECURITY.md](../../SECURITY.md)에 설명된 비공개 경로로 알려 주세요.
