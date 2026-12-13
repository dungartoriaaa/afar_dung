const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/ko";

export default {
  path: "/ko/claude-code-on-a-server/",
  updated: "2026-12-14",
  title: "서버의 Claude Code를 휴대폰에서 사용하기 | Afar",
  description: "SSH로 접속한 Linux 서버에서 Claude Code를 실행하고 휴대폰이나 브라우저에서 제어하세요. SSH를 닫아도 세션은 계속됩니다. VPN도 포트 개방도 필요 없습니다.",
  sections: [
    {
      type: "hero",
      title: "서버의 Claude Code를 휴대폰에서 사용하기",
      lead: "서버에서 Claude Code를 실행하고 SSH를 닫으세요. 세션은 휴대폰에서도, 어떤 브라우저에서도 계속 제어할 수 있습니다.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "이럴 때 도움이 됩니다",
      body: [
        "오래 걸리는 작업은 늘 켜져 있는 컴퓨터에서 실행하는 편이 좋습니다. 하지만 SSH 창에 권한 요청이 뜨면 누군가 그 창으로 돌아올 때까지 작업이 멈춥니다.",
        "서버에 Afar를 설치하면 그 요청이 휴대폰으로 옵니다. 노트북을 덮어도 세션은 계속 실행되고, 어디에 있든 내용을 읽고 답하고 다음 프롬프트를 보낼 수 있습니다.",
        "서버는 외부로 나가는 연결만 만듭니다. 그래서 NAT 뒤에 있어도 포트를 열거나 VPN을 쓰지 않고 접속할 수 있습니다.",
      ],
    },
    {
      type: "install",
      title: "빠른 방법: SSH와 tmux",
      lead: "서버에 로그인해서 Afar를 설치하세요. 서버에는 Claude Code 2.1.287 이상, 그리고 SSH 창을 닫아도 세션을 유지해 주는 `tmux`가 필요합니다.",
      steps: [
        { title: "`tmux`에서 Claude Code 시작", body: "`tmux new -s afar`를 실행한 다음 `claude`를 실행합니다. 나중에 `tmux attach -t afar`로 돌아올 수 있습니다." },
        { title: "`/afar` 입력", body: "터미널에 표시된 QR 코드를 스캔하고 6자리 코드를 입력합니다. 브라우저를 페어링할 때는 `/afar pair link`로 일회용 링크를 표시하세요." },
        { title: "SSH 창 닫기", body: "세션은 서버에서 계속 실행되고 휴대폰에서 그대로 제어할 수 있습니다." },
      ],
      note: "각자 자신의 Claude 계정으로 서버에서 로그인합니다. Afar는 그 로그인 정보를 보거나 저장하거나 전달하지 않습니다.",
    },
    {
      type: "prose",
      title: "항상 준비된 서버",
      body: "브라우저나 휴대폰으로만 쓰는 서버에서 로그아웃하거나 재부팅한 뒤에도 Claude Code를 계속 실행하려면 설정 스크립트를 사용하세요. Ubuntu 22.04, Ubuntu 24.04, Debian 12에서 쓸 수 있습니다. root가 아니라 서버를 사용할 사람의 계정으로 다음 명령어를 실행하세요.",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "`curl`, `tmux`, Claude Code, Afar 플러그인 중 없는 것을 설치합니다.",
        "Claude Code를 백그라운드에서 계속 실행합니다. 부팅할 때 시작되는 systemd 사용자 서비스로 작동합니다.",
        "10분 안에 한 번만 쓸 수 있는 페어링 링크를 출력합니다.",
      ],
      after: `다시 실행해도 안전합니다. 두 번째부터는 빠진 부분만 보완합니다. 여러 서버 설정, 팀 릴레이, 소스에서 설치하는 방법은 [서버 안내서](${GUIDE}/server.md)에 있습니다.`,
    },
    {
      type: "facts",
      title: "다른 방법과 그 방법이 더 나은 경우",
      body: "Claude Code에도 원격 컴퓨터를 쓰는 방법이 있고, 플러그인 없이 쓸 수 있습니다.",
      items: [
        { title: "SSH로 연결한 Claude Desktop", body: `Claude Desktop 앱 화면에서 [원격 컴퓨터의 세션을 실행](${DOCS}/desktop#ssh-sessions)할 수 있습니다. Claude Desktop이 설치된 컴퓨터에서 작업할 때 좋습니다.` },
        { title: "서버에서 쓰는 Remote Control", body: `[tmux나 screen 안에서](${DOCS}/remote-control#limitations) \`claude\`를 시작하고 Claude 앱에서 세션을 엽니다. Claude 요금제가 있을 때 좋습니다. 자세한 내용은 [비교 페이지](page:remote-control)에 있습니다.` },
        { title: "클라우드 세션", body: `Claude Code는 [클라우드에서도 실행](${DOCS}/claude-code-on-the-web)할 수 있습니다. 저장소가 GitHub에 있고 내 서버에 있는 것이 필요하지 않은 작업에 좋습니다.` },
        { title: "Afar", body: "앱을 설치하지 않고 휴대폰이나 브라우저를 화면으로 쓰고 싶을 때, 릴레이도 내 것으로 두고 싶을 때 좋습니다." },
      ],
    },
    {
      type: "prose",
      title: "팀에서 사용하기",
      body: "팀의 모든 서버를 팀이 직접 운영하는 릴레이 하나에 연결할 수 있습니다. 릴레이는 도메인이나 사설 네트워크에 둡니다. 서버 계정과 Claude 로그인은 여전히 각자 따로 사용합니다.",
      list: [
        "어떤 컴퓨터가 릴레이를 쓸 수 있는지는 액세스 키로 정합니다. 휴대폰에는 키가 필요 없습니다.",
        "릴레이는 암호화된 메시지만 전달합니다. 누구의 세션도 읽을 수 없습니다.",
        "사설 네트워크에서는 일반 http도 쓸 수 있지만 알림, 홈 화면에 추가, Face ID나 지문 잠금에는 https가 필요합니다.",
      ],
      after: `[서버에서 릴레이 직접 운영하기](${GUIDE}/self-hosted-relay.md)부터 시작하세요.`,
    },
    {
      type: "faq",
      items: [
        { docs: "SSH로 접속하는 헤드리스 서버의 Claude Code를 휴대폰에서 쓸 수 있나요?" },
        { docs: "Afar를 쓰려면 VPN이나 포트 개방, 개인 서버가 필요한가요?" },
        { q: "systemd가 없는 서버에서도 되나요?", a: "네. 이때는 설정 스크립트가 백그라운드 Claude Code를 직접 시작하고 사용자의 crontab에 `@reboot` 항목을 추가합니다. 스크립트는 apt로만 패키지를 설치하므로 다른 Linux 배포판에서는 `curl`과 `tmux`를 먼저 설치하세요." },
        { q: "다른 사람이 페어링 링크를 열면 어떻게 되나요?", a: "링크를 처음 연 브라우저가 페어링되어 그 서버의 Claude Code를 쓸 수 있게 됩니다. 그러니 링크는 개인 메시지로만 보내세요. 링크는 10분 동안 한 번만 쓸 수 있습니다. 링크로 페어링할 때마다 서버 로그에 기록되고 이미 페어링된 기기에도 표시됩니다. 기기는 언제든 제거할 수 있습니다." },
        { docs: "휴대폰 연결이 끊기면 Claude Code 세션은 어떻게 되나요?" },
      ],
    },
    { type: "guides" },
  ],
};
