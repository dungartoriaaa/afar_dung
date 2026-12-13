// Every picture the Simplified Chinese pages show. Phone and desktop screens come
// from scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-zh-CN-light.webp`, dark: `screens/${name}-zh-CN-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "桌面浏览器里的 Afar：侧边栏按项目列出会话，打开的 Claude Code 会话正在询问是否运行 npm run migrate:dev。" },
  home: { ...screen("home"), isPhone: true, alt: "手机上的 Afar 首页：“待你处理”下有两个会话，下面依次是最近的会话和项目。" },
  approve: { ...screen("approve"), isPhone: true, alt: "手机上显示“运行此命令？”，命令是 npm run migrate:dev，可选 Yes、Yes, and don't ask again 或 No。" },
  thread: { ...screen("thread"), isPhone: true, alt: "选择 Yes 之后的同一个会话：迁移已经执行，四项任务完成了两项，Claude 的回复正在陆续显示。" },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "手机上的会话：Claude 选择了 Chrome 个人资料 Work，打开 example.com/pricing，截了一张图，然后点击 Yearly。" },
  server: { ...screen("server"), isPhone: true, alt: "手机上的 Afar 列出电脑 build-server 上的会话，其中两个在等待回答。" },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "在手机上新建会话：可选 Claude Desktop、Work 账号的终端、Personal 账号的终端或 VS Code。" },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "在其他账号上继续：会话正在 Work 上运行，可以选择 Personal。" },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "复制还是移动：复制后两个账号都保留这段对话；移动要等电脑上的会话结束后才能进行。" },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "Afar 控制面板的 Accounts 页面：Claude Desktop、Personal 和 Work 各自显示邮箱、文件夹和正在运行的会话，下面是添加账号和移动会话。",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome 里名为 Check pricing 的蓝色标签页组中有 Claude 的两个标签页，Afar Browser Link 弹窗显示已连接。旁边是手机上的同一个会话，列出了每一步浏览器操作。",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "Afar Browser Link 弹窗：显示已连接，按会话列出 Claude 的标签页组，下面有完整的 DevTools 权限、谨慎模式和在此浏览器中停止 Claude。" },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "在自己打开的标签页上打开弹窗：选择会话 Fix checkout flow，再点击“让 Claude 使用此标签页”。" },
};
