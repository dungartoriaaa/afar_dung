# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · [简体中文](../zh-CN/chrome.md) · [日本語](../ja/chrome.md) · **한국어** · [Español](../es/chrome.md) · [Português (Brasil)](../pt-BR/chrome.md) · [Deutsch](../de/chrome.md) · [Français](../fr/chrome.md)</sub>

Claude Code는 컴퓨터에서 내가 선택한 Chrome 프로필로 작업합니다. 사이트에 로그인된 상태 그대로 열린 탭을 읽고, 화면을 클릭하고, 양식을 채우고, 스크린샷을 찍고, 페이지의 콘솔 오류나 네트워크 요청을 확인할 수 있습니다. 컴퓨터에서 부탁해도 되고 휴대폰에서 부탁해도 됩니다. 각 단계와 스크린샷은 세션에 표시됩니다.

터미널이나 Claude Desktop에서 Claude Code 2.1.328 이상이 필요합니다.

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="왼쪽 Chrome의 파란색 ‘Check pricing’ 그룹에 Claude의 탭이 두 개 있다. 요금 페이지가 열려 있고 Afar Browser Link 팝업에는 연결됨이 표시된다. 오른쪽의 같은 Claude Code 세션에는 선택한 프로필과 연 페이지, Yearly 클릭, 스크린샷 두 장이 순서대로 보인다.">
</picture>

## 화면에서 볼 수 있는 것

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="휴대폰 세션에서 Claude가 Work 프로필을 선택하고 example.com/pricing을 열어 스크린샷을 찍은 뒤 Yearly를 누르고 다시 찍었다."></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="Afar Browser Link 팝업. 연결 상태와 현재 탭이 Claude의 그룹에 속한다는 안내, 세션별 탭 그룹, DevTools 전체 접근과 신중 모드 스위치, 이 브라우저에서 Claude 중지 버튼이 보인다."></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="직접 연 탭의 팝업에서 ‘Fix checkout flow’ 세션을 선택한 뒤 ‘이 탭을 Claude에게 맡기기’를 누르는 모습."></td>
</tr>
<tr>
<td valign="top"><b>세션에 남는 작업 과정.</b> 컴퓨터와 휴대폰에서 Claude가 선택한 프로필, 방문한 페이지, 클릭, 양식 입력, 스크린샷을 확인할 수 있습니다.</td>
<td valign="top"><b>확장 프로그램 팝업.</b> 세션별 탭 그룹을 보고 DevTools 전체 접근과 신중 모드를 설정할 수 있습니다. 버튼 하나로 이 브라우저의 Claude 작업을 중지할 수 있습니다.</td>
<td valign="top"><b>열어 둔 탭 맡기기.</b> 탭에서 세션을 선택하고 버튼을 한 번 누르면 그 세션의 그룹에 탭이 추가됩니다.</td>
</tr>
</table>

## Chrome 프로필마다 한 번 설정하기

1. Claude에게 “내 Chrome 연결해 줘”라고 부탁하거나 `/afar chrome connect`를 입력하세요. 요청 자체가 동의이므로 다시 묻지 않습니다. Afar는 헬퍼를 다운로드하고 미리 정해 둔 SHA-256 값과 일치하는지 검증한 뒤 Afar Browser Link 확장 프로그램 폴더를 알려 줍니다.
   - Windows: `%LOCALAPPDATA%\Afar\extension`
   - macOS: `~/Library/Application Support/Afar/extension`
   - Linux: `~/.local/state/afar/extension`
2. Claude가 사용할 Chrome 프로필에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 위 폴더를 선택합니다.
4. “example.com을 열고 페이지 제목을 읽어 줘” 또는 “localhost:3000 탭에 왜 아무것도 안 나와?”처럼 작업을 부탁해 보세요.

## Afar를 업데이트하면

Chrome은 개발자 모드로 로드한 확장 프로그램을 자동으로 업데이트하지 않으므로 Afar가 업데이트를 맡습니다. Afar를 업데이트하면 다음 Claude Code 세션이 확장 프로그램의 기존 폴더에 새 버전을 쓰고 확장 프로그램에 다시 로드하라는 요청을 보냅니다. 따로 할 일은 없습니다. 확장 프로그램 버전이 너무 오래되어 스스로 다시 로드할 수 없다고 Claude가 알려 주면, 해당 프로필에서 `chrome://extensions`를 열고 **Afar Browser Link**의 새로고침 화살표를 한 번 누르세요.

