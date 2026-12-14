# 여러 Claude Code 계정 사용하기

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · **한국어** · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

한 컴퓨터에 업무용과 개인용 등 여러 Claude Code 계정을 두고 원하는 계정으로 세션을 열 수 있습니다. 계정마다 프로필 폴더가 따로 있어 로그인 정보와 설정이 섞이지 않습니다.

## 명령어

| Claude Code에 입력할 명령 | 하는 일 |
| --- | --- |
| `/afar account` | 계정 이름, 이메일, 조직을 나열하고 현재 사용 중인 계정을 표시합니다. |
| `/afar account add Personal` | 계정을 추가하고 새 프로필로 터미널을 엽니다. 거기서 `/login`으로 로그인하세요. |
| `/afar account Personal` | 이 대화를 해당 계정으로 옮깁니다. 이 프로젝트의 새 터미널에서 이어지고, 그쪽이 실행되면 지금 세션은 끝납니다. 아직 로그인하지 않은 계정이면 먼저 `/login`용 터미널이 열립니다. |
| `/afar sessions` | 다른 계정의 대화 중 현재 계정으로 가져올 수 있는 대화를 보여 줍니다. |

`/afar` 패널에는 계정 탭이 있습니다. “이 프로젝트를 내 개인 계정으로 열어 줘”처럼 말로 부탁해도 됩니다.

## 다른 계정에서 대화 이어 가기

`/afar sessions`에서 다른 계정의 대화를 선택한 뒤 다음 중 하나를 고릅니다.

- **Copy**를 선택하면 복사본을 만들고 원본을 그대로 둡니다.
- **Move**를 선택하면 복사본을 확인한 다음 원본을 제거하고 백업을 보관합니다.

조직 계정 밖으로 대화를 옮길 때는 먼저 확인을 받습니다. 이후 현재 사용 중인 계정에서 대화가 이어집니다.

휴대폰에서는 세션 옵션의 **다른 계정에서 계속하기**를 선택하세요. 컴퓨터에서 해당 프로젝트의 새 터미널이 열리고 대화가 이어집니다.

## Claude Desktop

Claude Desktop은 한 번에 하나의 로그인만 데이터 폴더에 보관합니다. Claude Desktop 세션에서는 계정 탭에 Claude Desktop 자체의 계정이 표시됩니다.

- **Switch**: Claude Desktop이 닫혔다가 다른 계정으로 다시 열리고, 이 대화도 그곳에서 다시 열립니다.
- **Add account**: Claude Desktop이 로그아웃된 상태로 다시 열리므로 새 계정으로 로그인하면 됩니다. 쓰던 계정은 그대로 남습니다.

Afar는 지금 계정의 데이터 폴더를 그 이름으로 따로 보관하고, 다른 계정의 폴더를 원래 자리에 둡니다. 아무것도 지우지 않으며, 폴더 안의 로그인 정보를 열지도 않습니다. Claude Desktop 폴더 옆에 이미 보관해 둔 폴더(직접 만든 스크립트가 남긴 폴더 등)도 목록에 나옵니다.

작은 창이 각 단계를 보여 줍니다. Claude Desktop이 종료되기를 기다렸다가(Windows에서는 시계 옆 Claude 아이콘을 마우스 오른쪽 버튼으로 눌러 Quit 선택, macOS에서는 Afar가 종료를 요청), 두 폴더의 이름을 바꾸고 Claude Desktop을 다시 엽니다. 나중에 그 창에서 Enter를 누르면 원래 계정으로 돌아갑니다.

터미널의 Claude Code가 Claude 계정에 로그인되어 있으면 대화가 저절로 다시 열립니다. 그렇지 않으면 Claude Desktop에서 세션을 시작하고 `/resume`을 입력해 고르세요. 그 계정으로 Claude Desktop의 Code를 써 본 적이 있으면 대화가 그 계정의 사이드바에도 표시됩니다.

Linux에서는 Claude Desktop이 로그인 정보를 폴더 대신 시스템 키링(GNOME Keyring 또는 KDE Wallet)에 보관할 수 있습니다. 이 경우 전환해도 같은 계정에 머물 수 있습니다.

## Afar가 다루는 정보

Afar는 Claude 자격 증명을 읽거나 복사하거나 전송하지 않습니다. 각 계정은 자신의 프로필 폴더에서 Claude Code 자체 명령 `/login`으로 로그인합니다. 자세한 내용은 [개인정보 보호와 보안](privacy-security.md)을 보세요.

개발자 문서: [환경과 계정](../dev/environments.md).
