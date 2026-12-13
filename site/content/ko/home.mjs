export default {
  path: "/ko/",
  updated: "2026-12-14",
  title: "Afar: 휴대폰과 내 Chrome에서 쓰는 Claude Code",
  description: "무료 오픈 소스 Claude Code 플러그인. 휴대폰에서 세션을 보고 명령어를 승인하고 프롬프트를 보내세요. Claude는 로그인된 내 Chrome에서 작업합니다.",
  sections: [
    {
      type: "hero",
      title: "휴대폰에서 쓰는 Claude Code. 내 Chrome에서 일하는 Claude.",
      lead: "Claude Code용 무료 플러그인입니다. 휴대폰에서 로그인하지 않고도 어디서든 명령어를 승인하고 프롬프트를 보낼 수 있습니다.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "휴대폰에서 볼 수 있는 것",
      items: [
        { picture: "home", title: "모든 세션", body: "응답이 필요한 세션이 맨 위에 있고 그 아래에 최근 세션과 프로젝트가 나옵니다." },
        { picture: "approve", title: "승인을 기다리는 명령어", body: "컴퓨터에서 Claude Code가 제시하는 선택지 그대로입니다. 먼저 답한 쪽의 결정이 적용됩니다." },
        { picture: "thread", title: "진행 중인 작업", body: "Claude가 쓰는 대로 답변이 표시됩니다. 수정한 부분은 diff로 보여 줍니다." },
        { picture: "chromeSteps", title: "브라우저 작업 과정", body: "Claude가 고른 프로필, 방문한 페이지와 클릭, 스크린샷을 모두 볼 수 있습니다." },
      ],
      more: "전체 기능과 컴퓨터에서 해야 하는 일은 [휴대폰으로 Claude Code 제어하기](page:phone)에 정리했습니다.",
    },
    {
      type: "showcase",
      title: "평소 쓰는 Chrome에서 Claude 사용하기",
      body: "페이지를 확인하거나, 화면을 차례로 클릭해 보거나, 양식을 작성해 달라고 Claude에게 부탁하세요. 내가 고른 Chrome 프로필에서 작업하므로 이미 로그인한 사이트를 그대로 쓸 수 있습니다.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "새로 로그인할 필요 없음", body: "확장 프로그램에는 별도 계정이 없습니다. 사이트의 로그인 상태도 그대로 유지됩니다." },
        { icon: "laptop", title: "이 컴퓨터 안에서만", body: "확장 프로그램은 같은 컴퓨터의 Afar와만 통신합니다. 이 연결은 클라우드를 거치지 않습니다." },
        { icon: "tabs", title: "전용 탭 그룹", body: "Claude는 내 탭을 옮기지 않습니다. Claude가 사용 중인 탭에 직접 입력하면 다시 맡길 때까지 기다립니다." },
        { icon: "password", title: "비밀번호는 직접 입력", body: "비밀번호, 일회용 코드, 카드 번호는 사용자에게 맡기도록 Claude에게 지시합니다." },
      ],
      more: "설정 방법과 제한 사항, Anthropic 확장 프로그램과의 차이는 [Afar와 Claude in Chrome](page:chrome)에서 확인하세요.",
    },
    {
      type: "feature",
      title: "업무용 계정과 개인용 계정을 나란히",
      body: [
        "한 컴퓨터에 여러 Claude Code 계정을 두고 쓰세요. 계정마다 폴더와 로그인이 따로 있습니다. 세션을 시작할 때 계정을 고르거나 다른 계정에서 대화를 이어 갈 수 있습니다.",
        "사용 방법은 [여러 Claude Code 계정](page:accounts)에서 확인하세요.",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "중간에 있는 서버는 세션을 읽을 수 없습니다",
      body: "휴대폰과 컴퓨터가 각자 릴레이로 나가는 연결을 만들기 때문에 포트를 열거나 VPN을 쓸 필요가 없습니다. 메시지는 한쪽 끝에서 암호화되고 반대쪽 끝에서만 복호화됩니다.",
      phone: { title: "내 휴대폰", body: "QR 코드와 6자리 코드로 한 번 페어링합니다. 컴퓨터에서 언제든 제거할 수 있습니다." },
      relay: { title: "릴레이", body: "IP 주소, 통신 시점, 메시지 크기, 어느 휴대폰과 컴퓨터가 통신하는지만 볼 수 있습니다. 프롬프트, 출력, 파일 이름, 세션 제목은 볼 수 없습니다." },
      computer: { title: "내 컴퓨터", body: "Claude Code는 이전과 똑같이 실행됩니다. Afar는 Claude 토큰이나 API 키를 읽거나 전송하거나 중계하지 않습니다." },
      after: "나만 쓰는 릴레이를 둘 수도 있습니다. Tailscale Funnel로 내 컴퓨터에서 실행하거나(권장) 무료 Cloudflare 계정이나 내 서버에 설치하면 됩니다. Afar 공유 릴레이는 실험용이며 잠깐 시험해 볼 때 쓰는 용도입니다. [릴레이 비교](https://github.com/nk-batman21/afar/blob/main/docs/ko/relays.md)를 참고하세요.",
    },
    { type: "guides", title: "상황별로 알아보기" },
    {
      type: "faq",
      items: [
        { docs: "비용이 드나요?" },
        { docs: "계정이 필요한가요?" },
        { docs: "어떤 Claude Code 버전을 지원하나요?" },
        { docs: "컴퓨터를 며칠씩 켜 두고 휴대폰으로만 쓸 수 있나요?" },
        { docs: "Afar 명령어를 외워야 하나요?" },
        { docs: "무엇을 어디에서 테스트하나요?" },
      ],
    },
  ],
};
