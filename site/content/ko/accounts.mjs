const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/ko/multiple-claude-code-accounts/",
  updated: "2026-12-14",
  title: "한 컴퓨터에서 여러 계정 사용하기 | Afar for Claude Code",
  description: "업무용과 개인용 Claude Code 계정을 한 컴퓨터에서 나눠 쓰세요. 계정마다 폴더와 로그인이 따로 있고, 세션마다 쓸 계정을 컴퓨터나 휴대폰에서 고릅니다.",
  sections: [
    {
      type: "hero",
      title: "한 컴퓨터에서 여러 Claude Code 계정 사용하기",
      lead: "업무용과 개인용을 나눠 쓰세요. 계정마다 폴더와 로그인이 따로 있고, 세션마다 쓸 계정을 고를 수 있습니다.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "할 수 있는 일",
      items: [
        { title: "계정 추가", body: "`/afar account add Personal`을 입력하세요. Afar가 프로필 폴더를 만들고 그 프로필로 터미널을 엽니다. 거기서 `/login`으로 로그인하면 됩니다." },
        { title: "그 계정으로 프로젝트 열기", body: "`/afar account Personal`을 사용하면 옮길 수 있는 대화를 해당 계정의 새 터미널에서 이어갑니다. 대화가 재개되면 기존 세션이 종료됩니다. 로그인이 필요하면 새 터미널에서 `/login`을 사용하세요." },
        { title: "말로 부탁하기", body: "Claude에게 “이 프로젝트를 내 개인 계정으로 열어 줘”라고 말하세요. 외워야 할 명령어는 없습니다." },
        { title: "한곳에서 모두 보기", body: "`/afar dashboard`를 입력하면 이 컴퓨터에서 페이지가 열립니다. 모든 계정과 계정별로 실행 중인 세션, 휴대폰에서 시작하는 새 세션이 쓸 계정을 볼 수 있습니다." },
      ],
    },
    {
      type: "feature",
      title: "휴대폰에서 계정 고르기",
      body: [
        "휴대폰에서 세션을 시작할 때 Claude Desktop이나 내 계정 중 하나로 여는 터미널을 고르세요. 세션 목록에는 각 세션이 어느 계정으로 실행되는지 표시됩니다.",
        "계정 추가와 로그인은 컴퓨터에서 해야 합니다.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "계정이 섞이지 않는 이유",
      list: [
        "계정마다 `~/.claude-profiles/personal` 같은 프로필 폴더가 따로 있습니다. 로그인 정보, 설정, 대화도 계정별로 보관됩니다.",
        "로그인은 Claude Code 자체 명령 `/login`으로 합니다. Afar는 그 로그인 정보를 읽거나 복사하거나 전송하지 않습니다.",
        "계정을 구분할 수 있도록 Claude Code가 계정마다 기록해 둔 이메일과 조직을 보여 줍니다.",
        "Afar에서 계정을 제거해도 그 계정의 폴더와 로그인은 그대로 남습니다.",
      ],
      after: "회사에서 받은 계정과 직접 결제하는 계정처럼, 모두 본인의 계정일 때 쓰는 기능입니다. 요금제, 사용 한도, 약관은 계정마다 그대로 적용됩니다.",
    },
    {
      type: "feature",
      title: "다른 계정에서 대화 이어 가기",
      body: [
        "엉뚱한 계정으로 시작했나요? `/afar sessions`를 입력하면 다른 계정의 대화가 나오고, 그중 하나를 지금 계정으로 가져올 수 있습니다. 휴대폰에서는 세션 옵션을 열고 **다른 계정에서 계속하기**를 선택하세요.",
      ],
      list: [
        "**복사**를 선택하면 원본은 있던 곳에 그대로 남습니다.",
        "**이동**을 선택하면 복사본을 확인한 다음 원본을 제거하고 백업을 보관합니다. 아직 실행 중인 세션은 복사만 할 수 있습니다.",
        "조직 계정의 대화를 다른 계정으로 가져갈 때는 먼저 확인을 받습니다.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "Claude Code만으로 할 수 있는 일",
      body: [
        `Claude Code만으로도 계정을 나눠 쓸 수 있습니다. \`CLAUDE_CONFIG_DIR\`을 다른 폴더로 지정하고 시작하면 그 폴더에서 따로 로그인해 쓸 수 있습니다([Claude Code 문서](${DOCS}/authentication#log-in-with-multiple-accounts)). 셸에 alias 하나만 두는 것으로 충분하다면 이 용도로는 Afar가 필요 없습니다.`,
        "Afar도 같은 폴더를 사용합니다. 여기에 계정 목록, 프로젝트 안에서 계정 전환하기, 휴대폰에서 계정 고르기, 계정 간에 대화 옮기기를 더했습니다.",
      ],
    },
    {
      type: "install",
      lead: "`claude`가 실행되는 셸이면 어디서든 입력할 수 있습니다. Claude Code 2.1.287 이상이 필요합니다. Afar를 설치한 뒤 `/afar account`를 입력하면 내 계정이 표시됩니다.",
    },
    {
      type: "faq",
      items: [
        { docs: "한 컴퓨터에서 Claude Code 계정을 여러 개 쓰고 전환하려면 어떻게 하나요?" },
        { docs: "대화를 다른 Claude Code 계정으로 옮길 수 있나요?" },
        { q: "계정마다 휴대폰을 따로 페어링해야 하나요?", a: "아니요. Afar에서 연 계정은 모두 같은 컴퓨터에 속합니다. 그래서 페어링은 한 번이면 되고 세션도 한 목록에 함께 표시됩니다. `CLAUDE_CONFIG_DIR`로 직접 시작하고 그 안에 Afar를 설치한 프로필은 별도의 컴퓨터로 취급하므로 따로 페어링해야 합니다." },
        { q: "휴대폰에서 계정을 추가할 수 있나요?", a: "아니요. 로그인은 컴퓨터에서 Claude Code 자체 명령 `/login`으로 합니다. 그다음부터는 새 세션에 쓸 계정을 휴대폰에서 고를 수 있습니다." },
        { docs: "Afar를 쓰려면 특정 Claude 요금제가 필요한가요? API 키로도 쓸 수 있나요?" },
      ],
    },
    { type: "guides" },
  ],
};
