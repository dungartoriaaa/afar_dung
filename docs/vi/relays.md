# Relay

<sub>[English](../relays.md) · **Tiếng Việt** · [简体中文](../zh-CN/relays.md) · [日本語](../ja/relays.md) · [한국어](../ko/relays.md) · [Español](../es/relays.md) · [Português (Brasil)](../pt-BR/relays.md) · [Deutsch](../de/relays.md) · [Français](../fr/relays.md)</sub>

Điện thoại và máy tính đều chủ động kết nối ra ngoài tới **relay**, một máy chủ nhỏ chuyển tiếp các tin nhắn đã mã hóa giữa hai thiết bị. Bạn không cần mở cổng trên điện thoại hay máy tính. Relay còn giữ một hộp thư mã hóa ngắn hạn khi điện thoại ngoại tuyến. Prompt, kết quả, tên file và tiêu đề phiên đều được mã hóa đầu cuối nên relay không đọc được nội dung. Xem [Quyền riêng tư và bảo mật](privacy-security.md).

## Nên dùng relay nào?

| Relay | Phù hợp khi | Chi phí | Hướng dẫn |
| --- | --- | --- | --- |
| **Ngay trên máy tính này qua Tailscale Funnel** (khuyên dùng) | Một người dùng hằng ngày, không có máy chủ | Tài khoản Tailscale miễn phí | [Chạy relay trên máy tính](no-server.md) |
| **Relay Cloudflare riêng** | Không có máy chủ, không muốn chạy gì ở nhà | Gói Cloudflare miễn phí | [Triển khai lên Cloudflare](deploy.md#thiết-lập-relay-trên-tài-khoản-cloudflare-của-bạn) |
| **Máy chủ của bạn** (`afar-core relay serve --team`), trong mạng riêng hoặc trên Internet | Dùng cho nhóm, văn phòng hoặc có máy luôn bật | Máy chủ của bạn | [Thiết lập máy chủ](self-hosted-relay.md) |
| **Docker** trên máy tính hoặc máy chủ | Đã chạy các dịch vụ bằng Docker | Máy của bạn | [Chạy bằng Docker](deploy.md#máy-chủ-riêng-hoặc-máy-tính-luôn-bật) |
| **Relay dùng chung của Afar** (thử nghiệm) | Dùng thử nhanh | Miễn phí, dùng chung | Không cần thiết lập |

Nếu dùng cá nhân, nên chạy relay ngay trên máy tính qua Tailscale Funnel. Cách này miễn phí, bạn dùng riêng relay của mình và relay tự chạy mỗi lần đăng nhập. Nếu không có máy chủ ở nhà, bạn có thể để Afar thiết lập relay trong tài khoản Cloudflare miễn phí của mình. Nếu dùng cho cả nhóm, hãy chạy relay trên máy chủ mà mọi người trong nhóm đều truy cập được.

**Ai có thể tạo phòng trên relay riêng?** Relay chạy trên máy tính này chỉ cho phép chương trình trên chính máy đó tạo phòng nếu có khóa bí mật cục bộ. Với Cloudflare, Afar đặt khóa truy cập riêng cho relay và lưu khóa trên máy tính của bạn. Relay chạy trên máy chủ với `--team` cũng cần [khóa truy cập](deploy.md#giới-hạn-quyền-tạo-phòng-bằng-khóa-truy-cập). Chỉ máy tính cần khóa để tạo phòng. Điện thoại không cần khóa này.

## Relay dùng chung

Relay dùng chung của Afar đang trong giai đoạn thử nghiệm. Bạn có thể dùng thử ngay, chỉ mất khoảng một phút để ghép thiết bị. Vì mọi người dùng chung một gói miễn phí nên relay có thể chậm, quá tải hoặc có lúc ngừng hoạt động. Mỗi máy tính có một phần hạn mức hằng ngày. Khi máy dùng hết phần của mình, điện thoại đang mở app sẽ tạm ngừng nhận nội dung trực tiếp, nhưng trạng thái phiên, yêu cầu duyệt và tin nhắn của bạn vẫn được chuyển. Nếu dùng hằng ngày, hãy chuyển sang relay riêng. Điện thoại sẽ tự chuyển theo mà không cần quét lại mã.

## Chọn hoặc đổi relay

- Lần đầu gõ `/afar`, Afar hỏi bạn muốn dùng relay nào rồi mới tạo mã QR.
- Về sau, gõ `/afar relay` hoặc chọn dòng **Relay** trong bảng `/afar` để chọn cách kết nối khác. Afar hỏi trước khi thay đổi.
- Để dùng relay bạn đang chạy, gõ `/afar relay use <url>`. Afar kiểm tra xem có đúng relay Afar trả lời tại địa chỉ đó không rồi hỏi khóa truy cập nếu cần. Khóa được lưu trên máy tính này và chỉ gửi tới relay đó.
- Gõ `/afar relay reset` để trở về mặc định.

Các điện thoại đã ghép sẽ tự chuyển sang relay mới theo máy tính, không cần quét mã lại.

## Dùng nhiều relay cùng lúc

Một máy tính có thể nhận kết nối qua nhiều relay, chẳng hạn dùng relay văn phòng khi ở trong mạng và Tailscale Funnel khi ở ngoài. Dùng `/afar relay add` để thêm đường kết nối và `/afar relay remove` để bỏ một đường. Khi đường đang dùng ngừng trả lời, điện thoại chuyển sang đường tiếp theo có phản hồi.

Điện thoại đo thời gian phản hồi trên từng đường. Dựa trên ít nhất hai phản hồi gần nhất, điện thoại chuyển sang đường khác nếu thời gian trả lời giảm ít nhất một nửa và tiết kiệm được ít nhất 300 ms. Điện thoại quay lại đường cũ khi thời gian trả lời của đường đó chênh không quá 100 ms so với đường đang dùng. Đường vừa bị bỏ vì chậm phải đợi 10 phút mới được thử lại. Sau mỗi lần như vậy, thời gian chờ sẽ dài hơn để tránh chuyển qua lại liên tục. Khi chuyển, nội dung trên màn hình, tin nhắn xếp hàng và các yêu cầu đang chờ trả lời vẫn được giữ nguyên. Trong lúc truyền qua kết nối trực tiếp, điện thoại không đổi đường vì lý do tốc độ. Xem [chi tiết kỹ thuật](../dev/relay-paths.md).

## Khi máy tính bận

Điện thoại vẫn có thể giữ kết nối khi máy tính thiếu CPU hoặc bộ nhớ, hay khi phiên Claude Code bận từ một phút trở lên:

- Helper của Afar tự trả lời các gói ping của relay để giữ kết nối trong khi Claude Code bị khựng. Những gì điện thoại gửi sẽ chờ đến khi Claude Code chạy lại. Thử nghiệm đầu cuối với các lần khựng 30 và 60 giây xác nhận tin nhắn không bị mất hay gửi hai lần.
- Khi đang chờ phản hồi mà relay im lặng, điện thoại giữ kết nối hiện tại trong lúc mở kết nối thứ hai và dùng kết nối nào trả lời trước. Trạng thái chỉ báo mất kết nối nếu kết nối thứ hai cũng không tới được relay.
- Relay trên máy tính chạy với mức ưu tiên cao hơn bình thường trên Windows và như một dịch vụ tiêu chuẩn trên macOS. Nhờ đó, các tác vụ thông thường không chiếm hết tài nguyên của relay. Nếu đã thiết lập relay trước thay đổi này, hãy gõ `/afar relay update` một lần trên máy tính. Xem [Cập nhật](updating.md).

## Relay riêng cũng phục vụ app điện thoại

Khi chạy relay riêng, mã QR ghép thiết bị mở Afar ngay trên địa chỉ của bạn (tên `*.ts.net`, địa chỉ Cloudflare hoặc tên miền riêng). Bạn không còn phụ thuộc vào địa chỉ app do Afar cung cấp. Các điện thoại đã ghép trước đó vẫn hoạt động.

## Kết nối trực tiếp

Khi mạng cho phép, điện thoại và máy tính mở một kết nối WebRTC trực tiếp có mã hóa đầu cuối và truyền dữ liệu qua đó. Nếu kết nối này ngắt, chúng tự chuyển về relay. Màn hình chính hiện **Trực tiếp** khi dùng đường này. Xem [Kết nối trực tiếp](direct-link.md) để biết cách tắt.

## http hay https?

Nên dùng https hằng ngày. Các tính năng thông báo, thêm vào Màn hình chính, quét mã trong app và khóa app bằng Face ID hoặc vân tay đều cần https. Bạn có thể dùng thử qua http thường trong mạng riêng nếu chưa cần các tính năng đó. Xem [Trong mạng nội bộ công ty](private-network.md).
