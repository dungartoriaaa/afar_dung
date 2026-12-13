# Dùng nhiều tài khoản Claude Code

<sub>[English](../accounts.md) · **Tiếng Việt** · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

Bạn có thể dùng nhiều tài khoản Claude Code trên cùng máy tính, chẳng hạn tài khoản công việc và tài khoản cá nhân, rồi chọn tài khoản để mở phiên. Mỗi tài khoản có thư mục profile riêng để lưu thông tin đăng nhập và cài đặt riêng.

## Các lệnh

| Gõ trong Claude Code | Tác dụng |
| --- | --- |
| `/afar account` | Liệt kê tài khoản kèm nhãn, email và tổ chức, đánh dấu tài khoản đang dùng |
| `/afar account add Personal` | Thêm tài khoản và mở terminal với profile mới để bạn đăng nhập bằng `/login` |
| `/afar account Personal` | Mở terminal mới cho dự án này bằng tài khoản đã chọn. Phiên hiện tại vẫn chạy |
| `/afar sessions` | Liệt kê các cuộc trò chuyện ở những tài khoản khác để bạn chọn cuộc trò chuyện muốn chuyển về đây |

Bảng `/afar` có thẻ quản lý tài khoản. Bạn cũng có thể nhờ Claude “mở dự án này bằng tài khoản cá nhân của tôi”.

## Chuyển phiên sang tài khoản khác

Gõ `/afar sessions` để xem các cuộc trò chuyện từ tài khoản khác. Chọn một cuộc trò chuyện rồi chọn thao tác:

- **Copy** để sao chép. Tài khoản ban đầu vẫn giữ bản gốc.
- **Move** để chuyển hẳn. Sau khi kiểm tra bản sao, Afar xóa bản gốc và giữ một bản sao lưu.

Afar hỏi bạn trước khi chuyển cuộc trò chuyện ra khỏi tài khoản của tổ chức. Sau đó, bạn tiếp tục cuộc trò chuyện bằng tài khoản đang dùng.

Trên điện thoại, mở tùy chọn của phiên rồi chọn **Chuyển sang tài khoản khác**. Máy tính sẽ mở terminal mới trong dự án và tiếp tục cuộc trò chuyện ở đó.

## Afar sử dụng dữ liệu gì?

Afar không đọc, sao chép hay gửi thông tin đăng nhập Claude. Mỗi tài khoản đăng nhập bằng lệnh `/login` của Claude Code trong thư mục profile riêng. Xem thêm ở [Quyền riêng tư và bảo mật](privacy-security.md).

Tài liệu cho lập trình viên: [Môi trường và tài khoản](../dev/environments.md).
