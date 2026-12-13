# Bắt đầu

<sub>[English](../getting-started.md) · **Tiếng Việt** · [简体中文](../zh-CN/getting-started.md) · [日本語](../ja/getting-started.md) · [한국어](../ko/getting-started.md) · [Español](../es/getting-started.md) · [Português (Brasil)](../pt-BR/getting-started.md) · [Deutsch](../de/getting-started.md) · [Français](../fr/getting-started.md)</sub>

Với Afar, bạn có thể dùng điện thoại, máy tính bảng hoặc trình duyệt máy tính để theo dõi và điều khiển các phiên Claude Code trên máy tính của mình. Chỉ mất vài phút để cài đặt và ghép nối điện thoại đầu tiên.

## Chuẩn bị

- Claude Code 2.1.287 trở lên trong terminal hoặc Claude Desktop. Kiểm tra bằng `claude --version`. Claude Desktop đã có sẵn phiên bản mới hơn.
- Máy tính chạy Windows, macOS hoặc Linux.
- Điện thoại hoặc trình duyệt có thể quét mã QR hoặc mở liên kết.

## 1. Cài đặt

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Gõ `/reload-plugins` trong từng phiên đã mở trước khi cài Afar, hoặc mở một phiên mới.

Bạn cũng có thể nhờ Claude “cài plugin Afar từ nk-batman21/afar”. Nếu dùng Codex, Cursor hoặc shell thông thường, xem [Cài đặt bằng agent AI](agents.md).

## 2. Chọn cách điện thoại kết nối với máy tính

Gõ `/afar`. Lần đầu mở, bảng Afar sẽ hỏi bạn muốn điện thoại kết nối với máy tính này bằng cách nào. Nhấn **Enter** để chọn phương án Afar đề xuất ở đầu danh sách.

| Lựa chọn trên máy tính | Cách hoạt động |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | Được khuyên dùng nếu máy hỗ trợ. Bạn đăng nhập Tailscale một lần nếu được hỏi, Afar lo các bước còn lại. Xem [hướng dẫn](no-server.md). |
| **Your own free Cloudflare relay (about 2 minutes)** | Bạn đăng nhập Cloudflare trong trình duyệt. Afar triển khai relay vào tài khoản của bạn và đặt khóa truy cập để chỉ máy tính của bạn dùng được. Đây là lựa chọn khuyên dùng nếu máy này chưa thiết lập Tailscale. |
| **Your own server (an https address)** | Nhập địa chỉ và khóa truy cập của relay bạn đang chạy. Xem [Tự chạy relay](self-hosted-relay.md). |
| **Afar's shared relay (experimental)** | Dùng thử ngay, không cần thiết lập. Vì mọi người dùng chung nên relay có thể chậm hoặc tạm thời không truy cập được. |

Bạn có thể đổi sau bằng `/afar relay`. Điện thoại đã ghép sẽ tự chuyển theo. Xem thêm ở [Relay](relays.md).

## 3. Ghép thiết bị

1. Quét mã QR trong bảng bằng camera điện thoại. Nếu đã mở Afar trên điện thoại, chạm **Quét mã**.
2. Nhập mã 6 số hiện trên điện thoại vào bảng Afar trên máy tính.
3. Điện thoại cho bạn bật khóa app và thông báo nếu muốn, rồi hiển thị các phiên trên máy tính này.

Chỉ cần ghép một lần. Điện thoại và máy tính vẫn nhận ra nhau sau khi khởi động lại hoặc cập nhật.

### iPhone

Trong Safari, chạm nút chia sẻ rồi chọn **Thêm vào Màn hình chính**. Mở Afar từ Màn hình chính và ghép lại một lần vì bản app này lưu thông tin ghép riêng. Để nhận thông báo trên iPhone, bạn cần mở app từ Màn hình chính và dùng iOS 16.4 trở lên.

### Trình duyệt máy tính

Gõ `/afar pair link`. Afar hiển thị một liên kết dùng một lần. Trình duyệt đầu tiên mở liên kết trong vòng 10 phút sẽ được ghép ngay mà không cần nhập mã. Trên màn hình rộng, các phiên nằm ở thanh bên và có bảng riêng để xem file. Xem [giao diện trên máy tính](phone-app.md#trên-trình-duyệt-máy-tính).

## 4. Dùng thử

- Bắt đầu một việc trong Claude Code rồi theo dõi trên điện thoại.
- Yêu cầu Claude chạy một lệnh rồi duyệt từ điện thoại.
- Mở phiên mới từ màn hình chính của app điện thoại.
- Khóa màn hình máy tính và tiếp tục làm việc từ điện thoại.

Nếu dùng Claude Desktop, hãy giữ app mở. Khi bạn gửi tin nhắn từ điện thoại, phiên đang tạm nghỉ sẽ tiếp tục chạy.

## Giữ kết nối khi đóng cửa sổ Claude Code

Điện thoại kết nối được khi Claude Code đang mở trên máy tính. Để điện thoại vẫn kết nối được sau khi bạn đóng hết cửa sổ Claude Code, chọn **Turn on** khi Afar hỏi ngay sau lúc ghép, hoặc gõ `/afar keep-on` lúc khác. Afar thêm một mục khởi động khi bạn đăng nhập, không cần quyền quản trị. Mục này chạy Claude Code dưới nền nhưng không bắt đầu lượt mới hay gọi model. Để gỡ, gõ `/afar keep-off`. Khi máy tính ngủ, Claude Code cũng tạm dừng.

## Khi gặp trục trặc

Gõ `/afar doctor` để kiểm tra plugin, helper và relay. Lệnh sẽ chỉ ra cách khắc phục. Xem các lỗi thường gặp ở [Xử lý sự cố](troubleshooting.md).

## Gỡ cài đặt

1. Nếu đã bật `/afar keep-on`, trước tiên hãy gõ `/afar keep-off`.
2. Chạy `claude plugin uninstall afar@afar`, sau đó chạy `claude plugin marketplace remove afar`.
3. Xóa thư mục dữ liệu của Afar, `~/.claude/plugins/data/afar-afar`, để xóa thông tin ghép thiết bị và cài đặt.
