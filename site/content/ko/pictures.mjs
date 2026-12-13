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
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome의 파란색 ‘Check pricing’ 탭 그룹에 Claude의 탭이 두 개 있고 Afar Browser Link 팝업에는 ‘연결됨’이 표시된다. 옆의 휴대폰에는 같은 세션의 브라우저 작업이 단계별로 보인다.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "Afar Browser Link 팝업. ‘연결됨’ 상태, 세션별 Claude 탭 그룹, ‘DevTools 전체 접근’, ‘신중 모드’, ‘이 브라우저에서 Claude 중지’가 있다." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "직접 연 탭의 팝업. ‘Fix checkout flow’ 세션을 고른 뒤 ‘이 탭을 Claude에게 맡기기’를 누른다." },
};
