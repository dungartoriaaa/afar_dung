# 여러 Claude Code 계정 사용하기

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · **한국어** · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

한 컴퓨터에 업무용과 개인용 등 여러 Claude Code 계정을 두고 원하는 계정으로 세션을 열 수 있습니다. 계정마다 프로필 폴더가 따로 있어 로그인 정보와 설정이 섞이지 않습니다.

## 명령어

| Claude Code에 입력할 명령 | 하는 일 |
| --- | --- |
| `/afar account` | 계정 이름, 이메일, 조직을 나열하고 현재 사용 중인 계정을 표시합니다. |
| `/afar account add Personal` | 계정을 추가하고 새 프로필로 터미널을 엽니다. 거기서 `/login`으로 로그인하세요. |
| `/afar account Personal` | 해당 계정으로 현재 프로젝트에 새 터미널을 엽니다. 지금 세션도 계속 실행됩니다. |
| `/afar sessions` | 다른 계정의 대화 중 현재 계정으로 가져올 수 있는 대화를 보여 줍니다. |

`/afar` 패널에는 계정 탭이 있습니다. “이 프로젝트를 내 개인 계정으로 열어 줘”처럼 말로 부탁해도 됩니다.

## 다른 계정에서 대화 이어 가기

`/afar sessions`에서 다른 계정의 대화를 선택한 뒤 다음 중 하나를 고릅니다.

- **Copy**를 선택하면 복사본을 만들고 원본을 그대로 둡니다.
- **Move**를 선택하면 복사본을 확인한 다음 원본을 제거하고 백업을 보관합니다.

조직 계정 밖으로 대화를 옮길 때는 먼저 확인을 받습니다. 이후 현재 사용 중인 계정에서 대화가 이어집니다.

휴대폰에서는 세션 옵션의 **다른 계정에서 계속하기**를 선택하세요. 컴퓨터에서 해당 프로젝트의 새 터미널이 열리고 대화가 이어집니다.

## Afar가 다루는 정보

Afar는 Claude 자격 증명을 읽거나 복사하거나 전송하지 않습니다. 각 계정은 자신의 프로필 폴더에서 Claude Code 자체 명령 `/login`으로 로그인합니다. 자세한 내용은 [개인정보 보호와 보안](privacy-security.md)을 보세요.

개발자 문서: [환경과 계정](../dev/environments.md).
