const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/vi/nhieu-tai-khoan-claude-code/",
  updated: "2026-12-14",
  title: "Dùng nhiều tài khoản trên cùng một máy | Afar for Claude Code",
  description: "Giữ tài khoản Claude Code công việc và cá nhân trên cùng một máy. Mỗi tài khoản có thư mục và đăng nhập riêng, chọn cho từng phiên trên máy hoặc điện thoại.",
  sections: [
    {
      type: "hero",
      title: "Nhiều tài khoản Claude Code trên một máy tính",
      lead: "Tách riêng công việc và cá nhân. Mỗi tài khoản có thư mục và đăng nhập riêng, bạn chọn tài khoản cho từng phiên.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "Bạn làm được gì",
      items: [
        { title: "Thêm tài khoản", body: "Gõ `/afar account add Personal`. Afar tạo thư mục profile và mở terminal ở đó để bạn đăng nhập bằng `/login`." },
        { title: "Mở dự án bằng tài khoản đó", body: "`/afar account Personal` chuyển cuộc trò chuyện đủ điều kiện sang terminal mới của tài khoản đó. Phiên cũ kết thúc sau khi phiên mới tiếp tục. Nếu cần đăng nhập, dùng `/login` trong terminal mới." },
        { title: "Nói bằng lời thường", body: "Bảo Claude “mở dự án này bằng tài khoản cá nhân của tôi”, không cần nhớ lệnh." },
        { title: "Xem tất cả ở một chỗ", body: "`/afar dashboard` mở một trang ngay trên máy này, có đủ các tài khoản, phiên đang chạy của từng tài khoản và tài khoản mà phiên mới từ điện thoại sẽ dùng." },
      ],
    },
    {
      type: "feature",
      title: "Chọn tài khoản ngay trên điện thoại",
      body: [
        "Khi mở phiên mới từ điện thoại, bạn chọn Claude Desktop hoặc terminal của một trong các tài khoản. Danh sách phiên cho biết mỗi phiên đang chạy bằng tài khoản nào.",
        "Thêm tài khoản và đăng nhập thì làm trên máy tính.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "Các tài khoản được tách riêng thế nào",
      list: [
        "Mỗi tài khoản có thư mục profile riêng, ví dụ `~/.claude-profiles/personal`, với đăng nhập, cài đặt và cuộc trò chuyện riêng.",
        "Bạn đăng nhập bằng chính lệnh `/login` của Claude Code. Afar không bao giờ đọc, sao chép hay gửi thông tin đăng nhập đó.",
        "Để bạn phân biệt, Afar hiện email và tổ chức mà Claude Code đã ghi lại cho từng tài khoản.",
        "Gỡ một tài khoản khỏi Afar thì thư mục và đăng nhập của nó vẫn còn nguyên.",
      ],
      after: "Tính năng này dành cho các tài khoản của chính bạn, chẳng hạn một tài khoản do công ty cấp và một tài khoản bạn tự trả tiền. Mỗi tài khoản giữ gói, hạn mức và điều khoản của nó.",
    },
    {
      type: "feature",
      title: "Tiếp tục cuộc trò chuyện bằng tài khoản kia",
      body: [
        "Lỡ mở phiên bằng nhầm tài khoản? `/afar sessions` liệt kê các cuộc trò chuyện ở những tài khoản khác để bạn đưa về đây. Trên điện thoại, mở tùy chọn của phiên rồi chọn **Chuyển sang tài khoản khác**.",
      ],
      list: [
        "**Sao chép**: bản gốc vẫn ở chỗ cũ.",
        "**Chuyển hẳn**: xóa bản gốc sau khi đã kiểm tra bản sao, và giữ một bản sao lưu. Phiên còn đang chạy thì chỉ sao chép được.",
        "Đưa cuộc trò chuyện ra khỏi tài khoản của tổ chức thì Afar hỏi bạn trước.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "Claude Code tự làm được đến đâu",
      body: [
        `Claude Code vốn đã tách được tài khoản: khởi động với \`CLAUDE_CONFIG_DIR\` trỏ tới thư mục khác thì thư mục đó có đăng nhập riêng ([tài liệu Claude Code](${DOCS}/authentication#log-in-with-multiple-accounts)). Nếu bạn chỉ cần một alias trong shell thì không cần Afar cho việc này.`,
        "Afar dùng chính cách chia thư mục đó. Phần thêm vào là danh sách tài khoản, đổi tài khoản ngay trong dự án, chọn trên điện thoại, và mang cuộc trò chuyện từ tài khoản này sang tài khoản kia.",
      ],
    },
    {
      type: "install",
      lead: "Chạy trong shell nào dùng được lệnh `claude`. Cần Claude Code 2.1.287 trở lên. Cài xong, gõ `/afar account` để xem các tài khoản.",
    },
    {
      type: "faq",
      items: [
        { docs: "Làm sao dùng nhiều tài khoản Claude Code trên cùng một máy và chuyển qua lại?" },
        { docs: "Có chuyển cuộc trò chuyện sang tài khoản Claude Code khác được không?" },
        { q: "Có phải ghép điện thoại riêng cho từng tài khoản không?", a: "Không. Các tài khoản bạn mở từ Afar thuộc cùng một máy tính, nên ghép một lần là đủ và các phiên nằm chung một danh sách. Profile bạn tự mở bằng `CLAUDE_CONFIG_DIR` và cài Afar riêng trong đó thì được tính là một máy khác, phải ghép riêng." },
        { q: "Thêm tài khoản từ điện thoại được không?", a: "Không. Việc đăng nhập diễn ra trong lệnh `/login` của Claude Code trên máy tính. Sau đó bạn chọn được tài khoản cho phiên mới từ điện thoại." },
        { docs: "Afar có yêu cầu gói Claude cụ thể không? Dùng API key có được không?" },
      ],
    },
    { type: "guides" },
  ],
};
