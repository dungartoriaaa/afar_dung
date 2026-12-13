# Tài liệu Afar

<sub>[English](../README.md) · **Tiếng Việt** · [简体中文](../zh-CN/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [Français](../fr/README.md)</sub>

Nếu mới dùng Afar, hãy đọc [Bắt đầu](getting-started.md). Các hướng dẫn dưới đây giúp bạn tra cứu khi cần.

## Hướng dẫn sử dụng

| Hướng dẫn | Khi nào cần đọc |
| --- | --- |
| [Bắt đầu](getting-started.md) | Cài Afar, ghép điện thoại hoặc trình duyệt đầu tiên, gỡ cài đặt |
| [App trên điện thoại](phone-app.md) | Tìm hiểu từng màn hình, từ danh sách phiên, duyệt yêu cầu, gửi prompt và file đến mở phiên mới và dùng giao diện máy tính |
| [Relay](relays.md) | Chọn cách điện thoại kết nối với máy tính, đổi relay và tìm hiểu các giới hạn |
| [Chạy relay ngay trên máy tính bằng Tailscale Funnel](no-server.md) | Chạy relay theo cách được khuyên dùng mà không cần máy chủ |
| [Tự chạy relay](self-hosted-relay.md) | Chạy `afar-core relay serve` trên máy chủ Linux theo từng bước |
| [Chạy relay riêng trên Cloudflare hoặc Docker](deploy.md#relay-riêng) | Triển khai relay trên tài khoản Cloudflare của bạn hoặc chạy image Docker |
| [Trong mạng nội bộ công ty](private-network.md) | Dùng relay tại địa chỉ riêng qua http |
| [Kết nối trực tiếp](direct-link.md) | Tìm hiểu khi nào điện thoại kết nối thẳng với máy tính và cách tắt tính năng này |
| [Chrome](chrome.md) | Cho Claude làm việc trong các profile Chrome của bạn |
| [Tài khoản](accounts.md) | Dùng nhiều tài khoản Claude Code và chuyển phiên giữa các tài khoản |
| [Máy chủ qua SSH](server.md) | Chạy Claude Code trên máy chủ Linux không có giao diện đồ họa và dùng từ điện thoại hoặc trình duyệt |
| [Cài đặt bằng agent AI](agents.md) | Nhờ Claude, Codex hoặc agent khác cài đặt và thiết lập Afar |
| [Cập nhật](updating.md) | Cài phiên bản mới và tìm hiểu những dữ liệu được giữ lại |
| [Câu hỏi thường gặp](faq.md) | Cách duyệt yêu cầu và nhận thông báo trên điện thoại, giữ phiên chạy khi rời máy, chọn profile Chrome và dùng nhiều tài khoản |
| [Xử lý sự cố](troubleshooting.md) | Khắc phục các lỗi thường gặp |
| [Quyền riêng tư và bảo mật](privacy-security.md) | Xem dữ liệu nào được mã hóa, relay thấy gì và điện thoại đã ghép có thể làm gì |

Để báo lỗ hổng, xem [SECURITY.md](../../SECURITY.md). Chính sách quyền riêng tư nằm trong [PRIVACY.md](../../PRIVACY.md).

## Dành cho lập trình viên

Các tài liệu trong thư mục `dev/` được viết bằng tiếng Anh.

| Trang | Nội dung |
| --- | --- |
| [Tổng quan cho lập trình viên](../dev/README.md) | Cấu trúc kho mã và nơi bắt đầu |
| [Kiến trúc](../dev/architecture.md) | Mod, helper, relay, app điện thoại, luồng truyền dữ liệu và mô hình mối đe dọa |
| [Giao thức](../dev/architecture.md#protocol) | Phòng, hộp thư, cấu trúc gói tin và các loại tin nhắn. Mã nguồn nằm trong [`packages/protocol`](../../packages/protocol/README.md) |
| [Các đường kết nối qua relay](../dev/relay-paths.md) | Kết nối với một máy tính qua nhiều relay |
| [Kết nối Chrome](../dev/chrome-link.md) | Giao thức giữa helper và tiện ích trình duyệt |
| [Môi trường và tài khoản](../dev/environments.md) | Dùng nhiều môi trường và tài khoản Claude Code trên một máy tính |
| [Kiểm thử](../dev/testing.md) | Các bộ kiểm thử và cách chạy |
| [Phát hành](../dev/releasing.md) | Phiên bản, bản phát hành helper, tiện ích trình duyệt và triển khai |
| [Triển khai relay dùng chung và app](deploy.md#vận-hành-relay-dùng-chung-và-app-điện-thoại) | Các bước dành cho người bảo trì relay dùng chung và app điện thoại |
