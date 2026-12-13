# Chrome

<sub>[English](../chrome.md) · **Tiếng Việt** · [简体中文](../zh-CN/chrome.md) · [日本語](../ja/chrome.md) · [한국어](../ko/chrome.md) · [Español](../es/chrome.md) · [Português (Brasil)](../pt-BR/chrome.md) · [Deutsch](../de/chrome.md) · [Français](../fr/chrome.md)</sub>

Claude Code có thể làm việc ngay trong Chrome trên máy tính của bạn, với profile bạn chọn và các trang bạn đã đăng nhập. Claude có thể đọc tab đang mở, bấm qua các bước, điền biểu mẫu, chụp màn hình hoặc kiểm tra lỗi console và các yêu cầu mạng của trang. Bạn có thể yêu cầu từ máy tính hoặc điện thoại. Từng thao tác và ảnh chụp đều hiện trong phiên.

Tính năng này cần Claude Code 2.1.328 trở lên trong terminal hoặc Claude Desktop.

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="Bên trái là Chrome với hai tab của Claude trong nhóm màu xanh Check pricing. Trang giá đang mở và tiện ích Afar Browser Link báo đã kết nối. Bên phải, cùng phiên Claude Code trong Afar hiển thị profile đã chọn, trang đã mở, lần bấm Yearly và hai ảnh chụp màn hình.">
</picture>

## Những gì bạn sẽ thấy

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="Phiên trên điện thoại cho thấy Claude đã chọn profile Work, mở example.com/pricing, chụp màn hình, bấm Yearly rồi chụp lại."></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="Cửa sổ Afar Browser Link báo Đã kết nối, cho biết tab đang mở thuộc nhóm của Claude, liệt kê các nhóm theo phiên và hiển thị Toàn quyền DevTools, Chế độ cẩn thận cùng nút Dừng Claude trong trình duyệt này."></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="Trong cửa sổ tiện ích của một tab bạn tự mở, chọn phiên Fix checkout flow rồi bấm Cho Claude dùng tab này."></td>
</tr>
<tr>
<td valign="top"><b>Theo dõi từng bước trong phiên.</b> Trên máy tính lẫn điện thoại, bạn thấy profile Claude chọn, từng trang, thao tác bấm, biểu mẫu và ảnh chụp.</td>
<td valign="top"><b>Cửa sổ tiện ích.</b> Xem nhóm tab của từng phiên, bật tắt Toàn quyền DevTools và Chế độ cẩn thận, hoặc dừng Claude trong trình duyệt bằng một nút.</td>
<td valign="top"><b>Giao tab cho Claude.</b> Trên tab đang mở, chọn phiên rồi bấm nút để thêm tab vào nhóm của phiên đó.</td>
</tr>
</table>

## Thiết lập một lần cho mỗi profile Chrome

1. Nhờ Claude “kết nối Chrome của tôi” hoặc gõ `/afar chrome connect`. Yêu cầu của bạn đã là xác nhận. Afar tải helper, kiểm tra mã SHA-256 với giá trị đã ghim rồi cho biết thư mục chứa tiện ích Afar Browser Link:
   - Windows: `%LOCALAPPDATA%\Afar\extension`
   - macOS: `~/Library/Application Support/Afar/extension`
   - Linux: `~/.local/state/afar/extension`
2. Trong profile Chrome bạn muốn Claude dùng, mở `chrome://extensions` rồi bật **Chế độ dành cho nhà phát triển**.
3. Bấm **Tải tiện ích đã giải nén** rồi chọn thư mục trên.
4. Thử yêu cầu “mở example.com và đọc tiêu đề trang” hoặc “vì sao tab localhost:3000 của tôi lại trắng?”.

## Khi Afar cập nhật

Chrome không tự cập nhật tiện ích được nạp qua chế độ dành cho nhà phát triển, nên Afar đảm nhận việc này. Sau khi Afar cập nhật, phiên Claude Code tiếp theo sẽ ghi bản mới vào thư mục hiện tại của tiện ích rồi yêu cầu tiện ích tự nạp lại. Bạn không cần làm gì thêm. Nếu Claude báo phiên bản tiện ích quá cũ để tự nạp lại, hãy mở `chrome://extensions` trong profile đó rồi bấm một lần vào mũi tên nạp lại của **Afar Browser Link**.

