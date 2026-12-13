// Every picture the Korean pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-ko-light.webp`, dark: `screens/${name}-ko-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "데스크톱 브라우저에서 연 Afar. 사이드바에 프로젝트별 세션이 있고, 열려 있는 Claude Code 세션이 npm run migrate:dev를 실행해도 되는지 묻는다." },
  home: { ...screen("home"), isPhone: true, alt: "휴대폰의 Afar 홈 화면. ‘응답 필요’에 세션 두 개가 있고 그 아래에 최근 세션과 프로젝트가 이어진다." },
  approve: { ...screen("approve"), isPhone: true, alt: "휴대폰에 npm run migrate:dev에 대한 ‘이 명령어를 실행할까요?’라는 질문이 떠 있다. 선택지는 ‘Yes’, ‘Yes, and don't ask again’, ‘No’다." },
  thread: { ...screen("thread"), isPhone: true, alt: "‘Yes’를 누른 뒤의 같은 세션. 마이그레이션을 실행했고 작업 네 개 중 두 개를 마쳤으며 Claude의 답변이 실시간으로 들어온다." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "휴대폰의 세션. Claude가 Chrome의 Work 프로필을 골라 example.com/pricing을 열고 스크린샷을 찍은 뒤 Yearly를 클릭했다." },
  server: { ...screen("server"), isPhone: true, alt: "휴대폰의 Afar에 build-server라는 컴퓨터의 세션 목록이 보인다. 그중 두 개가 응답을 기다린다." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "휴대폰에서 세션을 시작하는 화면. Claude Desktop, Work 계정의 터미널, Personal 계정의 터미널, VS Code가 있다." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "‘다른 계정에서 계속하기’ 화면. 세션은 Work에서 실행 중이고 Personal을 고를 수 있다." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "‘복사’와 ‘이동’ 중에서 고르는 화면. 복사하면 두 계정 모두에 대화가 남고, 이동은 컴퓨터에서 세션을 끝낸 뒤에 할 수 있다." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "Afar 대시보드의 ‘Accounts’ 페이지. Claude Desktop, Personal, Work마다 이메일, 폴더, 실행 중인 세션이 있고 그 아래에 ‘Add account’와 ‘Move sessions’가 있다.",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome의 파란색 ‘Check pricing’ 탭 그룹에 Claude의 탭이 두 개 있고 Afar Browser Link 팝업에는 ‘연결됨’이 표시된다. 옆의 휴대폰에는 같은 세션의 브라우저 작업이 단계별로 보인다.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "Afar Browser Link 팝업. ‘연결됨’ 상태, 세션별 Claude 탭 그룹, ‘DevTools 전체 접근’, ‘신중 모드’, ‘이 브라우저에서 Claude 중지’가 있다." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "직접 연 탭의 팝업. ‘Fix checkout flow’ 세션을 고른 뒤 ‘이 탭을 Claude에게 맡기기’를 누른다." },
};
