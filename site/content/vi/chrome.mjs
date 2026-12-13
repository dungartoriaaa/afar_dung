// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/vi";

export default {
  path: "/vi/thay-the-claude-in-chrome/",
  updated: "2026-12-14",
  title: "Công cụ thay thế Claude in Chrome cho Claude Code | Afar",
  description: "Cho Claude Code dùng profile Chrome của bạn, tiện ích không cần tài khoản. So sánh Afar với Claude in Chrome: đăng nhập, cách cài, trình duyệt, quyền.",
  sections: [
    {
      type: "hero",
      title: "Một cách thay Claude in Chrome cho Claude Code",
      lead: "Claude Code làm việc trong profile Chrome bạn chỉ định, với các trang đã đăng nhập sẵn. Tiện ích không cần tài khoản.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "So từng điểm",
      body: "Thông tin về Claude in Chrome lấy từ tài liệu Claude Code, đọc ngày 14/12/2026, có kèm liên kết tới nguồn. Sản phẩm có thể thay đổi, nên trang được liên kết mới là thông tin mới nhất.",
      head: ["Câu hỏi", "Afar", "Claude in Chrome"],
      rows: [
        ["Cần những gì?", "Claude Code 2.1.328 trở lên, trong terminal hoặc Claude Desktop, dùng cách đăng nhập sẵn có.", `Gói trả phí trực tiếp của Anthropic và \`/login\`. Nếu dùng API key, Claude Code [không bật tính năng này](${DOCS}#prerequisites).`],
        ["Tiện ích có tài khoản không?", "Không.", `Có, phải cùng tài khoản claude.ai và [tổ chức](${DOCS}#extension-signed-in-to-a-different-organization) với Claude Code.`],
        ["Claude kết nối với trình duyệt ra sao?", "Chỉ trên cùng máy tính: tiện ích nói chuyện với helper của Afar ở đó.", `Claude Code phải truy cập được [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages).`],
        ["Lấy tiện ích ở đâu?", "Tự nạp một lần cho mỗi profile bằng chế độ dành cho nhà phát triển của Chrome. Sau đó Afar tự cập nhật.", `Từ Chrome Web Store, có [hướng dẫn từng bước](${DOCS}#install-the-extension-when-claude-asks).`],
        ["Chạy trên trình duyệt nào?", "Đã kiểm thử trên Google Chrome. Helper cũng đăng ký với Edge và Brave nhưng chưa kiểm thử ở đó.", `Chrome và Edge. Nó [cũng kết nối](${DOCS}#prerequisites) được với Brave, Arc, Vivaldi và Opera.`],
        ["Có nhiều profile thì sao?", "Nói tên profile (\"dùng profile Work của tôi\") và nó thành mặc định. Một phiên dùng được tab ở mọi profile đang kết nối.", `Khi có nhiều trình duyệt kết nối, [bạn chọn một](${DOCS}#get-started-in-the-cli). Đổi bằng \`/chrome\`.`],
        ["Có dùng các trang đã đăng nhập không?", "Có, đúng như trong profile đó.", `Có, nó [dùng chung trạng thái đăng nhập](${DOCS}) của trình duyệt.`],
        ["Tab của Claude nằm ở đâu?", "Trong nhóm tab riêng của từng phiên. Bạn cũng có thể giao một tab đang mở.", `Trong [một nhóm tab](${DOCS}) gắn với phiên.`],
        ["Có hỏi trước không?", "Mặc định Claude tự quyết định. Chế độ cẩn thận, bật theo từng profile, hỏi trước khi vào trang mới và trước cú bấm gửi, xóa hay thanh toán.", `Bạn duyệt trang web [khi Claude Code hỏi](${DOCS}#manage-site-permissions), và có thể cho phép trang đó trong cả phiên.`],
        ["Ai nhập mật khẩu?", "Bạn. Claude được dặn để mật khẩu, mã dùng một lần và số thẻ cho bạn tự điền. Trong Chế độ cẩn thận, chính Afar cũng chặn các trường này.", `Bạn. Claude [tạm dừng](${DOCS}) ở trang đăng nhập hoặc CAPTCHA và nhờ bạn xử lý.`],
        ["Còn gì khác?", "Mọi thao tác và ảnh chụp cũng hiện trên điện thoại đã ghép.", `[Quay GIF](${DOCS}#record-a-demo-gif), cùng [phím tắt và tác vụ hẹn giờ](${DOCS}#extension-signed-in-to-a-different-organization) lưu trong tiện ích.`],
      ],
    },
    {
      type: "verdict",
      title: "Nên dùng cái nào",
      sides: [
        {
          title: "Dùng Claude in Chrome khi",
          items: [
            `bạn có gói Claude và muốn cài từ [Chrome Web Store](${DOCS}#prerequisites)`,
            `bạn muốn [được hỏi ở mỗi trang web mới](${DOCS}#manage-site-permissions) mà không phải bật gì thêm`,
            `bạn dùng [Arc, Vivaldi hoặc Opera](${DOCS}#prerequisites)`,
            `bạn cần [quay GIF](${DOCS}#record-a-demo-gif) hoặc tác vụ hẹn giờ của tiện ích`,
          ],
        },
        {
          title: "Dùng Afar khi",
          items: [
            `Claude Code chạy bằng API key, trường hợp Claude in Chrome [không hỗ trợ](${DOCS}#prerequisites)`,
            "bạn không muốn đăng nhập thêm trong trình duyệt",
            "bạn tách profile công việc và cá nhân, và muốn chỉ định Claude dùng profile nào",
            "bạn muốn theo dõi thao tác trong trình duyệt từ điện thoại",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Kết nối một profile Chrome",
      body: "Cài Afar trước ([hai lệnh](#install)). Sau đó làm một lần cho mỗi profile:",
      steps: [
        "Nhờ Claude \"kết nối Chrome của tôi\" hoặc gõ `/afar chrome connect`. Afar tải helper, đối chiếu mã SHA-256 đã ghim và cho biết thư mục chứa tiện ích.",
        "Trong profile muốn cho Claude dùng, mở `chrome://extensions` rồi bật **Chế độ dành cho nhà phát triển**.",
        "Bấm **Tải tiện ích đã giải nén** rồi chọn thư mục đó.",
        "Thử một yêu cầu: \"mở example.com và đọc tiêu đề trang\" hoặc \"vì sao tab localhost:3000 của tôi lại trắng?\".",
      ],
      after: `Console, mạng và script của trang cần Toàn quyền DevTools, một công tắc trong cửa sổ tiện ích mà bạn có thể tắt. Phần còn lại ở [hướng dẫn Chrome](${GUIDE}/chrome.md).`,
    },
    {
      type: "feature",
      title: "Bạn thấy Claude làm gì và dừng được ngay",
      body: "Cửa sổ tiện ích liệt kê nhóm tab của Claude theo từng phiên và có một nút dừng Claude trong trình duyệt này. Trên tab bạn tự mở, chọn phiên rồi bấm một lần để giao tab.",
      list: [
        "Claude chỉ đóng tab của bạn khi bạn yêu cầu, và không bao giờ di chuyển chúng.",
        "Khi bạn gõ vào tab Claude đang dùng, Claude chờ đến khi bạn giao lại.",
        "Quy tắc từ chối trong cài đặt Claude Code cũng áp dụng cho công cụ trình duyệt của Afar.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "Có cách nào thay Claude in Chrome mà không phải đăng nhập thêm không?" },
        { docs: "Làm sao cho Claude Code dùng Chrome mà mình đã đăng nhập?" },
        { docs: "Làm sao chọn profile Chrome cho Claude dùng?" },
        { docs: "Nhiều phiên Claude có dùng Chrome cùng lúc mà không lẫn tab không?" },
        { docs: "Afar có dùng được với Microsoft Edge hay Brave không?" },
        { q: "Làm sao ngăn Claude thực hiện thao tác rủi ro trong trình duyệt?", a: "Claude được dặn để mật khẩu, mã dùng một lần và số thẻ cho bạn tự điền. Bật **Chế độ cẩn thận** cho profile để chính Afar cũng chặn các trường này, và hỏi trước khi Claude mở trang web mới hoặc nhấn nút thanh toán, gửi hay xóa. Trong cửa sổ bật lên của tiện ích có nút dừng Claude ngay trên trình duyệt đó." },
      ],
    },
    { type: "guides" },
  ],
};