## Claude chọn profile nào?

Claude ưu tiên profile bạn nêu tên, chẳng hạn “dùng profile Work của tôi”. Nếu bạn không chỉ định, Claude dùng profile mặc định đã lưu trên máy này. Nếu chưa có mặc định, Claude dùng profile đang kết nối có tab bạn vừa chuyển tới gần đây nhất, sau cùng mới xét profile kết nối gần nhất. Khi có nhiều profile, Claude cho biết nó đã dùng profile nào và cách đổi. Profile bạn nêu tên sẽ làm mặc định cho các phiên sau trên máy tính này. Một phiên có thể dùng tab từ mọi profile đang kết nối, chẳng hạn đọc trong một profile và điền biểu mẫu trong profile khác.

## Những gì bạn kiểm soát

- **Theo mặc định, Claude tự quyết định.** Afar không hỏi thêm. Trước hành động không thể hoàn tác mà bạn chưa yêu cầu, chẳng hạn gửi, thanh toán hoặc xóa, Claude sẽ hỏi bạn.
- **Chế độ cẩn thận** là tùy chọn riêng cho từng profile Chrome. Để bật, gõ `/afar chrome careful on` trên máy tính hoặc dùng bảng điều khiển hay cửa sổ tiện ích. Điện thoại không bật được chế độ này. Khi bật, Afar hỏi trước lúc Claude mở trang web mới và trước thao tác bấm để gửi, xóa hoặc gửi biểu mẫu. Mỗi yêu cầu này có lựa chọn **Luôn cho phép**. Afar luôn hỏi trước khi thanh toán hoặc thay đổi bảo mật tài khoản.
- **Mật khẩu và mã xác thực.** Afar hướng dẫn Claude tránh điền trường mật khẩu, mã dùng một lần và số thẻ. Claude sẽ nêu tên trường để bạn hoặc trình quản lý mật khẩu điền. Trong Chế độ cẩn thận, chính Afar cũng chặn các trường này.
- **Tab của bạn vẫn do bạn quản lý.** Tab của Claude nằm trong nhóm riêng đến khi phiên kết thúc. Claude chỉ đóng tab của bạn khi được yêu cầu và không di chuyển chúng. Nếu bạn gõ vào tab Claude đang dùng, Claude sẽ chờ đến khi bạn giao lại tab qua tiện ích.
- **Công cụ gỡ lỗi** như console, mạng và script của trang cần **Toàn quyền DevTools**. Bạn có thể tắt quyền này trong cửa sổ tiện ích.
- **Quy tắc cấp quyền của bạn vẫn có hiệu lực.** Quy tắc từ chối trong cài đặt Claude Code, chẳng hạn `mcp__afar__browser_eval` trong `permissions.deny`, sẽ chặn công cụ đó. Nếu quy tắc yêu cầu hỏi, yêu cầu sẽ hiện trên máy tính.
- **Chỉ hoạt động cục bộ.** Claude chỉ kết nối với Chrome trên máy tính này, không qua cầu nối đám mây.

## Các lệnh

| Lệnh | Tác dụng |
| --- | --- |
| `/afar chrome connect` | Thiết lập helper và tiện ích, hoặc kết nối lại |
| `/afar chrome status` | Xem profile đã kết nối, trạng thái Chế độ cẩn thận và các thao tác luôn được phép |
| `/afar chrome careful on` / `off` | Bật hoặc tắt Chế độ cẩn thận cho một profile |
| `/afar chrome stop` | Ngắt kết nối. Nút Dừng trong tiện ích cũng có tác dụng này |
| `/afar chrome forget <site>` / `all` | Xóa một lựa chọn “Luôn cho phép” trong Chế độ cẩn thận, hoặc xóa tất cả |

Chi tiết kỹ thuật có trong [Kết nối Chrome](../dev/chrome-link.md) và [Kiến trúc](../dev/architecture.md#local-chrome-control).
