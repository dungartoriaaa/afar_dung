export default {
  path: "/vi/",
  updated: "2026-12-14",
  title: "Afar: dùng Claude Code trên điện thoại và trong Chrome của bạn",
  description: "Plugin Claude Code miễn phí, mã nguồn mở. Theo dõi phiên, duyệt lệnh và gửi prompt từ điện thoại, cho Claude làm việc trong Chrome bạn đã đăng nhập.",
  sections: [
    {
      type: "hero",
      title: "Claude Code trên điện thoại. Claude trong Chrome của bạn.",
      lead: "Plugin miễn phí cho Claude Code. Duyệt lệnh và gửi prompt từ bất cứ đâu, không cần đăng nhập trên điện thoại.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "Bạn thấy gì trên điện thoại",
      items: [
        { picture: "home", title: "Mọi phiên", body: "Phiên cần bạn trả lời nằm trên cùng, rồi đến phiên gần đây và dự án." },
        { picture: "approve", title: "Lệnh đang chờ duyệt", body: "Đúng các lựa chọn Claude Code đưa ra trên máy tính. Trả lời ở đâu trước thì câu đó có hiệu lực." },
        { picture: "thread", title: "Công việc đang chạy", body: "Câu trả lời hiện dần khi Claude viết. File nào sửa cũng xem được diff." },
        { picture: "chromeSteps", title: "Thao tác trong trình duyệt", body: "Claude chọn profile nào, mở trang nào, bấm vào đâu, kèm ảnh chụp màn hình." },
      ],
      more: "Xem đầy đủ, kể cả những việc vẫn phải làm trên máy tính: [điều khiển Claude Code từ điện thoại](page:phone).",
    },
    {
      type: "showcase",
      title: "Claude làm việc trong Chrome bạn vẫn dùng",
      body: "Nhờ Claude kiểm tra một trang, bấm qua các bước hay điền biểu mẫu. Claude dùng profile Chrome bạn chọn, với các trang bạn đã đăng nhập sẵn.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "Không phải đăng nhập lại", body: "Tiện ích không có tài khoản riêng. Trang nào đang đăng nhập thì vẫn giữ nguyên." },
        { icon: "laptop", title: "Chỉ trên máy tính này", body: "Tiện ích chỉ nói chuyện với Afar trên cùng máy, không qua dịch vụ đám mây." },
        { icon: "tabs", title: "Nhóm tab riêng", body: "Claude không di chuyển tab của bạn. Khi bạn gõ vào tab Claude đang dùng, Claude chờ đến khi bạn giao lại." },
        { icon: "password", title: "Mật khẩu do bạn nhập", body: "Claude được dặn để mật khẩu, mã dùng một lần và số thẻ cho bạn tự điền." },
      ],
      more: "Cách cài, giới hạn và điểm khác với tiện ích của Anthropic: [Afar và Claude in Chrome](page:chrome).",
    },
    {
      type: "feature",
      title: "Tài khoản công việc và cá nhân, cùng một máy",
      body: [
        "Giữ nhiều tài khoản Claude Code trên một máy tính, mỗi tài khoản có thư mục và đăng nhập riêng. Chọn tài khoản khi mở phiên, hoặc tiếp tục một cuộc trò chuyện bằng tài khoản kia.",
        "Cách dùng: [nhiều tài khoản Claude Code](page:accounts).",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "Máy chủ ở giữa không đọc được phiên của bạn",
      body: "Điện thoại và máy tính đều kết nối ra ngoài tới một relay, nên không phải mở cổng hay dùng VPN. Tin nhắn được mã hóa ở một đầu và chỉ giải mã ở đầu kia.",
      phone: { title: "Điện thoại của bạn", body: "Ghép một lần bằng mã QR và mã 6 số. Gỡ khỏi máy tính lúc nào cũng được." },
      relay: { title: "Relay", body: "Thấy địa chỉ IP, thời điểm, kích thước tin nhắn và điện thoại nào nói chuyện với máy tính nào. Không thấy prompt, kết quả, tên file hay tên phiên." },
      computer: { title: "Máy tính của bạn", body: "Claude Code chạy như trước. Afar không bao giờ đọc, gửi hay chuyển tiếp token hoặc API key Claude của bạn." },
      after: "Relay có thể là của riêng bạn: chạy trên chính máy tính qua Tailscale Funnel (khuyên dùng), trên tài khoản Cloudflare miễn phí hoặc trên máy chủ của bạn. Relay dùng chung của Afar còn thử nghiệm, chỉ hợp để thử nhanh. [So sánh các relay](https://github.com/nk-batman21/afar/blob/main/docs/vi/relays.md).",
    },
    { type: "guides", title: "Bạn đang cần gì?" },
    {
      type: "faq",
      items: [
        { docs: "Afar tốn bao nhiêu tiền?" },
        { docs: "Có cần tài khoản không?" },
        { docs: "Afar hỗ trợ những phiên bản Claude Code nào?" },
        { docs: "Có thể để máy tính chạy nhiều ngày và chỉ dùng điện thoại không?" },
        { docs: "Có phải học các lệnh của Afar không?" },
        { docs: "Afar được kiểm thử những gì, và ở đâu?" },
      ],
    },
  ],
};
