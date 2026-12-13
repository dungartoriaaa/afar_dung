// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/ko/claude-code-remote-with-api-key/",
  updated: "2026-12-14",
  title: "API 키로 쓰는 Claude Code 원격 제어하기 | Afar",
  description: "API 키나 직접 지정한 ANTHROPIC_BASE_URL로 쓰는 Claude Code를 휴대폰에서 확인하세요. claude.ai 로그인이 필요한 기능과 아닌 기능, 테스트한 환경을 정리했습니다.",
  sections: [
    {
      type: "hero",
      title: "API 키로 쓰는 Claude Code를 휴대폰으로 제어하기",
      lead: "Afar는 Claude Code 안에서 실행되고 로그인에는 손대지 않습니다. 그래서 API 키나 직접 지정한 base URL을 쓸 때도 작동합니다.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "claude.ai 로그인이 필요한 기능",
      body: "Claude Code에는 자체 원격 제어 기능과 Chrome 연결 기능이 있습니다. 둘 다 claude.ai 계정을 거치므로 환경에 따라 쓸 수 없는 경우가 있습니다.",
      list: [
        `**Remote Control**은 Pro, Max, Ultra, Team 또는 Enterprise 요금제가 필요합니다. API 키는 지원하지 않습니다. Amazon Bedrock, Google Cloud의 Agent Platform, Microsoft Foundry에서도 사용할 수 없습니다. \`ANTHROPIC_BASE_URL\`이 LLM 게이트웨이 같은 다른 호스트를 가리킬 때도 마찬가지입니다([요구 사항](${DOCS}/remote-control#requirements)).`,
        `**Claude in Chrome**은 유료 Claude 요금제가 필요하고 \`/login\`으로 로그인해야 합니다. API 키를 쓰면 계속 꺼져 있으며, 위의 클라우드 제공업체를 통해서도 사용할 수 없습니다([요구 사항](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "Claude 요금제가 있다면 이 두 기능으로 충분할 수도 있습니다. 어떤 경우에 그런지는 [Remote Control](page:remote-control) 비교와 [Claude in Chrome](page:chrome) 비교에서 확인하세요.",
    },
    {
      type: "facts",
      title: "그 대신 Afar에 필요한 것",
      items: [
        { title: "Claude Code, 로그인 방식은 상관없음", body: `Afar는 Claude Code 안에서 실행되는 플러그인입니다. 이런 플러그인은 [어느 제공업체의 모델을 쓰든 실행됩니다](${DOCS}/plugins/mods/overview#where-mods-run). 휴대폰에서 보낸 프롬프트는 컴퓨터에서 직접 입력했을 때와 똑같이 실행됩니다.` },
        { title: "휴대폰에서 접속할 수 있는 릴레이", body: "내 컴퓨터(Tailscale Funnel), 내 Cloudflare 계정, 내 서버 중에서 고릅니다. 릴레이는 암호화된 메시지를 전달하며 내용을 읽을 수 없습니다." },
        { title: "API 키 정보는 필요 없음", body: "Afar는 API 키를 읽거나 전송하거나 중계하지 않으며 모델을 직접 호출하지도 않습니다." },
      ],
    },
    {
      type: "prose",
      title: "테스트 현황",
      list: [
        "**직접 지정한 base URL:** 2026년 12월 14일에 Linux의 Claude Code 2.1.346에서 시험했습니다. `ANTHROPIC_BASE_URL`과 `ANTHROPIC_AUTH_TOKEN`은 제공업체 역할을 하는 테스트 서버를 가리켰고, 모델 이름도 Claude가 아니었습니다. Afar를 설치하고 휴대폰을 페어링할 수 있었습니다. 휴대폰에서 보낸 프롬프트에 답변이 왔고, 승인을 기다리는 명령어도 휴대폰에 표시되었습니다.",
        `**Amazon Bedrock, Google Cloud의 Agent Platform, Microsoft Foundry:** 아직 테스트하지 않았습니다. Afar는 모델 제공업체와 통신하지 않으므로 똑같이 작동할 것으로 예상합니다. 작동하지 않으면 [이슈를 등록해 주세요](${ISSUES}).`,
        "**Chrome:** Afar의 Chrome 연결에도 계정이 없습니다. Claude Code 2.1.328 이상과 Afar Browser Link 확장 프로그램이 필요합니다([작동 방식](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "`claude`가 실행되는 셸이면 어디서든 입력할 수 있습니다. 환경 변수는 지금 쓰는 그대로 두세요. Claude Code 2.1.287 이상이 필요합니다.",
    },
    {
      type: "feature",
      title: "이제 휴대폰에서 사용하세요",
      body: [
        "모든 세션을 실시간으로 보고, Claude Code의 선택지 그대로 명령어를 승인하거나 거부하고, 질문에 답하고, 다음 프롬프트를 보내고, Claude를 중지할 수 있습니다.",
        "휴대폰에서 할 수 있는 모든 일은 [휴대폰으로 Claude Code 제어하기](page:phone)에 정리했습니다.",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Afar를 쓰려면 특정 Claude 요금제가 필요한가요? API 키로도 쓸 수 있나요?" },
        { docs: "Claude Code Remote Control을 대신할 수 있는 도구가 있나요?" },
        { q: "내 게이트웨이에 Afar의 통신 내용이 보이나요?", a: "Claude Code가 직접 보내는 요청만 보입니다. 휴대폰과 컴퓨터가 주고받는 내용은 종단 간 암호화되어 내가 고른 릴레이를 거치며, 모델 제공업체를 거치는 일은 없습니다." },
        { docs: "Afar를 쓰려면 VPN이나 포트 개방, 개인 서버가 필요한가요?" },
        { docs: "추가 로그인 없이 Claude in Chrome을 대신할 수 있는 도구가 있나요?" },
      ],
    },
    { type: "guides" },
  ],
};
