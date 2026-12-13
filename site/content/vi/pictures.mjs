// Every picture the Vietnamese pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-vi-light.webp`, dark: `screens/${name}-vi-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "Afar trên trình duyệt máy tính: các phiên theo dự án ở thanh bên, phiên Claude Code đang mở hỏi có chạy npm run migrate:dev không." },
  home: { ...screen("home"), isPhone: true, alt: "Màn hình chính của Afar trên điện thoại: hai phiên trong mục Cần bạn, bên dưới là các phiên gần đây và dự án." },
  approve: { ...screen("approve"), isPhone: true, alt: "Điện thoại hỏi có chạy lệnh npm run migrate:dev không, với ba lựa chọn: Yes, Yes và không hỏi lại, No." },
  thread: { ...screen("thread"), isPhone: true, alt: "Cùng phiên đó sau khi chọn Yes: lệnh đã chạy, xong 2 trong 4 việc và câu trả lời của Claude đang hiện dần." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "Một phiên trên điện thoại: Claude chọn profile Chrome tên Work, mở example.com/pricing, chụp màn hình rồi bấm Yearly." },
  server: { ...screen("server"), isPhone: true, alt: "Afar trên điện thoại hiển thị các phiên của máy build-server, hai phiên đang chờ trả lời." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "Mở phiên mới trên điện thoại: chọn Claude Desktop, terminal của tài khoản Work, terminal của tài khoản Personal hoặc VS Code." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "Chuyển sang tài khoản khác: phiên đang chạy bằng Work, có thể chọn Personal." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "Sao chép hay chuyển hẳn: cả hai tài khoản cùng giữ cuộc trò chuyện, hoặc chuyển hẳn sau khi phiên trên máy tính đã kết thúc." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "Trang Accounts trong bảng điều khiển của Afar: Claude Desktop, Personal và Work, mỗi mục có email, thư mục và các phiên đang chạy, bên dưới là thêm tài khoản và chuyển phiên.",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome với nhóm tab màu xanh tên Check pricing chứa hai tab của Claude, cửa sổ Afar Browser Link báo đã kết nối. Bên cạnh, cùng phiên đó trên điện thoại liệt kê từng thao tác trong trình duyệt.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "Cửa sổ Afar Browser Link: đã kết nối, nhóm tab của Claude theo phiên, Toàn quyền DevTools, Chế độ cẩn thận và nút dừng Claude trong trình duyệt này." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "Cửa sổ tiện ích trên một tab bạn tự mở: chọn phiên Fix checkout flow rồi bấm nút cho Claude dùng tab này." },
};
