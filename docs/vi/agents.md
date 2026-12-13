# Cài đặt Afar bằng agent AI

<sub>[English](../agents.md) · **Tiếng Việt** · [简体中文](../zh-CN/agents.md) · [日本語](../ja/agents.md) · [한국어](../ko/agents.md) · [Español](../es/agents.md) · [Português (Brasil)](../pt-BR/agents.md) · [Deutsch](../de/agents.md) · [Français](../fr/agents.md)</sub>

Bạn có thể nhờ Claude thiết lập Afar bằng lời thường. Claude Code cài plugin rồi dùng các công cụ của Afar cho những bước tiếp theo sau khi plugin được nạp. Codex, Cursor hoặc agent nào chạy được lệnh shell cũng có thể cài plugin. Agent sẽ cho biết lúc nào bạn cần tự thao tác, chẳng hạn khởi động lại Claude Code, quét mã QR bằng điện thoại, trả lời trên máy tính, đăng nhập Cloudflare hoặc nạp tiện ích bằng chế độ dành cho nhà phát triển trong Chrome.

Bạn cần Claude Code 2.1.287 trở lên. Các công cụ thiết lập (`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect`, `afar_dashboard`) dùng được với Claude Code 2.1.328 trở lên, trong terminal và Claude Desktop. Với bản cũ hơn, bạn vẫn làm được từng bước bằng cách gõ lệnh `/afar` tương ứng.

## 1. Cài đặt

Dán đoạn sau vào Claude Code, Codex, Cursor hoặc agent khác có thể chạy lệnh trên máy tính này:

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

Nếu muốn tự cài, hãy chạy các lệnh sau.

