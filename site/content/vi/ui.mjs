// Words every Vietnamese page shares.
export default {
  language: "Tiếng Việt",
  ogLocale: "vi_VN",
  about: "Afar là plugin miễn phí, mã nguồn mở cho Claude Code. Bạn theo dõi và điều khiển các phiên Claude Code từ điện thoại hoặc trình duyệt khác, và cho Claude làm việc ngay trong Chrome bạn đã đăng nhập.",
  socialAlt: "Điều khiển Claude Code từ điện thoại. Một phiên Claude Code trong terminal và cùng phiên đó trên điện thoại.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome", "máy chủ", "điện thoại", "của bạn"],
  skip: "Đến nội dung chính",
  actions: { install: "Cài đặt", github: "Xem trên GitHub" },
  code: { copy: "Sao chép", copied: "Đã chép" },
  viewer: { label: "Ảnh", enlarge: "Phóng to", close: "Đóng" },
  nav: {
    label: "Các trang",
    language: "Ngôn ngữ",
    phone: "Từ điện thoại",
    server: "Trên máy chủ",
    accounts: "Tài khoản",
    "api-key": "API key",
    "remote-control": "So với Remote Control",
    chrome: "So với Claude in Chrome",
  },
  install: {
    title: "Cài bằng hai lệnh",
    lead: "Chạy trong shell nào dùng được lệnh `claude`, trên Windows, macOS hay Linux. Cần Claude Code 2.1.287 trở lên (`claude --version`). Claude Desktop đã có sẵn phiên bản mới hơn.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "Gõ `/afar`", body: "Gõ trong một phiên Claude Code mới. Với phiên đang mở, gõ `/reload-plugins` trước. Afar hỏi điện thoại nên kết nối với máy tính này bằng cách nào: nhấn Enter để chọn cách được khuyên dùng." },
      { title: "Quét mã QR", body: "Dùng camera điện thoại. Afar mở ngay trong trình duyệt của điện thoại, không qua kho ứng dụng, không cần đăng nhập." },
      { title: "Gõ mã 6 số", body: "Điện thoại hiện mã, bạn gõ mã đó trên máy tính. Chỉ ghép một lần: hai máy vẫn nhận ra nhau sau khi khởi động lại hay cập nhật." },
    ],
    note: "Với iPhone, hãy thêm Afar vào Màn hình chính rồi ghép từ đó, vì iPhone chỉ nhận thông báo từ app trên Màn hình chính. Hướng dẫn đầy đủ ở trang [Bắt đầu](https://github.com/nk-batman21/afar/blob/main/docs/vi/getting-started.md).",
  },
  guides: {
    title: "Xem thêm về Afar",
    items: {
      phone: "Điều khiển Claude Code từ điện thoại",
      server: "Dùng Claude Code trên máy chủ từ điện thoại",
      accounts: "Dùng nhiều tài khoản Claude Code trên một máy",
      "api-key": "Điều khiển Claude Code từ điện thoại khi dùng API key",
      "remote-control": "So sánh Afar với Remote Control của Claude Code",
      chrome: "So sánh Afar với Claude in Chrome",
    },
  },
  faq: {
    title: "Câu hỏi thường gặp",
    more: "Xem thêm câu trả lời trong [tài liệu](https://github.com/nk-batman21/afar/blob/main/docs/vi/faq.md). Nếu gặp trục trặc, gõ `/afar doctor`: lệnh này kiểm tra cài đặt và chỉ ra cách khắc phục.",
  },
  footer: {
    license: "Afar miễn phí, mã nguồn mở theo giấy phép MIT.",
    independent: "Đây là dự án độc lập, không do Anthropic làm hay bảo trợ.",
    label: "Liên kết khác",
    links: [
      { label: "Tài liệu", href: "https://github.com/nk-batman21/afar/blob/main/docs/vi/README.md" },
      { label: "Quyền riêng tư và bảo mật", href: "https://github.com/nk-batman21/afar/blob/main/docs/vi/privacy-security.md" },
      { label: "Báo lỗi", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
