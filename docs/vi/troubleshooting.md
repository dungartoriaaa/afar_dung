# Xử lý sự cố

<sub>[English](../troubleshooting.md) · **Tiếng Việt** · [简体中文](../zh-CN/troubleshooting.md) · [日本語](../ja/troubleshooting.md) · [한국어](../ko/troubleshooting.md) · [Español](../es/troubleshooting.md) · [Português (Brasil)](../pt-BR/troubleshooting.md) · [Deutsch](../de/troubleshooting.md) · [Français](../fr/troubleshooting.md)</sub>

Trước tiên, gõ `/afar doctor` trong Claude Code. Lệnh kiểm tra plugin, helper và relay rồi chỉ ra cách khắc phục từng vấn đề phát hiện được.

## Cài đặt và ghép thiết bị

| Vấn đề | Cách xử lý |
| --- | --- |
| `Unknown command: /afar` | Phiên đã mở từ trước khi cài Afar. Gõ `/reload-plugins` hoặc mở phiên mới. Nếu vẫn thiếu lệnh, chạy `claude plugin list` và kiểm tra xem có `afar@afar` trong danh sách không. |
| Afar báo Claude Code quá cũ | Chạy `claude update` để cập nhật Claude Code lên 2.1.287 trở lên. Điều khiển Chrome cần 2.1.328 trở lên. |
| Camera điện thoại không mở được mã QR | Mở Afar trên điện thoại và chạm **Quét mã**, hoặc gõ `/afar pair link` rồi mở liên kết. |
| Mã 6 số bị từ chối | Lượt ghép kết thúc sau ba lần nhập sai, lần quét thứ hai hoặc 3 phút. Gõ `/afar` để lấy mã QR mới. |
| App iPhone yêu cầu ghép lại sau khi thêm vào Màn hình chính | App trên Màn hình chính lưu thông tin ghép riêng. Hãy mở app từ đó rồi ghép lại một lần. |

## Kết nối

| Vấn đề | Cách xử lý |
| --- | --- |
| Điện thoại báo máy tính ngoại tuyến | Claude Code cần đang mở trong terminal hoặc Claude Desktop trên máy tính. Muốn vẫn kết nối được khi đóng hết cửa sổ, dùng `/afar keep-on`. |
| Máy tính đang ngủ | Claude Code cũng tạm dừng. Tin nhắn bạn gửi được mã hóa và chờ đến khi máy thức dậy. |
| Chữ đang hiện thì dừng nhưng yêu cầu duyệt vẫn đến | Máy đã dùng hết phần hạn mức trong ngày trên relay dùng chung. Relay này đang trong giai đoạn thử nghiệm, chỉ dành để dùng thử nhanh. Chuyển sang relay riêng bằng `/afar relay`. Xem [Relay](relays.md). |
| “Không còn ghép đôi” | Thiết bị đã bị gỡ trên máy tính hoặc thông tin ghép đã được đặt lại. Chạm **Ghép lại** rồi quét mã mới. |
| Phiên Claude Desktop không trả lời | Giữ Claude Desktop mở. Phiên đang ngủ sẽ thức dậy khi bạn gửi tin nhắn. Nếu vẫn không được, hãy cập nhật Claude Desktop. |
| Điện thoại vẫn dùng relay và không hiện **Trực tiếp** | Mạng không cho phép kết nối trực tiếp. Mọi tính năng vẫn hoạt động qua relay. Xem [Kết nối trực tiếp](direct-link.md). |
| Dòng trạng thái báo **Kết nối chậm** | Máy tính mất hơn 3 giây để trả lời. Nếu có nhiều đường qua relay, điện thoại tự chuyển sang đường nhanh hơn. Xem [dùng nhiều relay cùng lúc](relays.md#dùng-nhiều-relay-cùng-lúc). Nếu relay chạy trên máy tính này, sau khi cập nhật hãy chạy `/afar relay update` một lần để áp dụng mức ưu tiên cao hơn. |

## Thông báo

| Vấn đề | Cách xử lý |
| --- | --- |
| Không nhận được thông báo nào | App cần chạy qua https để nhận thông báo. Relay dùng http thường không gửi được thông báo. |
| Không nhận được thông báo trên iPhone | Trên iOS 16.4 trở lên, hãy mở Afar từ Màn hình chính và cho phép thông báo trong cài đặt của app. Các tab Safari không nhận được thông báo này. |
| Không có thông báo khi đang ngồi trước máy tính | Afar tạm ngừng thông báo cho điện thoại khi bạn đang thao tác trên máy tính. |

## Relay

| Vấn đề | Cách xử lý |
| --- | --- |
| `No Afar relay answers at ...` | Máy tính không tới được địa chỉ đó. Kiểm tra bằng `curl <address>/v1/info`. |
| Relay hỏi lại khóa | Relay đã từ chối khóa Afar đang lưu. Nhập khóa hiện tại khi Afar hỏi hoặc chạy lại `/afar relay use <url>`. |
| Tailscale Funnel không khởi động | Đăng nhập Tailscale rồi cho phép HTTPS và Funnel cho tailnet khi được hỏi trên trang của Tailscale. Xem [hướng dẫn](no-server.md). |
| Relay tự chạy gặp lỗi | Xem mục [Xử lý sự cố khi tự chạy relay](self-hosted-relay.md#xử-lý-sự-cố). |

## Chrome

| Vấn đề | Cách xử lý |
| --- | --- |
| Tiện ích hiện “Chưa kết nối” | Chạy lại `/afar chrome connect` và kiểm tra xem tiện ích đã được nạp từ đúng thư mục lệnh chỉ ra chưa. |
| Claude dùng sai profile | Nêu rõ profile bạn muốn, chẳng hạn “dùng profile Work của tôi”. Claude sẽ chuyển sang profile đó và dùng làm mặc định trên máy tính này. |

## Nếu vẫn chưa khắc phục được

Mở [issue](https://github.com/nk-batman21/afar/issues) và gửi kèm đầu ra của `/afar doctor`, hệ điều hành, kết quả `claude --version` và nơi bạn chạy Claude Code (terminal hay Claude Desktop). Hãy bỏ thông tin riêng tư trước khi đăng. Với vấn đề bảo mật, hãy báo theo [SECURITY.md](../../SECURITY.md) thay vì mở issue.
