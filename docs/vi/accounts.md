# Dùng nhiều tài khoản Claude Code

<sub>[English](../accounts.md) · **Tiếng Việt** · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

Bạn có thể dùng nhiều tài khoản Claude Code trên cùng máy tính, chẳng hạn tài khoản công việc và tài khoản cá nhân, rồi chọn tài khoản để mở phiên. Mỗi tài khoản có thư mục profile riêng để lưu thông tin đăng nhập và cài đặt riêng.

## Các lệnh

| Gõ trong Claude Code | Tác dụng |
| --- | --- |
| `/afar account` | Liệt kê tài khoản kèm nhãn, email và tổ chức, đánh dấu tài khoản đang dùng |
| `/afar account add Personal` | Thêm tài khoản và mở terminal với profile mới để bạn đăng nhập bằng `/login` |
| `/afar account Personal` | Chuyển cuộc trò chuyện này sang tài khoản đã chọn: nó tiếp tục trong terminal mới của dự án, và phiên hiện tại kết thúc khi bên kia đã chạy. Tài khoản chưa đăng nhập thì Afar mở terminal để bạn `/login` trước |
| `/afar sessions` | Liệt kê các cuộc trò chuyện ở những tài khoản khác để bạn chọn cuộc trò chuyện muốn chuyển về đây |

Bảng `/afar` có thẻ quản lý tài khoản. Bạn cũng có thể nhờ Claude “mở dự án này bằng tài khoản cá nhân của tôi”.

## Chuyển phiên sang tài khoản khác

Gõ `/afar sessions` để xem các cuộc trò chuyện từ tài khoản khác. Chọn một cuộc trò chuyện rồi chọn thao tác:

- **Copy** để sao chép. Tài khoản ban đầu vẫn giữ bản gốc.
- **Move** để chuyển hẳn. Sau khi kiểm tra bản sao, Afar xóa bản gốc và giữ một bản sao lưu.

Afar hỏi bạn trước khi chuyển cuộc trò chuyện ra khỏi tài khoản của tổ chức. Sau đó, bạn tiếp tục cuộc trò chuyện bằng tài khoản đang dùng.

Trên điện thoại, mở tùy chọn của phiên rồi chọn **Chuyển sang tài khoản khác**. Máy tính sẽ mở terminal mới trong dự án và tiếp tục cuộc trò chuyện ở đó.

## Claude Desktop

Claude Desktop chỉ giữ một tài khoản đăng nhập mỗi lúc, trong thư mục dữ liệu của nó. Trong phiên Claude Desktop, thẻ tài khoản liệt kê các tài khoản của chính Claude Desktop:

- **Switch**: Claude Desktop đóng rồi mở lại bằng tài khoản kia, và cuộc trò chuyện này mở lại ở đó.
- **Add account**: Claude Desktop mở lại ở trạng thái chưa đăng nhập để bạn đăng nhập tài khoản mới. Tài khoản đang dùng vẫn được giữ.

Afar cất thư mục dữ liệu của tài khoản hiện tại sang một tên riêng rồi đặt thư mục của tài khoản kia vào chỗ đó. Không có gì bị xóa, và Afar không mở thông tin đăng nhập bên trong các thư mục này. Các thư mục đã cất sẵn cạnh thư mục của Claude Desktop, chẳng hạn do script của bạn tạo, cũng hiện trong danh sách.

Một cửa sổ nhỏ hiện từng bước. Nó chờ bạn thoát Claude Desktop (trên Windows, bấm chuột phải vào biểu tượng Claude cạnh đồng hồ rồi chọn Quit; trên macOS, Afar tự yêu cầu ứng dụng thoát), đổi tên hai thư mục rồi mở lại Claude Desktop. Muốn quay về tài khoản cũ, bấm Enter trong cửa sổ đó.

Cuộc trò chuyện tự mở lại khi Claude Code trong terminal đã đăng nhập tài khoản Claude. Nếu chưa, mở một phiên trong Claude Desktop, gõ `/resume` rồi chọn cuộc trò chuyện. Nếu tài khoản đó từng dùng Code trong Claude Desktop, cuộc trò chuyện cũng hiện trong thanh bên của nó.

Trên Linux, Claude Desktop có thể giữ thông tin đăng nhập trong keyring của hệ thống (GNOME Keyring hoặc KDE Wallet) thay vì trong thư mục. Khi đó đổi thư mục có thể không đổi được tài khoản.

## Afar sử dụng dữ liệu gì?

Afar không đọc, sao chép hay gửi thông tin đăng nhập Claude. Mỗi tài khoản đăng nhập bằng lệnh `/login` của Claude Code trong thư mục profile riêng. Xem thêm ở [Quyền riêng tư và bảo mật](privacy-security.md).

Tài liệu cho lập trình viên: [Môi trường và tài khoản](../dev/environments.md).
