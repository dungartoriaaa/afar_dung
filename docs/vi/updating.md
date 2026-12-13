# Cập nhật

<sub>[English](../updating.md) · **Tiếng Việt** · [简体中文](../zh-CN/updating.md) · [日本語](../ja/updating.md) · [한국어](../ko/updating.md) · [Español](../es/updating.md) · [Português (Brasil)](../pt-BR/updating.md) · [Deutsch](../de/updating.md) · [Français](../fr/updating.md)</sub>

## Thông báo khi có phiên bản mới

Mỗi ngày, Afar kiểm tra bản mới một lần. Khi có bản mới, bạn sẽ thấy thông báo trên máy tính và trong app điện thoại.

## Cách cập nhật

Chọn một trong các cách sau:

- Gõ `/afar update` trong Claude Code.
- Chạm **Cập nhật** trong app điện thoại.
- Nhờ Claude “cập nhật Afar”.

Sau đó Afar sẽ:

1. Cập nhật plugin.
2. Nạp lại từng phiên đang mở khi phiên đó rảnh để tránh ngắt việc đang làm giữa lượt.
3. Cập nhật helper (`afar-core`) và cả relay nếu bạn chạy relay ngay trên máy tính này.

## Tiện ích Chrome

Afar Browser Link được nạp qua chế độ dành cho nhà phát triển nên Chrome không tự cập nhật tiện ích này. Sau khi Afar cập nhật, phiên Claude Code tiếp theo sẽ ghi bản mới vào thư mục hiện tại của tiện ích rồi yêu cầu tiện ích tự nạp lại. Nếu Claude báo phiên bản tiện ích quá cũ để tự nạp lại, hãy mở `chrome://extensions` trong profile đó rồi bấm một lần vào mũi tên nạp lại của **Afar Browser Link**.

## Dữ liệu được giữ lại

Afar giữ các thiết bị đã ghép, các phiên và cài đặt của bạn. Điện thoại đã ghép sẽ tự kết nối lại, không cần quét mã mới.

## Nếu chạy relay trên máy tính này

Nếu chạy relay trên máy tính qua Tailscale Funnel ([hướng dẫn](no-server.md)), sau khi cập nhật hãy gõ `/afar relay update` một lần trên máy tính. Relay sẽ khởi động lại với mức ưu tiên mới. Trên Windows, mức ưu tiên cao hơn bình thường. Trên macOS, relay chạy dưới dạng launch agent tiêu chuẩn, thay cho mức ưu tiên chạy nền. Nhờ vậy, khi máy bận, điện thoại vẫn giữ được kết nối. Điện thoại đang mở app sẽ tự kết nối lại trong vài giây. Nếu Afar báo relay đã chạy phiên bản hiện tại, hãy thiết lập lại relay qua `/afar relay` để áp dụng cài đặt mới. Bạn cần tự chạy lệnh trên máy tính. Điện thoại, plugin và Claude không thể chạy thay.

## Relay trên máy chủ riêng

Afar chỉ cập nhật relay chạy trên cùng máy tính. Với relay trên máy chủ riêng, hãy tải `afar-core` mới về máy chủ rồi khởi động lại relay ([Tự chạy relay](self-hosted-relay.md#1-tải-afar-core)). Bạn cũng có thể chạy lại script systemd cho [relay của nhóm](deploy.md#relay-cho-nhóm-trên-máy-chủ-riêng). Script chỉ thay phần có thay đổi và giữ nguyên khóa cùng các phòng.

## Nếu chưa thấy bản cập nhật

- Chạy `/afar doctor` để xem phiên bản đã cài và thành phần nào cần cập nhật.
- Phiên mở trong lúc cập nhật có thể vẫn dùng bản cũ cho đến khi nạp lại. Gõ `/reload-plugins` trong phiên đó hoặc mở phiên mới.
