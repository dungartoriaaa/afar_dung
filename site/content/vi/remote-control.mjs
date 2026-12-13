// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/vi/thay-the-remote-control-claude-code/",
  updated: "2026-12-14",
  title: "Công cụ thay thế Remote Control của Claude Code | Afar",
  description: "So sánh Afar với Remote Control của Claude Code: đăng nhập, ai mở được phiên, máy chủ ở giữa đọc được gì, chế độ quyền và cách cài, kèm nguồn.",
  sections: [
    {
      type: "hero",
      title: "Một cách thay Remote Control của Claude Code",
      lead: "Afar đưa Claude Code lên điện thoại mà không cần đăng nhập Claude trên đó, qua một relay không đọc được tin nhắn của bạn.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "Nên dùng cái nào",
      sides: [
        {
          title: "Dùng Remote Control khi",
          items: [
            `bạn có gói Claude và không muốn thiết lập gì: chỉ cần [một lệnh](${RC}#start-a-remote-control-session) trong Claude Code`,
            `bạn muốn dùng app của chính Anthropic, tải từ [App Store hoặc Google Play](${DOCS}/mobile#get-the-app)`,
            `bạn làm việc trong [tiện ích VS Code](${RC}#start-a-remote-control-session)`,
            `bạn muốn chuyển phiên terminal sang Accept edits hoặc Auto [từ điện thoại](${DOCS}/mobile#limitations)`,
          ],
        },
        {
          title: "Dùng Afar khi",
          items: [
            `Claude Code chạy bằng API key, trường hợp Remote Control [không hỗ trợ](${RC}#requirements)`,
            "bạn không muốn đăng nhập Claude trên điện thoại",
            "bạn muốn máy chủ ở giữa là của mình, và nó không đọc được nội dung",
            "bạn muốn Claude dùng luôn Chrome của mình mà tiện ích không cần tài khoản",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "Khác biệt lớn nhất nằm ở giữa",
      body: "Cả hai đều để Claude Code và file của bạn trên máy tính, và đều gửi tin nhắn qua một máy chủ. Khác nhau ở chỗ máy chủ đó giữ những gì.",
      phone: { title: "Điện thoại của bạn", body: "Ghép với từng máy tính bằng mã QR và mã 6 số. Trên đó không có đăng nhập Claude." },
      relay: { title: "Relay của Afar", body: "Chuyển tiếp tin nhắn đã mã hóa. Khi điện thoại mất mạng, relay giữ tin ở dạng mã hóa: phần lớn tối đa một ngày, yêu cầu chờ quyết định tối đa một tuần." },
      computer: { title: "Máy tính của bạn", body: "Giữ toàn bộ cuộc trò chuyện. Khi bạn cuộn lên, tin cũ được tải từ đây." },
      after: `Nếu chuyển sang Afar vì quyền riêng tư, hãy tắt cả Remote Control, vì nội dung phiên được lưu trong lúc nó kết nối. Cài đặt đó là [\`disableRemoteControl\`](${RC}#connection-and-security).`,
    },
    {
      type: "compare",
      title: "So từng điểm",
      body: "Thông tin về Remote Control lấy từ tài liệu Claude Code, đọc ngày 14/12/2026, có kèm liên kết tới nguồn. Sản phẩm có thể thay đổi, nên trang được liên kết mới là thông tin mới nhất.",
      head: ["Câu hỏi", "Afar", "Remote Control"],
      rows: [
        ["Cần những gì?", "Claude Code 2.1.287 trở lên, dùng cách đăng nhập sẵn có. Afar không đụng tới phần đăng nhập đó.", `Gói Pro, Max, Ultra, Team hoặc Enterprise và đăng nhập claude.ai. Không dùng được với API key, LLM gateway hay nhà cung cấp như Amazon Bedrock. [Yêu cầu](${RC}#requirements)`],
        ["Trên điện thoại làm gì?", "Không đăng nhập. Quét mã QR rồi gõ mã 6 số trên máy tính. Afar chạy trong trình duyệt của điện thoại.", `Mở app Claude hoặc claude.ai/code, [đăng nhập](${DOCS}/mobile#get-the-app) cùng tài khoản và tổ chức với Claude Code.`],
        ["Ai mở được phiên?", "Chỉ những điện thoại và trình duyệt bạn đã ghép với máy tính đó.", `Các thiết bị đăng nhập tài khoản của bạn. [Trusted Devices](${RC}#trusted-devices), mặc định tắt, giới hạn lại ở những thiết bị bạn đã đăng ký.`],
        ["Máy chủ đọc được gì?", "Không đọc được nội dung, vì tin nhắn mã hóa đầu cuối. Relay thấy địa chỉ IP, thời điểm, kích thước và điện thoại nào nói chuyện với máy tính nào.", `Dữ liệu đi qua API của Anthropic bằng TLS. Trong lúc kết nối, nội dung phiên được [lưu trên máy chủ Anthropic](${RC}#connection-and-security).`],
        ["Máy chủ của ai?", "Của bạn: máy tính của bạn qua Tailscale Funnel, tài khoản Cloudflare hoặc máy chủ riêng. Có relay dùng chung để thử nhanh.", `Của Anthropic, bạn [không phải tự chạy gì](${RC}#connection-and-security).`],
        ["Có phải mở cổng không?", "Không. Máy tính chỉ kết nối ra ngoài.", `Không. Máy tính [chỉ kết nối ra ngoài](${RC}#connection-and-security).`],
        ["Phiên chạy ở đâu?", "Trong terminal hoặc Claude Desktop, trên máy tính của bạn hay trên máy chủ qua SSH.", `Trong terminal, Claude Desktop hoặc [VS Code](${RC}#start-a-remote-control-session).`],
        ["Chọn được chế độ nào từ điện thoại?", "Phiên terminal: chế độ lập kế hoạch. Phiên Claude Desktop: mọi chế độ Desktop có, chế độ ít hỏi quyền hơn phải xác nhận trên máy tính.", `Manual, Accept edits, Plan và Auto, [trừ Bypass permissions](${DOCS}/mobile#limitations).`],
        ["Đóng hết cửa sổ thì sao?", "`/afar keep-on` giữ kết nối với máy tính dù không còn cửa sổ Claude Code nào mở.", `Phiên [ngắt kết nối](${RC}#limitations) khi tiến trình \`claude\` dừng, cho đến khi bạn mở lại.`],
        ["Thông báo thế nào?", "Báo khi Claude cần bạn hoặc đã làm xong. iPhone cần app trên Màn hình chính và iOS 16.4.", `App Claude gửi thông báo, với [hai công tắc](${RC}#mobile-push-notifications) trong \`/config\`.`],
        ["Ai làm ra?", "Một dự án mã nguồn mở độc lập, ra bản đầu tiên tháng 12/2026.", `Anthropic. Đây là [một tính năng của Claude Code](${RC}).`],
      ],
    },
    {
      type: "install",
      title: "Dùng thử song song với Remote Control",
      lead: "Afar không thay thế gì trong Claude Code, và bạn có thể dùng cả hai cùng lúc. Cần Claude Code 2.1.287 trở lên.",
    },
    {
      type: "faq",
      items: [
        { docs: "Có cách nào thay Remote Control của Claude Code không?" },
        { docs: "Afar có yêu cầu gói Claude cụ thể không? Dùng API key có được không?" },
        { docs: "Làm sao duyệt yêu cầu cấp quyền của Claude Code trên điện thoại?" },
        { docs: "Điện thoại mất mạng thì phiên Claude Code có bị mất không?" },
        { docs: "Điện thoại có nhận được code của tôi không?" },
        { docs: "Afar được kiểm thử những gì, và ở đâu?" },
      ],
    },
    { type: "guides" },
  ],
};