**Windows (PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Nếu PowerShell không nhận lệnh `claude`, có thể Claude Code chưa được cài cho terminal hoặc thư mục của nó chưa có trong PATH. Một số bản cài Claude Desktop không cung cấp lệnh `claude`. Khi đó, gõ `/plugin install afar --marketplace nk-batman21/afar` trong một phiên Claude Code.

**macOS và Linux (Terminal)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Nếu dùng máy chủ qua SSH, sau khi cài hãy chạy Claude Code bên trong `tmux` hoặc `screen` để phiên tiếp tục chạy khi đóng cửa sổ SSH.

## 2. Sau khi cài

Khởi động lại Claude Code trong terminal hoặc thẻ Code của Claude Desktop. Afar được nạp khi phiên bắt đầu. Bạn có thể nhờ Claude hoặc tự gõ lệnh trong bảng sau.

| Việc cần làm | Nhờ Claude | Hoặc gõ lệnh | Phần bạn tự làm |
| --- | --- | --- | --- |
| Ghép điện thoại | “Ghép điện thoại của tôi.” Claude gọi `afar_pair_phone` để mở bảng Afar có mã QR. Nếu máy chưa từng ghép điện thoại, bảng hỏi bạn muốn kết nối bằng cách nào. Claude để bạn chọn. | `/afar` | Lần đầu, chọn cách kết nối. Nhấn Enter để dùng phương án được khuyên dùng. Quét mã QR bằng camera điện thoại hoặc chạm **Quét mã** trong app Afar, rồi nhập mã 6 số điện thoại hiển thị vào bảng trên máy tính. Claude không thấy mã này. |
| Kiểm tra trạng thái | “Afar có hoạt động không?” Claude gọi `afar_status` để kiểm tra điện thoại, chế độ giữ kết nối khi đóng cửa sổ, relay, Chrome và các mục chưa thiết lập. | `/afar status` | Không cần thao tác. |
| Tìm nguyên nhân lỗi | “Điện thoại của tôi không nhận được thông báo.” Claude gọi `afar_doctor`. Mỗi thành phần có một dòng báo hoạt động bình thường hoặc nêu lỗi và cách sửa, kể cả Remote Control hoặc phiên SSH đang chạy ngoài tmux. Kết quả không chứa thông tin bí mật, có thể dán vào issue. | `/afar doctor` | Không cần thao tác. |
| Giữ máy tính kết nối được sau khi đóng hết phiên | “Giữ máy tính kết nối được khi tôi đi vắng.” Claude gọi `afar_keep_on`. | `/afar keep-on` | Xác nhận trên máy tính, cắm nguồn và giữ máy thức. Afar không ngăn máy ngủ. Để gỡ, yêu cầu “tắt chế độ đó” (`afar_keep_off`, `/afar keep-off`). |
| Quản lý Afar trong trình duyệt | “Mở bảng điều khiển Afar.” Claude gọi `afar_dashboard`. | `/afar dashboard` | Trang cục bộ chỉ truy cập qua 127.0.0.1 sẽ mở trong trình duyệt mặc định bằng liên kết dùng một lần trong vòng một phút. Mọi thay đổi, kể cả ghép điện thoại, đều cần bạn xác nhận trên trang. Bạn có thể thiết lập relay như trong bảng Afar (đăng nhập Tailscale bằng liên kết hoặc QR), chuyển phiên từ tài khoản khác, xem tùy chọn DevTools của từng profile Chrome và các dòng nhật ký Afar gần đây của phiên. Bảng điều khiển dừng khi gõ `/afar dashboard stop`, đóng trang hoặc không hoạt động 15 phút. Claude chỉ đọc được kết quả “opened”. Công cụ trình duyệt của Claude từ chối truy cập trang này. |
| Cho Claude dùng Chrome | “Kết nối Chrome của tôi.” Claude gọi `browser_connect`. | `/afar chrome connect` | Yêu cầu của bạn đã là xác nhận. Trong profile Chrome cần dùng, mở `chrome://extensions`, bật chế độ dành cho nhà phát triển, chọn **Tải tiện ích đã giải nén** rồi chọn thư mục Afar chỉ ra để thêm Afar Browser Link. |
| Chạy relay riêng | “Thiết lập relay Afar riêng cho tôi.” | `/afar relay` | Với Cloudflare, đăng nhập tài khoản trong trình duyệt. Với máy chủ riêng, chạy một lệnh thiết lập trên máy chủ đó. Xem [Relay](relays.md) và [hướng dẫn triển khai](deploy.md#relay-riêng). |
| Không có máy chủ riêng | Làm theo [hướng dẫn](no-server.md) để chạy relay ngay trên máy tính này và cho phép truy cập qua Tailscale Funnel. | | |
| Không có máy chủ riêng và chưa cài Tailscale | “Cho tôi dùng Afar mà không cần máy chủ.” Claude gọi `net_setup`. Relay chạy trên máy tính này và nút Tailscale tích hợp trong Afar đưa relay ra ngoài mạng. Dùng `net_status` để theo dõi. | `/afar relay` rồi chọn **On this computer, no server** | Xác nhận khi Afar hỏi, đăng nhập Tailscale một lần trong trình duyệt (bảng hiển thị liên kết và mã QR), rồi cho phép HTTPS và Funnel nếu Tailscale yêu cầu. Xem [cách dùng Tailscale tích hợp](../dev/no-server-embedded.md). |

Một số prompt có thể dán vào Claude Code sau khi khởi động lại:

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## Cách công cụ hỏi ý kiến bạn

- `afar_keep_on` và `afar_keep_off` dùng hộp thoại của Claude Code trên máy tính để hỏi trước khi thêm hoặc gỡ bất cứ thứ gì. Điện thoại không thể trả lời các câu hỏi đó. `browser_connect` không hỏi lại khi Claude gọi theo yêu cầu dùng Chrome của bạn. Trước khi chạy, công cụ vẫn kiểm tra mã SHA-256 của helper với giá trị đã ghim. `afar_status` và `afar_doctor` chỉ đọc dữ liệu.
- Sau khi kết nối Chrome, Claude có thể dùng `browser_act` cho một thao tác, `browser_fill` để điền nhiều trường văn bản trong một biểu mẫu mà không gửi đi, `browser_upload` để đính kèm file từ máy tính vào trường tải file của trang và `browser_batch` để chạy lần lượt tối đa 10 thao tác `browser_act`. Claude được hướng dẫn tránh điền mật khẩu, mã dùng một lần hoặc số thẻ. Trong Chế độ cẩn thận, Afar tự chặn những trường này. Công cụ tải file không bao giờ gửi file chứa bí mật như `.env` hoặc khóa. Một chuỗi thao tác sẽ dừng ở lỗi đầu tiên hoặc ngay sau bước cần bạn quyết định. Theo mặc định, Afar không hỏi thêm. Claude tự quyết định và hỏi trong cuộc trò chuyện trước hành động không thể hoàn tác mà bạn chưa yêu cầu, chẳng hạn gửi, thanh toán hay xóa. Khi bật Chế độ cẩn thận cho profile ([Chrome](chrome.md)), chính Afar hỏi bạn trên máy tính hoặc điện thoại đã ghép trước khi mở trang web mới, trước thao tác có vẻ sẽ mua hàng, thanh toán, gửi, đăng, xóa, gửi biểu mẫu hoặc thay đổi tài khoản. Afar cũng hỏi trước khi tải file lên (nêu rõ tên file), rồi hỏi lại khi trang thực sự gửi biểu mẫu, thanh toán, tải lên hoặc tải xuống. Claude không hỏi thêm trong cuộc trò chuyện cho cùng bước đó. Nếu bạn từ chối, Claude không thử cách khác.
- Việc ghép luôn cần điện thoại của bạn. Claude chỉ biết mã QR đã hiện chưa, không thấy liên kết bên trong hay mã xác nhận.
- Quy tắc cấp quyền của Claude Code vẫn áp dụng. Chẳng hạn, quy tắc từ chối `mcp__afar__afar_keep_on` sẽ chặn công cụ đó.
- Khi không có ai để trả lời (như `claude -p` hoặc ứng dụng điều khiển Claude Code qua SDK), công cụ cần xác nhận sẽ từ chối và cho biết bạn có thể tự gõ lệnh nào. `afar_status` và `afar_doctor` vẫn trả lời.

## Nếu agent không nạp Afar

Codex, Cursor và các agent chạy shell có thể thực hiện phần cài đặt trên và kiểm tra bằng `claude plugin list`. Các công cụ Afar chỉ hoạt động bên trong phiên Claude Code. Để làm tiếp, hãy mở Claude Code trên máy tính bằng terminal hoặc Claude Desktop, rồi nhờ Claude trong phiên đó hoặc gõ lệnh ở bảng trên. Chạy `claude -p "pair my phone"` không ghép được thiết bị vì không có ai quét mã.
