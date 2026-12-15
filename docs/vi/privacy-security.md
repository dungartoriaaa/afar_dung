# Quyền riêng tư và bảo mật

<sub>[English](../privacy-security.md) · **Tiếng Việt** · [简体中文](../zh-CN/privacy-security.md) · [日本語](../ja/privacy-security.md) · [한국어](../ko/privacy-security.md) · [Español](../es/privacy-security.md) · [Português (Brasil)](../pt-BR/privacy-security.md) · [Deutsch](../de/privacy-security.md) · [Français](../fr/privacy-security.md)</sub>

Relay trung gian không đọc được phiên của bạn. Điện thoại chỉ có thể làm những gì bạn được phép làm khi ngồi trước máy tính. Thông tin đăng nhập Claude luôn ở trong Claude Code.

## Mã hóa đầu cuối

Mỗi tin nhắn giữa máy tính và thiết bị đã ghép được mã hóa trước khi gửi và chỉ được giải mã ở đầu nhận. Relay không nhìn thấy prompt, kết quả của Claude, tên file, tiêu đề phiên hay hình ảnh. Với relay dùng chung của Afar, app điện thoại gồm các file tĩnh được phục vụ từ địa chỉ riêng, tách khỏi relay, nên relay không thể gửi mã chương trình tới điện thoại. Relay của riêng bạn thì phục vụ luôn app, lấy từ bản Afar bạn đã dùng để cài relay đó.

## Relay thấy gì?

- Địa chỉ IP, thời điểm và kích thước tin nhắn.
- Thiết bị nào đang trao đổi với máy tính nào.
- Các tin nhắn đã mã hóa đang chờ thiết bị ngoại tuyến. Relay giữ chúng đến khi được đọc, tối đa một ngày cho phần lớn tin nhắn và một tuần cho yêu cầu đang chờ quyết định. Mỗi máy tính có giới hạn dung lượng riêng.

Relay không thấy khóa hay nội dung chưa mã hóa. Nếu muốn tự quản lý cả relay, bạn có thể [chạy relay riêng](relays.md).

## Xác nhận khi ghép thiết bị

Quét mã QR sẽ bắt đầu quá trình trao đổi khóa. Điện thoại hiển thị mã 6 số tạo từ lần trao đổi đó để bạn nhập trên máy tính. Nếu có thiết bị chen vào giữa, mã sẽ khác. Lượt ghép kết thúc khi bạn nhập sai ba lần, quét lần thứ hai hoặc đã qua 3 phút. Liên kết ghép từ `/afar pair link` dùng được một lần trong vòng 10 phút.

## Thiết bị đã ghép làm được gì?

- Trong phạm vi quyền của phiên, bạn có thể thao tác như trên bàn phím máy tính: đọc cuộc trò chuyện, gửi prompt và file, duyệt yêu cầu, trả lời câu hỏi, đổi model và mức suy luận.
- Khi duyệt yêu cầu, điện thoại hiển thị đúng các lựa chọn Claude Code đưa ra cho yêu cầu đó. Nếu Claude Code có dòng “don't ask again”, điện thoại dùng nguyên văn trên máy tính và áp dụng đúng lựa chọn đó. Nếu lựa chọn sẽ ghi quy tắc lâu dài vào cài đặt Claude Code, bạn cần nhấn giữ một lúc.
- Điện thoại chỉ hiển thị các chế độ quyền mà máy tính cung cấp. Trong Claude Desktop, muốn đổi sang chế độ ít hỏi hơn, bạn phải duyệt trên máy tính. Với phiên terminal, điện thoại chỉ có thể bật chế độ Plan. Khi mở phiên mới, chế độ nào máy tính không cho khởi động từ điện thoại sẽ bị làm mờ kèm lý do.
- Ngoài các thao tác trên, thiết bị không thể thay đổi cài đặt, quy tắc cấp quyền, plugin hay máy chủ MCP của Claude Code.

## Gặp lỗi vẫn phải chờ bạn duyệt

Nếu xảy ra lỗi, hết thời gian chờ hoặc mất kết nối, yêu cầu gốc của Claude Code vẫn ở trên máy tính. Sự cố có thể làm chậm quyết định, nhưng không bao giờ tự duyệt.

## Thông tin đăng nhập Claude

Afar không đọc, gửi hay chuyển tiếp OAuth token hoặc API key của bạn, cũng không tự gọi model. Claude Code xử lý prompt từ điện thoại giống như khi bạn gõ trên máy tính.

## Thông báo

Máy tính gửi thông báo thẳng đến dịch vụ push của trình duyệt. Relay không tham gia. Màn hình khóa chỉ hiển thị thông báo chung, trừ khi bạn bật hiển thị chi tiết.

## Khi mất điện thoại

Bạn có thể bật khóa app để Afar yêu cầu Face ID, vân tay hoặc mật mã sau 5 phút rời app. Để gỡ điện thoại, mở bảng `/afar` trên máy tính bất cứ lúc nào. Thiết bị không dùng trong 30 ngày sẽ tự bị gỡ.

## Afar tải những gì?

Khi cài, Claude Code tải repo này từ GitHub như mọi plugin khác, không tải gì từ nơi khác. File `hooks/register.js` được build từ `plugin/src`, và CI báo lỗi nếu hai bên khác nhau. Sau đó Afar chỉ tải những thứ dưới đây, mỗi thứ một phiên bản cố định:

| Thứ được tải | Khi nào | Cách kiểm tra |
| --- | --- | --- |
| afar-core, chương trình phụ cho Chrome và relay trên máy này | Lần đầu Afar cần đến | Lấy từ bản phát hành `core-v0.1.0` của repo này. SHA-256 của từng bản build được ghim sẵn trong plugin (`plugin/src/browser/core-release.ts`), kiểm tra trước lần chạy đầu và mỗi lần khởi động; file không khớp thì không bao giờ được chạy |
| afar-net, node Tailscale có sẵn của Afar | Chỉ khi bạn chọn nó cho relay không cần server | Cùng bản phát hành, có SHA-256 ghim riêng |
| Wrangler 4.164.0 | Chỉ khi bạn tự triển khai relay lên Cloudflare | Đúng phiên bản đó, chạy qua `npx --ignore-scripts` nên không script cài đặt nào của package được chạy |

Mỗi ngày một lần, và khi bạn mở `/afar`, Afar còn đọc số phiên bản mới nhất từ repo này trên GitHub để báo khi có bản mới. Yêu cầu đó không kèm thông tin gì về bạn hay các phiên của bạn.

Afar không tự cài Tailscale, Node hay Claude Code. Khi thiếu, Afar chỉ hiện lệnh cài chính chủ của nhà cung cấp, ví dụ script của Tailscale trên Linux, để bạn tự chạy hoặc bỏ qua.

## Xem thêm

- [SECURITY.md](../../SECURITY.md) mô tả dữ liệu từng thành phần có thể thấy và cách báo riêng lỗ hổng bảo mật.
- [PRIVACY.md](../../PRIVACY.md) nêu chính sách quyền riêng tư, bao gồm cả tiện ích Chrome và helper.
- [Mô hình mối đe dọa trong tài liệu kiến trúc](../dev/architecture.md#threat-model).
