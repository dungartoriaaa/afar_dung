const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/vi";

export default {
  path: "/vi/dieu-khien-claude-code-tu-dien-thoai/",
  updated: "2026-12-14",
  title: "Điều khiển Claude Code từ điện thoại | Afar",
  description: "Theo dõi phiên Claude Code, duyệt lệnh, trả lời câu hỏi và gửi prompt từ điện thoại. Không cần đăng nhập trên điện thoại, không VPN, mã hóa đầu cuối.",
  sections: [
    {
      type: "hero",
      title: "Điều khiển Claude Code từ điện thoại",
      lead: "Giao việc ở bàn làm việc rồi ra ngoài. Phiên vẫn chạy trên máy tính, bạn trả lời Claude từ điện thoại.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "Thiết lập một lần",
      lead: "Afar là plugin của Claude Code, chạy ngay trong các phiên bạn vẫn mở ở terminal, trong Claude Desktop hay trên máy chủ. Cần Claude Code 2.1.287 trở lên.",
    },
    {
      type: "facts",
      title: "Những gì làm được từ điện thoại",
      items: [
        { title: "Theo dõi", body: "Các phiên trên từng máy tính đã ghép, câu trả lời đang hiện dần, từng bước gọi tool, diff, checklist, agent chạy nền và file đã đổi." },
        { title: "Quyết định", body: "Cho phép hoặc từ chối một lệnh, trả lời câu hỏi của Claude, duyệt kế hoạch. Trả lời ở đâu trước, điện thoại hay máy tính, thì câu đó có hiệu lực." },
        { title: "Gửi prompt", body: "Tin nhắn, ảnh, file đến 25 MB và lệnh gạch chéo. Nút dừng kết thúc lượt, giống phím Esc trong terminal. Bạn cũng có thể nói thay vì gõ: chính máy tính của bạn chuyển lời nói thành chữ, không qua dịch vụ giọng nói nào." },
        { title: "Mở phiên", body: "Phiên mới trong bất kỳ dự án nào, ở terminal hoặc Claude Desktop. Phiên Claude Desktop đang ngủ sẽ thức dậy khi bạn nhắn." },
        { title: "Tùy chỉnh", body: "Đổi model và mức suy luận, chuyển sang chế độ lập kế hoạch, xem context đã dùng và từng hạn mức của gói kèm ngày đặt lại." },
        { title: "Nhận thông báo", body: "Điện thoại báo khi Claude cần bạn hoặc đã làm xong, và im lặng khi bạn đang ngồi máy tính." },
      ],
    },
    {
      type: "feature",
      title: "Duyệt lệnh mà không phải quay lại bàn",
      body: [
        "Khi Claude Code xin quyền, điện thoại hiện đúng yêu cầu đó với các lựa chọn của Claude Code, kể cả \"don't ask again\" khi Claude Code đề xuất một quy tắc.",
        "Lựa chọn lưu quy tắc lâu dài phải nhấn giữ một chút, nên lỡ chạm cũng không sao. Khi có lỗi, hết thời gian chờ hay mất mạng, không yêu cầu nào tự được duyệt: lời nhắc vẫn nằm trên máy tính.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "Khi bạn rời máy tính",
      list: [
        "**Đã đóng hết cửa sổ.** Gõ `/afar keep-on`, điện thoại vẫn kết nối được dù không còn cửa sổ Claude Code nào mở. Gõ `/afar keep-off` để tắt.",
        "**Máy tính ngủ.** Claude Code tạm dừng theo. Những gì bạn gửi lúc đó được giữ ở dạng mã hóa và tới nơi khi máy thức dậy. Nếu việc chạy lâu, hãy để máy tính thức.",
        "**Điện thoại mất mạng.** Điện thoại tự kết nối lại và tải phần còn thiếu. Phần lớn tin nhắn được giữ tối đa một ngày, yêu cầu chờ quyết định tối đa một tuần.",
        "**Mất điện thoại.** Gỡ nó trong bảng `/afar` trên máy tính. Nếu đã bật khóa app, Afar đòi Face ID, vân tay hoặc mật mã sau 5 phút rời app.",
      ],
    },
    {
      type: "prose",
      title: "Những việc vẫn làm trên máy tính",
      body: "Afar chỉ dùng những gì Claude Code và Claude Desktop cho phép plugin làm, nên có vài việc cần bàn phím:",
      list: [
        "Với phiên đang chạy trong terminal, điện thoại chỉ chuyển được sang chế độ lập kế hoạch. Phiên Claude Desktop nhận mọi chế độ Desktop có (Claude Code 2.1.335 trở lên), và chế độ ít hỏi quyền hơn phải duyệt thêm trên máy tính.",
        "Cài đặt, plugin, máy chủ MCP và `/login` chỉ thay đổi trên máy tính.",
        "Các lệnh mở bảng trong terminal như `/usage` và `/stats` không có trên điện thoại. Điện thoại có bảng mức sử dụng riêng.",
      ],
      after: `Mọi màn hình và giới hạn đều có trong [hướng dẫn app điện thoại](${GUIDE}/phone-app.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Làm sao nhận thông báo khi Claude Code cần mình trả lời hoặc đã làm xong?" },
        { docs: "Có thể điều khiển phiên Claude Code trong Claude Desktop bằng điện thoại không?" },
        { docs: "Afar có yêu cầu gói Claude cụ thể không? Dùng API key có được không?" },
        { docs: "Có thể mở phiên mới, gửi ảnh hoặc dùng lệnh slash trên điện thoại không?" },
        { docs: "Claude bị treo thì làm sao dừng từ điện thoại?" },
        { docs: "Dùng Afar có cần VPN, mở cổng hay thuê máy chủ riêng không?" },
      ],
    },
    { type: "guides" },
  ],
};
