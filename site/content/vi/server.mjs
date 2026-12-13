const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/vi";

export default {
  path: "/vi/claude-code-tren-may-chu/",
  updated: "2026-12-14",
  title: "Dùng Claude Code trên máy chủ từ điện thoại | Afar",
  description: "Chạy Claude Code trên máy chủ Linux qua SSH và điều khiển từ điện thoại hoặc trình duyệt. Đóng SSH, phiên vẫn chạy. Không cần VPN, không mở cổng.",
  sections: [
    {
      type: "hero",
      title: "Dùng Claude Code trên máy chủ từ điện thoại",
      lead: "Chạy Claude Code trên máy chủ, đóng SSH, rồi tiếp tục điều khiển phiên từ điện thoại hoặc bất kỳ trình duyệt nào.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "Dùng để làm gì",
      body: [
        "Việc chạy lâu nên đặt trên máy luôn bật. Nhưng một lời nhắc xin quyền trong cửa sổ SSH sẽ làm công việc đứng lại cho đến khi có người quay về cửa sổ đó.",
        "Khi máy chủ có Afar, lời nhắc đến thẳng điện thoại. Laptop gập lại thì phiên vẫn chạy, còn bạn đọc, trả lời và gửi prompt tiếp theo ở bất cứ đâu.",
        "Máy chủ chỉ kết nối ra ngoài, nên nằm sau NAT vẫn dùng được, không phải mở cổng hay dùng VPN.",
      ],
    },
    {
      type: "install",
      title: "Cách nhanh: SSH và tmux",
      lead: "Đăng nhập máy chủ rồi cài Afar ở đó. Máy chủ cần Claude Code 2.1.287 trở lên và `tmux` để phiên vẫn chạy sau khi đóng cửa sổ SSH.",
      steps: [
        { title: "Mở Claude Code trong `tmux`", body: "Chạy `tmux new -s afar` rồi `claude`. Muốn quay lại, chạy `tmux attach -t afar`." },
        { title: "Gõ `/afar`", body: "Quét mã QR hiện trong terminal rồi gõ mã 6 số. Nếu dùng trình duyệt, `/afar pair link` in ra một liên kết dùng một lần." },
        { title: "Đóng cửa sổ SSH", body: "Phiên vẫn chạy trên máy chủ và bạn vẫn điều khiển được từ điện thoại." },
      ],
      note: "Mỗi người đăng nhập trên máy chủ bằng tài khoản Claude của chính mình. Afar không xem, lưu hay chuyển tiếp thông tin đăng nhập đó.",
    },
    {
      type: "prose",
      title: "Máy chủ luôn sẵn sàng",
      body: "Nếu chỉ dùng máy chủ từ trình duyệt hoặc điện thoại và cần Claude Code chạy tiếp sau khi đăng xuất hay khởi động lại, có sẵn script cài đặt cho Ubuntu 22.04, Ubuntu 24.04 và Debian 12. Chạy bằng tài khoản của người sẽ dùng máy chủ, không dùng root:",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "Script cài `curl`, `tmux`, Claude Code và plugin Afar nếu còn thiếu.",
        "Script giữ một Claude Code chạy nền dưới dạng dịch vụ systemd của người dùng, tự bật khi máy khởi động.",
        "Script in một liên kết ghép, dùng một lần trong vòng 10 phút.",
      ],
      after: `Có thể chạy lại an toàn: lần sau script chỉ bổ sung phần còn thiếu. Cách dùng cho nhiều máy chủ, relay của nhóm và cài từ mã nguồn có trong [hướng dẫn máy chủ](${GUIDE}/server.md).`,
    },
    {
      type: "facts",
      title: "Những cách khác, và khi nào chúng hợp hơn",
      body: "Claude Code có sẵn vài cách làm việc với máy ở xa, không cần plugin.",
      items: [
        { title: "Claude Desktop qua SSH", body: `Claude Desktop có thể [chạy phiên trên máy ở xa](${DOCS}/desktop#ssh-sessions) với giao diện của app. Hợp khi bạn làm việc trên máy tính đã cài Claude Desktop.` },
        { title: "Remote Control trên máy chủ", body: `Mở \`claude\` [trong tmux hoặc screen](${DOCS}/remote-control#limitations) rồi mở phiên đó trong app Claude. Hợp khi bạn có gói Claude. Chi tiết ở [trang so sánh](page:remote-control).` },
        { title: "Phiên trên đám mây", body: `Claude Code cũng có thể [chạy trên đám mây](${DOCS}/claude-code-on-the-web). Hợp khi repo nằm trên GitHub và công việc không cần gì từ máy chủ của bạn.` },
        { title: "Afar", body: "Hợp khi bạn muốn dùng điện thoại hoặc bất kỳ trình duyệt nào làm màn hình, không cài app, và relay có thể là của riêng bạn." },
      ],
    },
    {
      type: "prose",
      title: "Dùng cho cả nhóm",
      body: "Một nhóm có thể cho các máy chủ dùng chung một relay của nhóm, trên tên miền riêng hoặc trong mạng nội bộ. Mỗi người vẫn có tài khoản máy chủ và đăng nhập Claude của riêng mình.",
      list: [
        "Khóa truy cập quyết định máy tính nào được dùng relay. Điện thoại không cần khóa này.",
        "Relay chỉ chuyển tin nhắn đã mã hóa, không đọc được phiên của ai.",
        "Trong mạng nội bộ có thể dùng http thường, nhưng thông báo, thêm vào Màn hình chính và khóa bằng Face ID hay vân tay cần https.",
      ],
      after: `Bắt đầu từ [tự chạy relay trên máy chủ](${GUIDE}/self-hosted-relay.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Có thể dùng Claude Code trên máy chủ không có màn hình qua SSH bằng điện thoại không?" },
        { docs: "Dùng Afar có cần VPN, mở cổng hay thuê máy chủ riêng không?" },
        { q: "Máy chủ không có systemd thì có dùng được không?", a: "Được. Khi đó script tự chạy Claude Code dưới nền và thêm một dòng `@reboot` vào crontab của người dùng. Script chỉ cài gói bằng apt, nên với bản Linux khác hãy cài `curl` và `tmux` trước." },
        { q: "Lỡ người khác mở liên kết ghép thì sao?", a: "Ai mở trước sẽ ghép được một trình duyệt có thể dùng Claude Code trên máy chủ đó, nên chỉ gửi liên kết qua tin nhắn riêng. Liên kết dùng một lần, trong 10 phút. Mỗi lần ghép bằng liên kết đều được ghi vào nhật ký trên máy chủ và báo cho các thiết bị đã ghép. Bạn có thể gỡ thiết bị bất cứ lúc nào." },
        { docs: "Điện thoại mất mạng thì phiên Claude Code có bị mất không?" },
      ],
    },
    { type: "guides" },
  ],
};
