// Words every Korean page shares.
export default {
  language: "한국어",
  ogLocale: "ko_KR",
  about: "Afar는 Claude Code용 무료 오픈 소스 플러그인입니다. 휴대폰이나 다른 브라우저에서 Claude Code 세션을 보고 제어할 수 있고, 이미 로그인해 둔 내 Chrome에서 Claude에게 작업을 맡길 수 있습니다.",
  socialAlt: "휴대폰으로 Claude Code 제어하기. 터미널의 Claude Code 세션과 같은 세션이 열린 휴대폰.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome", "내 Chrome"],
  skip: "본문으로 건너뛰기",
  actions: { install: "설치하기", github: "GitHub에서 보기" },
  code: { copy: "복사", copied: "복사됨" },
  viewer: { label: "이미지", enlarge: "확대", close: "닫기" },
  nav: {
    label: "페이지",
    language: "언어",
    phone: "휴대폰에서",
    server: "서버에서",
    accounts: "계정",
    "api-key": "API 키",
    "remote-control": "Remote Control과 비교",
    chrome: "Claude in Chrome과 비교",
  },
  install: {
    title: "명령어 두 줄로 설치",
    lead: "Windows, macOS, Linux에서 `claude`가 실행되는 셸이면 어디서든 입력할 수 있습니다. Claude Code 2.1.287 이상이 필요합니다(`claude --version`으로 확인). Claude Desktop에는 이보다 최신 버전이 포함되어 있습니다.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "`/afar` 입력", body: "새 Claude Code 세션에서 입력하세요. 이미 열려 있는 세션이라면 먼저 `/reload-plugins`를 입력합니다. Afar가 휴대폰에서 이 컴퓨터에 연결할 방법을 물으면 Enter를 눌러 권장 방식을 선택하세요." },
      { title: "QR 코드 스캔", body: "휴대폰 카메라로 스캔하면 휴대폰 브라우저에서 Afar가 열립니다. 앱 스토어를 거치거나 로그인할 필요가 없습니다." },
      { title: "6자리 코드 입력", body: "휴대폰에 표시된 코드를 컴퓨터에 입력하세요. 페어링은 한 번이면 됩니다. 다시 시작하거나 업데이트해도 연결 정보가 유지됩니다." },
    ],
    note: "iPhone에서는 Afar를 홈 화면에 추가한 다음 홈 화면에서 앱을 열어 페어링하세요. iPhone 알림은 홈 화면 앱에서만 받을 수 있습니다. 전체 과정은 [시작하기](https://github.com/nk-batman21/afar/blob/main/docs/ko/getting-started.md)에 있습니다.",
  },
  guides: {
    title: "Afar 더 알아보기",
    items: {
      phone: "휴대폰으로 Claude Code 제어하기",
      server: "서버의 Claude Code를 휴대폰에서 사용하기",
      accounts: "한 컴퓨터에서 여러 Claude Code 계정 사용하기",
      "api-key": "API 키로 쓰는 Claude Code를 휴대폰으로 제어하기",
      "remote-control": "Afar와 Claude Code Remote Control 비교",
      chrome: "Afar와 Claude in Chrome 비교",
    },
  },
  faq: {
    title: "자주 묻는 질문",
    more: "더 많은 답변은 [문서](https://github.com/nk-batman21/afar/blob/main/docs/ko/faq.md)에 있습니다. 문제가 있으면 `/afar doctor`를 입력하세요. 설정을 점검하고 해결 방법을 알려 줍니다.",
  },
  footer: {
    license: "Afar는 MIT 라이선스로 배포되는 무료 오픈 소스입니다.",
    independent: "독립 프로젝트이며 Anthropic이 개발하거나 보증하지 않습니다.",
    label: "더 보기",
    links: [
      { label: "문서", href: "https://github.com/nk-batman21/afar/blob/main/docs/ko/README.md" },
      { label: "개인정보 보호와 보안", href: "https://github.com/nk-batman21/afar/blob/main/docs/ko/privacy-security.md" },
      { label: "문제 신고", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
