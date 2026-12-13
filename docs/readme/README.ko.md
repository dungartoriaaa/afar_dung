<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Afar 아이콘">

# Afar

### 휴대폰에서 Claude Code를 쓰고, 평소 쓰는 Chrome에서 Claude에게 일을 맡기세요.

어디서든 세션을 실시간으로 확인하고 도구 실행을 승인하거나 프롬프트를 보낼 수 있습니다.<br>
이미 로그인해 둔 Chrome 프로필에서 Claude에게 작업을 맡기세요.<br>
휴대폰에서 로그인하거나 Chrome에서 다시 로그인할 필요가 없습니다. 모든 통신은 종단 간 암호화되며, Afar는 무료 오픈 소스입니다.

[![라이선스: MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#자주-묻는-질문)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#시작하기)
[![9개 언어](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../ko/phone-app.md)

<sub>[English](../../README.md) · [Tiếng Việt](README.vi.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Deutsch](README.de.md) · [Français](README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="데스크톱 브라우저와 휴대폰에서 연 Afar. 양쪽 모두 DEV-LAPTOP의 같은 Claude Code 세션을 보여 준다. 네 항목 중 두 개를 마친 체크리스트와 수정된 src/cart.ts가 보인다. npm run migrate:dev에 대한 ‘이 명령어를 실행할까요?’라는 질문에는 ‘예’, ‘예, 다시 묻지 않기’, ‘아니요’가 있다.">
</picture>

**[시작하기](#시작하기)** · [원격 제어](#휴대폰에서-원격-제어하기) · [Chrome](#평소-쓰는-chrome에서-claude-사용하기) · [개인정보 보호](#개인정보-보호와-보안) · [문서](../ko/README.md) · [자주 묻는 질문](#자주-묻는-질문) · [웹사이트](https://nk-batman21.github.io/afar/ko/)

</div>

<br>

## Afar를 쓰는 이유

- **평소 쓰는 세션을 그대로.** Afar는 Claude Code 플러그인이어서 별도의 앱을 열 필요가 없습니다. 터미널이나 Claude Desktop에서 시작한 세션, SSH로 접속한 서버에서 실행 중인 세션 안에서 그대로 작동합니다.
- **휴대폰에서 로그인하거나 Chrome에서 다시 로그인할 필요가 없습니다.** Afar 계정은 필요 없고 휴대폰은 컴퓨터와 페어링만 하면 됩니다. Claude Code는 기존 로그인 상태를 유지합니다. Claude는 평소 쓰던 Chrome 프로필에서 작업하므로 이미 로그인한 사이트에 다시 로그인할 필요가 없습니다. 확장 프로그램에도 별도 계정이 없습니다.
- **내 컴퓨터와 페어링.** QR 코드를 스캔하고 컴퓨터에 숫자 여섯 자리를 입력하면 됩니다. 해당 컴퓨터의 세션은 직접 승인한 휴대폰과 브라우저에서만 볼 수 있습니다.
- **종단 간 암호화.** 프롬프트, 출력, 파일 이름, 세션 제목은 내 컴퓨터에서 암호화됩니다. 중간에 있는 릴레이는 암호문을 전달합니다.
- **포트 개방도 VPN도 필요 없이.** 컴퓨터가 외부로 연결을 시작하므로 집에 있는 노트북이나 NAT 뒤의 서버에도 접속할 수 있습니다.
- **내 컴퓨터에서 쓰는 내 브라우저.** Claude는 클라우드를 거치지 않고 이 컴퓨터에 있는 내 Chrome 프로필에서 전용 탭 그룹을 열어 작업합니다.

## 휴대폰에서 원격 제어하기

책상에서 오래 걸리는 작업을 시작하고 자리를 뜬 뒤에도 휴대폰으로 다음 지시를 보낼 수 있습니다. 터미널에 뜨는 내용이 휴대폰에도 실시간으로 표시되고, Claude Code가 물어보면 터미널과 같은 선택지로 답할 수 있습니다.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="짧은 반복 영상. 컴퓨터에서 Claude가 작업하는 동안 휴대폰에 같은 세션의 진행 상황이 실시간으로 표시된다. 명령어가 승인을 기다리면 휴대폰에서 승인한다.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="DEV-LAPTOP 홈 화면. ‘응답 필요’에는 세션 두 개, ‘최근’에는 다섯 개가 있다. site 프로젝트가 펼쳐져 있고 맨 아래에 새 세션 입력란이 있다."><br><b>모든 세션을 실시간으로 확인.</b> 페어링한 컴퓨터마다 내 응답을 기다리는 세션이 먼저 나오고 그 아래에 최근 세션이 프로젝트별로 표시됩니다.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="작업 중인 세션. 계획, 코드 블록, 변경분이 +6 -4인 파일, 실행을 마친 마이그레이션, 네 개 중 두 개를 마친 체크리스트가 보이고 Claude의 답변이 실시간으로 들어온다."><br><b>작업 과정 확인.</b> Claude가 쓰는 대로 답변이 표시됩니다. 단계마다 어떤 작업을 했는지 보이고, 파일을 수정한 부분은 diff로 확인할 수 있습니다.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="npm run migrate:dev 실행을 확인하는 화면. ‘예’를 누르면 한 번만 허용하고, 두 번째 항목을 길게 누르면 이 프로젝트에 규칙이 저장된다. 거부하려면 ‘아니요’를 선택한다."><br><b>어디서든 승인.</b> Claude Code의 확인 창과 같은 선택지를 그대로 보여 줍니다. 휴대폰과 컴퓨터 중 먼저 응답한 쪽의 결정이 적용됩니다.</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="입력창의 더하기 메뉴. ‘사진 추가’, ‘파일 추가’(프로젝트 폴더의 uploads/에 저장), ‘슬래시 명령어’가 있다."><br><b>사진과 파일도 전송.</b> 최대 25 MB의 사진과 파일을 보낼 수 있습니다. 전송한 파일은 프로젝트의 <code>uploads/</code>에 저장됩니다. 명령어를 보려면 <code>/</code>를 입력하세요.</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="모델 메뉴. ‘기본값 (권장)’은 Opus 5.5이며, Opus 5.5에 체크 표시가 있다. Fable 5.2, Sonnet 5.5, Haiku 5.5가 이어지고 ‘다른 모델’에는 Opus 5.5 1M과 ‘계획 모드에서 Opus’가 있다."><br><b>Claude Code와 같은 설정.</b> 모델, 사고 수준, 권한 모드를 고르고 컨텍스트 사용량과 이용 중인 플랜의 각 사용 한도와 초기화 날짜를 확인합니다.</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="DEV-LAPTOP의 ‘시작할 위치’ 화면. ‘폴더 선택’, ‘새 폴더’와 경로가 표시된 프로젝트 목록이 있다."><br><b>새 세션 시작.</b> 프로젝트나 폴더와 권한 모드를 고르고 첫 메시지에 파일을 첨부하세요. 쉬고 있는 Claude Desktop 세션에 입력하면 세션이 다시 깨어납니다.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="데스크톱 브라우저의 Afar. 사이드바에 프로젝트별 세션이 있고, 가운데 열린 세션에는 승인을 기다리는 명령어가 있다. 오른쪽 ‘환경’ 패널에는 컨텍스트와 사용 한도, 체크리스트, 변경된 파일, 세션 관리 메뉴가 있다.">
</picture>

<p align="center"><sub>큰 화면에서는 Afar가 데스크톱 앱처럼 표시됩니다. 사이드바에는 세션이, 가운데에는 대화가, 오른쪽에는 환경 정보와 파일이 놓입니다.</sub></p>

### 휴대폰에서 할 수 있는 일

| | |
| --- | --- |
| **보기** | 컴퓨터별 실시간 세션 목록, 실시간 답변, 도구 실행 단계, diff, 체크리스트, 백그라운드 에이전트와 명령어, 변경된 파일을 확인합니다. 위로 스크롤하면 이전 메시지를 불러옵니다. |
| **결정** | ‘다시 묻지 않기’를 비롯해 Claude Code가 제시하는 선택지로 실행을 허용하거나 거부합니다. Claude의 질문에 답하고 계획을 승인할 수도 있습니다. 오류나 시간 초과로 작업이 승인되는 일은 없습니다. |
| **지시** | 메시지, 사진, 파일, 슬래시 명령어를 보냅니다. **현재 턴 중단**을 누르면 터미널에서 Esc를 누를 때처럼 현재 턴이 끝납니다. Claude가 작업하는 동안 보낸 메시지는 터미널에서 입력했을 때와 마찬가지로 대기열에 들어갑니다. 말로 입력하면 내 컴퓨터가 직접 글로 바꿔 주고, 답변을 소리 내어 들을 수도 있습니다. |
| **시작과 관리** | 어느 프로젝트에서든 터미널이나 Claude Desktop 세션을 새로 시작할 수 있습니다. 세션 고정, 이름 변경, 보관, 복원, 삭제도 가능합니다. |
| **알림과 잠금** | Claude가 응답을 기다리거나 작업을 마치면 푸시 알림이 옵니다. Face ID, 지문, 암호로 앱을 잠글 수 있습니다. |

화면별 사용법은 [휴대폰 앱](../ko/phone-app.md)에서 확인하세요.

### 컴퓨터에서 해야 하는 일

Afar는 Claude Code와 Claude Desktop이 플러그인에 허용하는 기능만 사용합니다.

- **실행 중인 터미널 세션의 모드.** 휴대폰에서는 ‘계획’으로만 바꿀 수 있습니다. Claude Desktop 세션은 Desktop이 제공하는 모든 모드로 전환할 수 있습니다(Claude Code 2.1.335 이상). 확인을 덜 받는 모드로 바꾸기 전에는 Desktop이 컴퓨터에서 확인을 요청합니다.
- **새 세션의 모드.** 터미널에서는 ‘자동’과 ‘권한 건너뛰기’를 Claude Code에서 먼저 한 번 수락해야 선택할 수 있습니다. 휴대폰에서 Claude Desktop 세션을 시작할 때는 Afar가 실행 중인 세션보다 권한이 넓은 모드를 고를 수 없으며, ‘묻지 않기’로는 시작할 수 없습니다.
- **설정, 플러그인, MCP 서버, 로그인.** 이 항목들을 바꾸는 명령어와 `/login`은 컴퓨터에서만 실행됩니다. 계획을 승인할 때 컨텍스트를 지우거나 Ultraplan을 사용하는 작업도 마찬가지입니다.
- **터미널 패널을 여는 명령어**인 `/usage`, `/cost`, `/stats` 등은 휴대폰에서 제공하지 않습니다. 휴대폰에는 별도 사용량 화면이 있으며, `/plan`만 입력하면 계획 모드로 바뀝니다.
- **대기 중인 메시지 회수.** Claude Code 2.1.335 이상에서는 턴 도중에 보낸 메시지가 Claude Code에 곧바로 전달됩니다. ‘편집’과 ‘삭제’는 컴퓨터가 메시지를 아직 넘기지 않았을 때만 표시됩니다.
- **터미널에서 세션 보관.** 보관은 Claude Desktop의 기능입니다. 작업 중인 세션을 휴대폰에서 삭제하려면 먼저 컴퓨터에서 세션을 종료하세요.
- **Chrome의 신중 모드**는 컴퓨터에서만 켜거나 끌 수 있습니다.

## 평소 쓰는 Chrome에서 Claude 사용하기

페이지를 확인하거나, 화면을 차례로 클릭해 보거나, 양식을 작성해 달라고 Claude에게 부탁하세요. 내 컴퓨터에서 내가 고른 Chrome 프로필의 로그인 상태를 그대로 사용해 전용 탭 그룹에서 작업합니다. 각 단계와 스크린샷은 같은 세션에 기록되며 컴퓨터와 휴대폰 양쪽에서 볼 수 있습니다.

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="왼쪽 Chrome의 파란색 ‘요금 확인’ 탭 그룹에는 Claude의 탭 두 개가 있다. 요금 페이지가 열려 있고 Afar Browser Link 팝업에 ‘연결됨’이 표시된다. 오른쪽의 Afar에는 같은 Claude Code 세션에서 선택한 프로필, 연 페이지, 연간 요금을 클릭한 단계와 스크린샷 두 장이 보인다.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="휴대폰의 세션. Claude가 Chrome의 Work 프로필을 골라 example.com/pricing을 열고 스크린샷을 찍은 뒤 연간 요금을 클릭하고 한 장 더 찍었다."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="Afar Browser Link 팝업. 상태는 ‘연결됨’이며 현재 탭이 Claude의 탭 그룹에 있다는 안내가 보인다. 세션별 탭 그룹 목록, ‘DevTools 전체 접근’과 ‘신중 모드’ 스위치, ‘이 브라우저에서 Claude 중지’ 버튼이 있다."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="직접 열어 둔 탭의 팝업. ‘결제 과정 수정’ 세션을 고르고 ‘이 탭을 Claude에게 맡기기’를 클릭한다."></td>
</tr>
<tr>
<td valign="top"><b>모든 단계가 세션에 기록됩니다.</b> Claude가 고른 프로필, 연 페이지, 클릭한 항목, 작성한 양식과 스크린샷을 확인할 수 있습니다.</td>
<td valign="top"><b>팝업 하나에서 브라우저 관리.</b> Claude의 세션별 탭 그룹을 확인하고 DevTools 전체 접근과 신중 모드를 켜거나 끌 수 있습니다. 이 브라우저에서 Claude를 중지하는 버튼도 있습니다.</td>
<td valign="top"><b>열려 있는 탭 맡기기.</b> 쓰던 탭에서 세션을 고르고 한 번 클릭하면 해당 세션의 탭 그룹에 추가됩니다.</td>
</tr>
</table>

- **다시 로그인할 필요가 없습니다.** 해당 프로필에서 이미 로그인한 사이트는 그대로 이용할 수 있습니다. 확장 프로그램에도 별도 계정이 없고 로그인할 필요도 없습니다.
- **Claude가 프로필을 고르고 알려 줍니다.** “Work 프로필 써 줘”처럼 프로필 이름을 지정하면 그 컴퓨터에서는 해당 프로필이 기본값이 됩니다.
- **내 탭은 그대로 둡니다.** Claude는 전용 탭 그룹에서 작업하고 다른 탭을 옮기지 않습니다. Claude가 사용 중인 탭에 직접 입력하면 다시 맡길 때까지 기다립니다.
- **중요한 입력과 결정은 직접 합니다.** 비밀번호, 인증 코드, 카드 번호는 직접 입력합니다. 기본적으로 꺼져 있는 신중 모드를 켜면, 새 사이트를 사용하거나 전송, 삭제, 결제 버튼을 누르기 전에 Claude가 확인을 요청합니다.
- **이 컴퓨터 안에서만 연결합니다.** 확장 프로그램은 같은 컴퓨터의 Afar와만 통신합니다. 서버나 클라우드를 거치지 않습니다.

설정 절차와 사용 규칙은 [Chrome](../ko/chrome.md)을 참고하세요.

## 시작하기

### 설치

Claude Code 2.1.287 이상이 필요합니다. 버전은 `claude --version`으로 확인하세요. Claude Desktop에는 이보다 최신 버전이 포함되어 있습니다.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

새 Claude Code 세션을 열거나 이미 열려 있는 세션에서 `/reload-plugins`를 입력하세요. Claude에게 “nk-batman21/afar에서 Afar 플러그인을 설치해 줘”라고 부탁해도 됩니다. 다른 에이전트나 셸을 사용한다면 [AI 에이전트로 설정하기](../ko/agents.md)를 참고하세요. 에이전트에게 [llms.txt](../../llms.txt)를 읽어 달라고 해도 됩니다.

### 휴대폰 페어링

`/afar`를 입력하세요. 처음에는 휴대폰에서 이 컴퓨터에 연결할 방법을 묻습니다. 권장 방식을 쓰려면 **Enter**를 누르세요([어떤 방법을 고를까요?](#휴대폰이-컴퓨터에-연결되는-방식)). 휴대폰으로 QR 코드를 스캔한 뒤 휴대폰에 표시된 6자리 코드를 컴퓨터에 입력합니다.

iPhone에서는 공유 메뉴의 **홈 화면에 추가**를 눌러 Afar를 추가한 다음 홈 화면에서 앱을 열어 페어링하세요. iPhone에서는 홈 화면 앱에서만 알림을 받을 수 있습니다. 데스크톱 브라우저를 페어링하려면 `/afar pair link`로 일회용 링크를 표시하세요.

### Chrome 연결

Chrome도 사용하려면 Claude에게 “내 Chrome 연결해 줘”라고 부탁하세요. Claude가 헬퍼를 설정한 뒤 `chrome://extensions`에서 불러올 폴더를 알려 줍니다. 프로필마다 한 번씩만 불러오면 됩니다([설정 절차](../ko/chrome.md#chrome-프로필마다-한-번-설정하기)).

문제가 있으면 `/afar doctor`를 입력하세요. 설치 상태와 헬퍼, 릴레이를 점검하고 무엇을 고쳐야 하는지 알려 줍니다. 자세한 내용은 [시작하기](../ko/getting-started.md)를 참고하세요.

## 휴대폰이 컴퓨터에 연결되는 방식

휴대폰과 컴퓨터는 릴레이를 통해 연결되며, 릴레이에는 암호화된 메시지만 보입니다. 네트워크 환경이 허용하면 두 기기가 암호화된 직접 연결을 열어 릴레이를 거치지 않습니다([직접 연결](../ko/direct-link.md)).

| 릴레이 | 적합한 경우 | 설정 방법 |
| --- | --- | --- |
| **이 컴퓨터에서 Tailscale Funnel 사용**(권장) | 별도 서버 없이 일상적으로 사용 | `/afar relay`를 실행하고 무료 Tailscale 계정으로 한 번 로그인하면 나머지는 Afar가 설정합니다([가이드](../ko/no-server.md)) |
| **내 Cloudflare 릴레이** | 별도 서버 없이 무료 플랜 사용 | `/afar relay`에서 Cloudflare를 고르고 한 번 로그인합니다([가이드](../ko/deploy.md#afar로-내-cloudflare-계정에-릴레이-배포하기)) |
| **내 서버**(사설 또는 공개 서버) | 팀에서 쓰거나 항상 켜져 있는 컴퓨터가 있는 경우 | 액세스 키를 설정하고 `afar-core relay serve --team`을 실행합니다. LAN에서는 HTTP, Caddy 뒤에서는 HTTPS를 사용합니다([단계별 안내](../ko/self-hosted-relay.md)) |
| **Afar 공유 릴레이**(실험용) | 잠깐 시험해 볼 때 | 별도 설정 없이 사용할 수 있습니다. 모두가 함께 쓰므로 느려지거나 접속이 안 될 수 있습니다 |

직접 운영하는 릴레이에는 내 컴퓨터만 방을 만들 수 있습니다. 이 컴퓨터에서 실행할 때는 로컬에 보관된 비밀 값을, Cloudflare와 자체 서버에서는 액세스 키를 사용합니다.

자세한 내용은 [릴레이](../ko/relays.md)를 참고하세요.

## 개인정보 보호와 보안

- **릴레이는 세션 내용을 읽을 수 없습니다.** 릴레이에서 볼 수 있는 것은 IP 주소, 통신 시점, 메시지 크기, 어느 휴대폰과 컴퓨터가 통신하는지뿐입니다.
- **데이터는 잠시만 보관합니다.** 오프라인 휴대폰에 보낼 메시지는 암호화된 임시 보관함에 저장됩니다. 대부분 하루 동안 보관하며, 결정을 기다리는 항목은 일주일 동안 보관합니다.
- **모든 기기를 직접 승인합니다.** 페어링하려면 QR 코드를 스캔하고 컴퓨터에 6자리 코드를 입력해야 합니다. 휴대폰 등록은 언제든 휴대폰이나 컴퓨터에서 해제할 수 있습니다.
- **Claude 인증 정보는 사용하지 않습니다.** Afar는 OAuth 토큰이나 API 키를 읽거나 전송하거나 중계하지 않으며 직접 모델을 호출하지도 않습니다.
- **휴대폰에도 컴퓨터와 같은 선택지만 표시됩니다.** 규칙을 저장하는 ‘다시 묻지 않기’ 항목은 잠시 길게 눌러야 합니다. 확인을 덜 받는 모드로 바꿀 때는 컴퓨터에서 확인합니다.

자세한 내용은 [개인정보 보호와 보안](../ko/privacy-security.md)을 참고하세요. 취약점 신고 절차는 [SECURITY.md](../../SECURITY.md)에 있습니다.

## 업데이트

Afar는 하루에 한 번 새 버전을 확인하고, 새 버전이 나오면 컴퓨터와 휴대폰 앱에 알려 줍니다. `/afar update`를 입력하거나 휴대폰에서 **업데이트**를 누르거나 Claude에게 “Afar 업데이트해 줘”라고 부탁하세요. Afar는 플러그인을 업데이트하고 열려 있는 각 세션이 유휴 상태가 되면 다시 로드합니다. 헬퍼와 이 컴퓨터에서 실행 중인 릴레이, Chrome 확장 프로그램도 업데이트합니다. 페어링, 세션, 설정은 그대로 유지됩니다. 자세한 내용은 [업데이트](../ko/updating.md)를 참고하세요.

## 명령어

| 명령어 | 기능 |
| --- | --- |
| `/afar` | 페어링용 QR 코드와 확인 코드, 기기, 설정, 계정이 있는 Afar 패널 열기 |
| `/afar pair link` | 브라우저용 일회용 페어링 링크 표시 |
| `/afar doctor` | 전체를 점검하고 고칠 점 안내 |
| `/afar relay` | 릴레이를 선택하거나 변경. `/afar relay update`로 이 컴퓨터의 릴레이를 즉시 업데이트 |
| `/afar keep-on` / `keep-off` | Claude Code 창을 모두 닫아도 이 컴퓨터에 계속 연결할 수 있게 설정 |
| `/afar chrome connect` | Claude가 내 Chrome 프로필을 쓸 수 있게 연결 |
| `/afar account` | Claude Code 계정 목록 보기, 계정 추가 및 전환 |
| `/afar hide` / `show` | 휴대폰에서 특정 세션을 숨기거나 다시 표시 |
| `/afar update` | Afar를 즉시 업데이트 |
| `/afar voice on` | 휴대폰 앱의 음성 입력을 이 컴퓨터에서 글자로 변환, `/afar voice off`로 제거 |

명령어를 직접 입력할 일은 드뭅니다. “휴대폰 페어링해 줘”, “내 Chrome 연결해 줘”, “자리 비운 동안에도 계속 실행해 줘”처럼 평소 말투로 부탁하면 됩니다.

## 자주 묻는 질문

### 비용이 드나요?

무료입니다. Afar는 MIT 라이선스로 배포되며 자체적으로 모델을 호출하지 않습니다. 휴대폰에서 보낸 프롬프트는 컴퓨터에서 입력했을 때와 똑같이 Claude를 사용합니다.

### 계정이 필요한가요?

Afar 계정은 필요 없고 휴대폰이나 Chrome 확장 프로그램에서도 로그인할 필요가 없습니다. Claude Code는 기존 로그인 상태를 유지합니다. Claude는 평소 쓰던 Chrome 프로필을 사용하므로 이미 로그인한 사이트를 그대로 이용할 수 있습니다. Tailscale이나 Cloudflare 계정은 해당 릴레이를 선택할 때만 필요합니다.

### 어떤 Claude Code 버전을 지원하나요?

터미널과 Claude Desktop에서 2.1.287 이상을 지원합니다. Chrome 제어에는 2.1.328 이상이 필요합니다. 휴대폰에서 Claude Desktop 세션의 모드를 바꾸거나 **지금 보내기**를 사용하려면 2.1.335 이상이 필요합니다.

### Remote Control과 무엇이 다른가요?

Claude Code의 Remote Control은 Claude 계정을 통해 작동하며 그 계정으로 로그인한 모든 기기에 세션을 보여 줍니다. Afar는 컴퓨터마다 직접 승인한 기기와 페어링합니다. 휴대폰에서 로그인할 필요가 없고 해당 컴퓨터의 Chrome도 제어할 수 있습니다.

### 컴퓨터가 절전 모드에 들어가면 어떻게 되나요?

Claude Code도 함께 일시 정지합니다. 그동안 보낸 메시지는 암호화된 상태로 대기하다가 컴퓨터가 깨어나면 전달됩니다.

### 컴퓨터를 며칠씩 켜 두고 휴대폰으로만 쓸 수 있나요?

네. `/afar keep-on`을 입력하면 Claude Code 창을 모두 닫아도 컴퓨터에 연결할 수 있습니다. 컴퓨터가 절전 모드로 들어가지 않게 설정하고 휴대폰에서 조작하세요. 서버에서는 `tmux` 안에서 Claude Code를 실행하세요. 자세한 내용은 [SSH로 접속하는 서버](../ko/server.md)를 참고하세요.

### Afar 명령어를 외워야 하나요?

아니요. Afar에는 스킬이 있어 “휴대폰 페어링해 줘”, “내 Chrome 연결해 줘”, “집에 갈 테니 계속 실행해 줘”처럼 말하면 됩니다. Claude는 릴레이 같은 설정을 바꾸기 전에 컴퓨터에서 먼저 확인을 요청합니다. QR 코드 스캔이나 Chrome 확장 프로그램 추가처럼 직접 손을 써야 하는 일만 하면 됩니다.

### 휴대폰에 내 코드가 보이나요?

휴대폰에는 세션에 표시되는 답변, 도구 실행 단계와 출력, diff, 이미지가 보입니다. 파일 패널에서는 프로젝트 파일도 볼 수 있습니다. 모두 종단 간 암호화됩니다.

### 무엇을 어디에서 테스트하나요?

플러그인 테스트는 Claude Code 2.1.287과 2.1.335에서 실행하며, 휴대폰 앱, 프로토콜, 릴레이, 헬퍼, 확장 프로그램도 각각 테스트합니다. 휴대폰 앱은 헤드리스 Chromium과 WebKit에서 휴대폰 너비와 데스크톱 너비로 9개 언어 모두 확인합니다. 실제 세션은 Linux의 Claude Code 2.1.341에서 직접 운영하는 릴레이를 통해 확인했습니다. Claude Desktop의 세션 도구는 모의 구현으로 테스트합니다. 최신 변경 사항은 실제 iPhone이나 macOS에서는 확인하지 않았습니다.

다른 궁금한 점은 [자주 묻는 질문](../ko/faq.md)에서 확인하세요. 문제가 생기면 [문제 해결](../ko/troubleshooting.md)을 참고하거나 `/afar doctor`를 실행하세요.

## 문서

- **사용 안내서:** [시작하기](../ko/getting-started.md) · [휴대폰 앱](../ko/phone-app.md) · [Chrome](../ko/chrome.md) · [릴레이](../ko/relays.md) · [계정](../ko/accounts.md) · [SSH로 접속하는 서버](../ko/server.md) · [업데이트](../ko/updating.md) · [자주 묻는 질문](../ko/faq.md) · [문제 해결](../ko/troubleshooting.md) · [개인정보 보호와 보안](../ko/privacy-security.md)
- **개발자 문서:** [아키텍처](../dev/architecture.md) · [프로토콜](../dev/architecture.md#protocol) · [테스트](../dev/testing.md) · [릴리스](../dev/releasing.md)
- **9개 언어로 보는 전체 문서:** [docs/README.md](../ko/README.md)

## 기여하기

버그 신고, 수정, 테스트가 가장 도움이 됩니다. 새 기능을 제안하려면 먼저 이슈를 열어 주세요. Afar는 의도적으로 기능 범위를 좁게 유지합니다. 보안 문제는 공개 이슈에 올리지 말고 [SECURITY.md](../../SECURITY.md)에 안내된 절차로 신고해 주세요.

```sh
pnpm install
pnpm typecheck
pnpm test
```

풀 리퀘스트를 열기 전에 [CONTRIBUTING.md](../../CONTRIBUTING.md)와 [테스트](../dev/testing.md)를 읽어 주세요.

## 라이선스

[MIT](../../LICENSE). Afar는 독립 프로젝트이며 Anthropic이 개발하거나 보증하지 않습니다.

작성자가 두 가지 부탁을 드립니다. 라이선스 조건과는 별개입니다. Afar를 제품이나 서비스에 사용하기 전에 작성자에게 먼저 문의해 주세요. AI 도구로 Afar 빌드를 디컴파일하거나 리버스 엔지니어링하는 일도 삼가 주세요. 소스 코드를 모두 공개해 두었으니 이곳에서 확인하실 수 있습니다.