## Claude가 사용할 프로필

Claude는 따로 묻지 않고 다음 순서로 프로필을 고릅니다. “Work 프로필 써 줘”처럼 지정한 프로필, 이 컴퓨터에 저장된 기본 프로필, 마지막으로 탭을 선택한 연결 프로필, 가장 최근에 연결된 프로필 순입니다. 여러 프로필이 연결되어 있으면 사용한 프로필과 전환 방법을 알려 줍니다. 직접 지정한 프로필은 이후 이 컴퓨터에서 여는 세션의 기본값이 됩니다. 한 세션에서 연결된 모든 프로필의 탭을 사용할 수 있어서 한 프로필에서 내용을 읽고 다른 프로필에서 양식을 채울 수도 있습니다.

## 사용자가 제어하는 항목

- **기본적으로 Claude가 판단합니다.** Afar는 자체 확인 절차를 추가하지 않습니다. 요청하지 않은 전송, 결제, 삭제처럼 되돌릴 수 없는 작업을 하려면 Claude가 먼저 사용자에게 묻습니다.
- **신중 모드**는 프로필별로 선택할 수 있고 기본값은 꺼짐입니다. 컴퓨터에서 `/afar chrome careful on`, 대시보드 또는 확장 프로그램 팝업으로 켤 수 있습니다. 휴대폰에서는 변경할 수 없습니다. 켜면 새 사이트를 열거나 전송, 삭제, 제출하는 버튼을 누르기 전에 확인하며 **항상 허용**을 선택할 수 있습니다. 결제와 계정 보안 변경은 매번 확인합니다.
- **비밀번호와 코드.** Afar는 Claude에게 비밀번호, 일회용 코드, 카드 번호를 입력하지 말도록 지시합니다. Claude가 입력란을 알려 주면 사용자나 비밀번호 관리자가 채웁니다. 신중 모드에서는 Afar 자체도 해당 필드 입력을 거부합니다.
- **내 탭은 내가 관리합니다.** Claude의 탭은 세션이 끝날 때까지 별도 그룹에 있습니다. Claude는 내 탭을 옮기지 않으며 요청했을 때만 닫습니다. 사용 중인 탭에 직접 입력하면 확장 프로그램에서 다시 맡길 때까지 Claude가 기다립니다.
- **디버깅 도구**(콘솔, 네트워크, 페이지 스크립트)를 쓰려면 확장 프로그램 팝업에서 DevTools 전체 접근을 허용해야 합니다. 이 스위치는 언제든 끌 수 있습니다.
- **기존 권한 규칙이 적용됩니다.** Claude Code 설정에 도구 거부 규칙이 있으면(예: `permissions.deny`의 `mcp__afar__browser_eval`) 해당 도구를 사용할 수 없습니다. 확인하도록 설정한 도구는 컴퓨터에서 묻습니다.
- **이 컴퓨터에서만 작동합니다.** 클라우드 중계 없이 이 컴퓨터의 Chrome에만 연결합니다.

## 명령어

| 명령어 | 하는 일 |
| --- | --- |
| `/afar chrome connect` | 헬퍼와 확장 프로그램 설정 또는 다시 연결 |
| `/afar chrome status` | 연결한 프로필, 신중 모드 상태, 항상 허용한 작업 확인 |
| `/afar chrome careful on` / `off` | 해당 프로필의 신중 모드 켜기 또는 끄기 |
| `/afar chrome stop` | 연결 종료. 확장 프로그램의 중지 버튼과 같은 동작 |
| `/afar chrome forget <site>` / `all` | 특정 사이트 또는 모든 사이트의 신중 모드 ‘항상 허용’ 응답 삭제 |

구현에 관한 설명은 [Chrome 연결](../dev/chrome-link.md)과 [아키텍처](../dev/architecture.md#local-chrome-control)를 보세요.
