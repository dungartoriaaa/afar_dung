const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/ko";

export default {
  path: "/ko/control-claude-code-from-phone/",
  updated: "2026-12-14",
  title: "휴대폰으로 Claude Code 제어하기 | Afar",
  description: "휴대폰에서 Claude Code 세션을 실시간으로 보고 명령어 승인, 질문 답변, 프롬프트 전송까지 하세요. 휴대폰 로그인도 VPN도 필요 없고 종단 간 암호화됩니다.",
  sections: [
    {
      type: "hero",
      title: "휴대폰으로 Claude Code 제어하기",
      lead: "책상에서 작업을 시작하고 자리를 떠나도 됩니다. 세션은 컴퓨터에서 계속 실행되고, Claude에게는 휴대폰으로 답하면 됩니다.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "설정은 한 번이면 됩니다",
      lead: "Afar는 Claude Code 플러그인입니다. 터미널이나 Claude Desktop, 서버에서 평소처럼 시작한 세션 안에서 작동합니다. Claude Code 2.1.287 이상이 필요합니다.",
    },
    {
      type: "facts",
      title: "휴대폰에서 할 수 있는 일",
      items: [
        { title: "보기", body: "페어링한 컴퓨터마다 실시간 세션, Claude가 쓰는 대로 표시되는 답변, 도구 실행 단계, diff, 체크리스트, 백그라운드 에이전트, 변경된 파일을 확인합니다." },
        { title: "결정", body: "명령어를 허용하거나 거부하고, Claude의 질문에 답하고, 계획을 승인합니다. 휴대폰과 컴퓨터 중 먼저 답한 쪽의 결정이 적용됩니다." },
        { title: "지시", body: "메시지, 사진, 최대 25 MB의 파일, 슬래시 명령어를 보냅니다. 중지 버튼을 누르면 터미널에서 Esc를 누를 때처럼 현재 턴이 끝납니다. 말로 입력할 수도 있습니다. 내 컴퓨터가 직접 글로 바꾸므로 음성 서비스를 거치지 않습니다." },
        { title: "시작", body: "어느 프로젝트에서든 터미널이나 Claude Desktop 세션을 새로 시작합니다. 잠든 Claude Desktop 세션은 메시지를 보내면 깨어납니다." },
        { title: "조정", body: "모델과 사고 수준을 바꾸고, 계획 모드로 전환하고, 컨텍스트 사용량과 요금제의 각 사용 한도 및 초기화 날짜를 확인합니다." },
        { title: "알림", body: "Claude가 응답을 기다리거나 작업을 마치면 알림이 옵니다. 컴퓨터를 사용하는 동안에는 알리지 않습니다." },
      ],
    },
    {
      type: "feature",
      title: "자리로 돌아가지 않고 승인하기",
      body: [
        "Claude Code가 권한을 요청하면 휴대폰에도 같은 요청이 Claude Code의 선택지 그대로 표시됩니다. Claude Code가 규칙을 제안할 때는 “don't ask again” 항목도 함께 나옵니다.",
        "계속 적용되는 규칙을 저장하는 항목은 잠시 길게 눌러야 하므로 실수로 눌러서 규칙이 생기지 않습니다. 오류, 시간 초과, 연결 끊김으로 승인되는 일은 없으며 요청은 컴퓨터에 그대로 남습니다.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "자리를 비울 때",
      list: [
        "**창을 모두 닫았을 때.** `/afar keep-on`을 입력하면 열려 있는 Claude Code 창이 없어도 컴퓨터에 계속 연결할 수 있습니다. `/afar keep-off`를 입력하면 원래대로 돌아갑니다.",
        "**컴퓨터가 잠자기에 들어갔을 때.** Claude Code도 함께 일시 정지합니다. 그동안 보낸 내용은 암호화된 상태로 대기하다가 컴퓨터가 깨어나면 전달됩니다. 오래 걸리는 작업을 할 때는 컴퓨터가 잠자기에 들어가지 않게 해 두세요.",
        "**휴대폰 연결이 끊겼을 때.** 자동으로 다시 연결해 놓친 내용을 불러옵니다. 대부분의 메시지는 최대 하루, 결정을 기다리는 요청은 최대 일주일 동안 보관됩니다.",
        "**휴대폰을 잃어버렸을 때.** 컴퓨터의 `/afar` 패널에서 휴대폰을 제거하세요. 앱 잠금을 켜 두었다면 5분 이상 사용하지 않았을 때 Afar가 Face ID, 지문 또는 암호를 요청합니다.",
      ],
    },
    {
      type: "prose",
      title: "컴퓨터에서 해야 하는 일",
      body: "Afar는 Claude Code와 Claude Desktop이 플러그인에 허용하는 기능만 사용합니다. 그래서 몇 가지는 컴퓨터에서 직접 해야 합니다.",
      list: [
        "실행 중인 터미널 세션은 휴대폰에서 계획 모드로만 바꿀 수 있습니다. Claude Desktop 세션은 Desktop이 제공하는 모든 모드로 바꿀 수 있습니다(Claude Code 2.1.335 이상). 확인을 덜 받는 모드로 바꿀 때는 컴퓨터에서도 승인해야 합니다.",
        "설정, 플러그인, MCP 서버는 컴퓨터에서만 변경할 수 있습니다. `/login`도 마찬가지입니다.",
        "`/usage`, `/stats`처럼 터미널 패널을 여는 명령어는 휴대폰에서 제공하지 않습니다. 휴대폰에는 별도 사용량 화면이 있습니다.",
      ],
      after: `모든 화면과 제한 사항은 [휴대폰 앱 안내서](${GUIDE}/phone-app.md)에 있습니다.`,
    },
    {
      type: "faq",
      items: [
        { docs: "Claude Code가 응답을 기다리거나 작업을 마치면 휴대폰으로 알림을 받을 수 있나요?" },
        { docs: "Claude Desktop의 Claude Code 세션도 휴대폰에서 제어할 수 있나요?" },
        { docs: "Afar를 쓰려면 특정 Claude 요금제가 필요한가요? API 키로도 쓸 수 있나요?" },
        { docs: "휴대폰에서 새 세션을 열거나 사진을 보내거나 슬래시 명령을 쓸 수 있나요?" },
        { docs: "Claude가 멈춘 것 같을 때 휴대폰에서 어떻게 중지하나요?" },
        { docs: "Afar를 쓰려면 VPN이나 포트 개방, 개인 서버가 필요한가요?" },
      ],
    },
    { type: "guides" },
  ],
};
