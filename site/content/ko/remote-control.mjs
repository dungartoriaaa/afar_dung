// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/ko/claude-code-remote-control-alternative/",
  updated: "2026-12-14",
  title: "Claude Code Remote Control 대안 | Afar",
  description: "Afar와 Claude Code Remote Control 비교. 로그인, 세션을 열 수 있는 기기, 중간 서버가 읽을 수 있는 내용, 권한 모드, 설정 방법을 출처와 함께 정리했습니다.",
  sections: [
    {
      type: "hero",
      title: "Claude Code Remote Control의 대안",
      lead: "Afar를 쓰면 휴대폰에서 Claude에 로그인하지 않고도 Claude Code를 쓸 수 있습니다. 중간에 있는 릴레이는 메시지를 읽을 수 없습니다.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "어느 쪽이 맞을까요?",
      sides: [
        {
          title: "Remote Control이 맞는 경우",
          items: [
            `Claude 요금제가 있고 따로 설정하고 싶지 않을 때(Claude Code에서 [명령어 하나](${RC}#start-a-remote-control-session)면 됩니다)`,
            `[App Store나 Google Play](${DOCS}/mobile#get-the-app)에서 받는 Anthropic의 자체 앱을 쓰고 싶을 때`,
            `[VS Code 확장 프로그램](${RC}#start-a-remote-control-session)에서 작업할 때`,
            `[휴대폰에서](${DOCS}/mobile#limitations) 터미널 세션을 Accept edits나 Auto로 바꾸고 싶을 때`,
          ],
        },
        {
          title: "Afar가 맞는 경우",
          items: [
            `Remote Control이 [지원하지 않는](${RC}#requirements) API 키로 Claude Code를 쓸 때`,
            "휴대폰에서 Claude에 로그인하고 싶지 않을 때",
            "중간 서버를 내 것으로 두고, 그 서버도 내용을 읽지 못하게 하고 싶을 때",
            "확장 프로그램에 계정을 두지 않고 내 Chrome에서도 Claude를 쓰고 싶을 때",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "가장 큰 차이는 중간에 있는 서버입니다",
      body: "둘 다 Claude Code와 파일은 내 컴퓨터에 두고 메시지는 서버를 거쳐 보냅니다. 다른 점은 그 서버에 무엇이 보관되는가입니다.",
      phone: { title: "내 휴대폰", body: "QR 코드와 6자리 코드로 컴퓨터마다 페어링합니다. 휴대폰에서 Claude에 로그인하지 않습니다." },
      relay: { title: "Afar 릴레이", body: "암호화된 메시지를 전달합니다. 휴대폰이 오프라인이면 암호화된 상태 그대로 보관합니다. 대부분은 최대 하루, 결정을 기다리는 요청은 최대 일주일입니다." },
      computer: { title: "내 컴퓨터", body: "대화는 컴퓨터에 남아 있습니다. 위로 스크롤하면 이전 메시지를 컴퓨터에서 불러옵니다." },
      after: `개인정보 보호를 위해 Afar로 옮긴다면 Remote Control도 끄세요. Remote Control이 연결되어 있는 동안에는 대화 기록이 저장되기 때문입니다. 해당 설정은 [\`disableRemoteControl\`](${RC}#connection-and-security)입니다.`,
    },
    {
      type: "compare",
      title: "항목별 비교",
      body: "이 페이지의 Remote Control 설명은 2026년 12월 14일에 확인한 Claude Code 문서를 바탕으로 하며 출처를 링크로 표시했습니다. 제품은 바뀔 수 있으므로 링크된 페이지의 내용이 우선합니다.",
      head: ["질문", "Afar", "Remote Control"],
      rows: [
        ["무엇이 필요한가요?", "Claude Code 2.1.287 이상. 로그인은 지금 쓰는 방식 그대로입니다. Afar는 로그인 정보에 손대지 않습니다.", `Pro, Max, Ultra, Team 또는 Enterprise 요금제와 claude.ai 로그인. API 키, LLM 게이트웨이, Amazon Bedrock 같은 제공업체를 쓰면 사용할 수 없습니다. [요구 사항](${RC}#requirements)`],
        ["휴대폰에서는 무엇을 하나요?", "로그인하지 않습니다. QR 코드를 스캔한 뒤 컴퓨터에 6자리 코드를 입력합니다. Afar는 휴대폰 브라우저에서 실행됩니다.", `Claude 앱이나 claude.ai/code를 엽니다. Claude Code와 같은 계정과 조직으로 [로그인](${DOCS}/mobile#get-the-app)되어 있어야 합니다.`],
        ["누가 세션을 열 수 있나요?", "그 컴퓨터와 페어링한 휴대폰과 브라우저만 열 수 있습니다.", `내 계정으로 로그인한 기기에서 열 수 있습니다. 기본적으로 꺼져 있는 [Trusted Devices](${RC}#trusted-devices)를 켜면 등록한 기기로 제한됩니다.`],
        ["서버는 무엇을 읽을 수 있나요?", "내가 입력하거나 보는 내용은 읽을 수 없습니다. 메시지는 종단 간 암호화됩니다. 릴레이가 볼 수 있는 것은 IP 주소, 통신 시점, 크기, 어느 휴대폰과 컴퓨터가 통신하는지입니다.", `트래픽은 TLS로 Anthropic API를 거칩니다. 연결되어 있는 동안 대화 기록이 [Anthropic 서버에 저장됩니다](${RC}#connection-and-security).`],
        ["누구의 서버인가요?", "내 서버입니다. 내 컴퓨터(Tailscale Funnel), 내 Cloudflare 계정, 내 서버 중에서 고릅니다. 잠깐 시험해 볼 수 있는 공유 릴레이도 있습니다.", `Anthropic의 서버입니다. [직접 운영할 것은 없습니다](${RC}#connection-and-security).`],
        ["포트를 열어야 하나요?", "아니요. 컴퓨터는 외부로 나가는 연결만 만듭니다.", `아니요. 컴퓨터는 [외부로 나가는 연결만](${RC}#connection-and-security) 만듭니다.`],
        ["세션은 어디에서 실행되나요?", "터미널이나 Claude Desktop에서 실행됩니다. 내 컴퓨터도 되고 SSH로 접속하는 서버도 됩니다.", `터미널, Claude Desktop 또는 [VS Code](${RC}#start-a-remote-control-session)에서 실행됩니다.`],
        ["휴대폰에서 어떤 모드로 바꿀 수 있나요?", "터미널 세션은 계획 모드로 바꿀 수 있습니다. Claude Desktop 세션은 Desktop이 제공하는 모든 모드가 가능하며, 확인을 덜 받는 모드는 컴퓨터에서 확인해야 합니다.", `Manual, Accept edits, Plan, Auto로 바꿀 수 있습니다. [Bypass permissions는 안 됩니다](${DOCS}/mobile#limitations).`],
        ["창을 모두 닫으면 어떻게 되나요?", "`/afar keep-on`을 켜 두면 열려 있는 Claude Code 창이 없어도 컴퓨터에 계속 연결할 수 있습니다.", `\`claude\` 프로세스가 멈추면 세션이 [오프라인이 되며](${RC}#limitations) 다시 실행할 때까지 연결할 수 없습니다.`],
        ["알림은 어떻게 오나요?", "Claude가 응답을 기다리거나 작업을 마치면 알림이 옵니다. iPhone에서는 홈 화면 앱과 iOS 16.4 이상이 필요합니다.", `Claude 앱이 푸시 알림을 보냅니다. [스위치 두 개](${RC}#mobile-push-notifications)를 \`/config\`에서 켜고 끕니다.`],
        ["누가 만드나요?", "독립 오픈 소스 프로젝트입니다. 2026년 12월에 처음 공개되었습니다.", `Anthropic이 만듭니다. [Claude Code의 기능](${RC})입니다.`],
      ],
    },
    {
      type: "install",
      title: "Remote Control과 나란히 써 보세요",
      lead: "Afar는 Claude Code의 어떤 기능도 대체하지 않으며 둘을 함께 쓸 수 있습니다. Claude Code 2.1.287 이상이 필요합니다.",
    },
    {
      type: "faq",
      items: [
        { docs: "Claude Code Remote Control을 대신할 수 있는 도구가 있나요?" },
        { docs: "Afar를 쓰려면 특정 Claude 요금제가 필요한가요? API 키로도 쓸 수 있나요?" },
        { docs: "휴대폰에서 Claude Code 권한 요청을 승인하려면 어떻게 하나요?" },
        { docs: "휴대폰 연결이 끊기면 Claude Code 세션은 어떻게 되나요?" },
        { docs: "휴대폰에 내 코드가 보이나요?" },
        { docs: "무엇을 어디에서 테스트하나요?" },
      ],
    },
    { type: "guides" },
  ],
};
