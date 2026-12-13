// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/ko";

export default {
  path: "/ko/claude-in-chrome-alternative/",
  updated: "2026-12-14",
  title: "Claude Code용 Claude in Chrome 대안 | Afar",
  description: "확장 프로그램에 계정을 두지 않고 Claude Code가 내 Chrome 프로필을 쓰게 하세요. Afar와 Claude in Chrome의 로그인, 설정, 지원 브라우저, 권한을 비교합니다.",
  sections: [
    {
      type: "hero",
      title: "Claude Code에서 쓰는 Claude in Chrome의 대안",
      lead: "Claude Code가 내가 지정한 Chrome 프로필에서 사이트에 로그인된 상태 그대로 작업합니다. 확장 프로그램에는 계정이 없습니다.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "항목별 비교",
      body: "이 페이지의 Claude in Chrome 설명은 2026년 12월 14일에 확인한 Claude Code 문서를 바탕으로 하며 출처를 링크로 표시했습니다. 제품은 바뀔 수 있으므로 링크된 페이지의 내용이 우선합니다.",
      head: ["질문", "Afar", "Claude in Chrome"],
      rows: [
        ["무엇이 필요한가요?", "터미널이나 Claude Desktop에서 실행하는 Claude Code 2.1.328 이상. 로그인은 지금 쓰는 방식 그대로입니다.", `Anthropic에서 직접 구독한 요금제와 \`/login\`. API 키를 쓰면 Claude Code가 이 기능을 [꺼 둡니다](${DOCS}#prerequisites).`],
        ["확장 프로그램에 계정이 있나요?", "없습니다.", `있습니다. Claude Code와 같은 claude.ai 계정과 [조직](${DOCS}#extension-signed-in-to-a-different-organization)을 사용합니다.`],
        ["Claude는 브라우저에 어떻게 연결되나요?", "같은 컴퓨터 안에서만 연결됩니다. 확장 프로그램이 그 컴퓨터의 Afar 헬퍼와 통신합니다.", `Claude Code가 [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages)에 접속할 수 있어야 합니다.`],
        ["확장 프로그램은 어떻게 설치하나요?", "프로필마다 한 번 Chrome의 개발자 모드에서 직접 로드합니다. 그 뒤에는 Afar가 최신 버전으로 유지합니다.", `Chrome 웹 스토어에서 설치하며 [설정 과정을 안내](${DOCS}#install-the-extension-when-claude-asks)해 줍니다.`],
        ["어떤 브라우저에서 되나요?", "Google Chrome에서 테스트했습니다. 헬퍼는 Edge와 Brave에도 등록되지만 두 브라우저에서는 아직 테스트하지 않았습니다.", `Chrome과 Edge를 지원합니다. Brave, Arc, Vivaldi, Opera에서도 [연결됩니다](${DOCS}#prerequisites).`],
        ["프로필이 여러 개면 어떻게 하나요?", "“Work 프로필 써 줘”처럼 이름을 지정하면 그 프로필이 기본값이 됩니다. 한 세션에서 연결된 모든 프로필의 탭을 사용할 수 있습니다.", `브라우저가 둘 이상 연결되어 있으면 [사용할 브라우저를 직접 고릅니다](${DOCS}#get-started-in-the-cli). \`/chrome\`으로 전환합니다.`],
        ["이미 로그인한 사이트를 쓸 수 있나요?", "네. 그 프로필에 로그인된 상태 그대로 씁니다.", `네. [브라우저의 로그인 상태를 공유합니다](${DOCS}).`],
        ["Claude의 탭은 어디에 열리나요?", "세션마다 전용 탭 그룹에 열립니다. 이미 열어 둔 탭을 맡길 수도 있습니다.", `세션에 연결된 [탭 그룹](${DOCS})에 열립니다.`],
        ["먼저 물어보나요?", "기본적으로 Claude가 판단합니다. 프로필별로 신중 모드를 켜면 새 사이트를 열거나 전송, 삭제, 결제 버튼을 누르기 전에 묻습니다.", `[Claude Code가 물으면](${DOCS}#manage-site-permissions) 사이트를 승인합니다. 그 사이트를 세션 내내 허용할 수도 있습니다.`],
        ["비밀번호는 누가 입력하나요?", "사용자가 직접 입력합니다. 비밀번호, 일회용 코드, 카드 번호는 사용자에게 맡기도록 Claude에게 지시합니다. 신중 모드에서는 Afar 자체도 해당 필드 입력을 거부합니다.", `사용자가 직접 입력합니다. 로그인 페이지나 CAPTCHA가 나오면 Claude가 [작업을 멈추고](${DOCS}) 직접 처리해 달라고 요청합니다.`],
        ["또 무엇이 있나요?", "모든 단계와 스크린샷이 페어링한 휴대폰에도 표시됩니다.", `[GIF 녹화](${DOCS}#record-a-demo-gif)가 있고, 확장 프로그램에 [단축 명령과 예약 작업](${DOCS}#extension-signed-in-to-a-different-organization)을 저장할 수 있습니다.`],
      ],
    },
    {
      type: "verdict",
      title: "어느 쪽이 맞을까요?",
      sides: [
        {
          title: "Claude in Chrome이 맞는 경우",
          items: [
            `Claude 요금제가 있고 [Chrome 웹 스토어](${DOCS}#prerequisites)에서 설치하고 싶을 때`,
            `따로 켜지 않아도 [새 사이트마다 확인](${DOCS}#manage-site-permissions)을 받고 싶을 때`,
            `[Arc, Vivaldi, Opera](${DOCS}#prerequisites)를 쓸 때`,
            `[GIF 녹화](${DOCS}#record-a-demo-gif)나 확장 프로그램의 예약 작업이 필요할 때`,
          ],
        },
        {
          title: "Afar가 맞는 경우",
          items: [
            `Claude in Chrome이 [지원하지 않는](${DOCS}#prerequisites) API 키로 Claude Code를 쓸 때`,
            "브라우저에서 또 로그인하고 싶지 않을 때",
            "업무용과 개인용 Chrome 프로필을 나눠 쓰면서 Claude가 쓸 프로필을 직접 정하고 싶을 때",
            "브라우저 작업을 휴대폰에서 지켜보고 싶을 때",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Chrome 프로필 연결하기",
      body: "먼저 Afar를 설치하세요([명령어 두 줄](#install)). 그다음 프로필마다 한 번씩 아래 순서대로 진행합니다.",
      steps: [
        "Claude에게 “내 Chrome 연결해 줘”라고 부탁하거나 `/afar chrome connect`를 입력하세요. Afar가 헬퍼를 다운로드하고 미리 정해 둔 SHA-256 값과 일치하는지 검증한 뒤 확장 프로그램 폴더를 알려 줍니다.",
        "Claude가 사용할 프로필에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다.",
        "**압축해제된 확장 프로그램을 로드합니다**를 누르고 그 폴더를 선택합니다.",
        "“example.com을 열고 페이지 제목을 읽어 줘” 또는 “localhost:3000 탭에 왜 아무것도 안 나와?”처럼 작업을 부탁해 보세요.",
      ],
      after: `콘솔, 네트워크, 페이지 스크립트를 쓰려면 ‘DevTools 전체 접근’이 필요합니다. 확장 프로그램 팝업에 있는 스위치이며 끌 수 있습니다. 나머지는 [Chrome 안내서](${GUIDE}/chrome.md)에 있습니다.`,
    },
    {
      type: "feature",
      title: "직접 확인하고 중지할 수 있습니다",
      body: "확장 프로그램 팝업에는 세션별 Claude 탭 그룹과 이 브라우저에서 Claude를 중지하는 버튼이 있습니다. 직접 연 탭에서는 세션을 고르고 한 번만 클릭하면 탭을 맡길 수 있습니다.",
      list: [
        "Claude는 요청했을 때만 내 탭을 닫고, 내 탭을 옮기지 않습니다.",
        "Claude가 사용 중인 탭에 직접 입력하면 탭을 다시 맡길 때까지 기다립니다.",
        "Claude Code 설정의 거부 규칙은 Afar의 브라우저 도구에도 적용됩니다.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "추가 로그인 없이 Claude in Chrome을 대신할 수 있는 도구가 있나요?" },
        { docs: "Claude Code가 이미 로그인된 내 Chrome을 쓰게 하려면 어떻게 하나요?" },
        { docs: "Claude가 사용할 Chrome 프로필을 직접 고를 수 있나요?" },
        { docs: "여러 세션에서 Chrome을 동시에 쓰면 탭이 섞이지 않나요?" },
        { docs: "Microsoft Edge나 Brave에서도 쓸 수 있나요?" },
        { q: "Claude가 브라우저에서 위험한 작업을 하지 못하게 하려면 어떻게 하나요?", a: "비밀번호, 일회용 코드, 카드 번호는 사용자에게 맡기도록 Claude에게 지시합니다. 프로필에서 **신중 모드**를 켜면 Afar 자체도 해당 필드 입력을 거부하고, Claude가 새 사이트를 열거나 결제, 전송, 삭제 버튼을 누르기 전에 먼저 묻습니다. 확장 프로그램 팝업에는 그 브라우저에서 Claude의 작업을 즉시 멈추는 버튼도 있습니다." },
      ],
    },
    { type: "guides" },
  ],
};
