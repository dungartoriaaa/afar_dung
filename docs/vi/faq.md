# Câu hỏi thường gặp khi dùng Claude Code trên điện thoại và trong Chrome

<sub>[English](../faq.md) · **Tiếng Việt** · [简体中文](../zh-CN/faq.md) · [日本語](../ja/faq.md) · [한국어](../ko/faq.md) · [Español](../es/faq.md) · [Português (Brasil)](../pt-BR/faq.md) · [Deutsch](../de/faq.md) · [Français](../fr/faq.md)</sub>

Bạn muốn dùng Claude Code khi rời máy tính hoặc cho Claude thao tác trong trình duyệt mình đang dùng? Dưới đây là câu trả lời cho những câu hỏi thường gặp, kèm hướng dẫn chi tiết.

## Trên điện thoại

### Làm sao duyệt yêu cầu cấp quyền của Claude Code trên điện thoại?

Cài Afar rồi ghép đôi điện thoại theo [hướng dẫn bắt đầu](getting-started.md). Khi Claude Code hỏi quyền, điện thoại hiển thị các lựa chọn giống trên máy tính, kể cả “Yes, and don't ask again for ...” khi Claude Code đề xuất quy tắc cho yêu cầu đó. Bạn trả lời ở đâu trước thì Claude Code nhận câu trả lời ở đó. Nếu có lỗi hoặc hết thời gian chờ, yêu cầu không được tự động duyệt. Bạn cũng có thể trả lời câu hỏi của Claude và duyệt kế hoạch theo cách này. Xem [Duyệt yêu cầu](phone-app.md#duyệt-yêu-cầu).

### Làm sao nhận thông báo khi Claude Code cần mình trả lời hoặc đã làm xong?

Afar gửi thông báo đến điện thoại đã ghép đôi khi Claude cần bạn quyết định hoặc vừa kết thúc một lượt. Khi bạn đang ngồi máy tính, Afar không gửi thông báo. App trên điện thoại phải dùng HTTPS. Với iPhone, bạn cần iOS 16.4 trở lên và phải thêm app vào Màn hình chính. Mở app từ đó và ghép đôi một lần. Xem [Thông báo](phone-app.md#thông-báo).

### Có thể điều khiển phiên Claude Code trong Claude Desktop bằng điện thoại không?

Có. Afar chạy trong các phiên Claude Code ở cả terminal và Claude Desktop. Điện thoại liệt kê phiên ở cả hai nơi. Khi Claude Desktop vẫn mở, bạn chỉ cần gửi tin nhắn để đánh thức một phiên đang ngủ.

### Afar có yêu cầu gói Claude cụ thể không? Dùng API key có được không?

Afar miễn phí, không có gói thuê bao riêng và không đụng đến thông tin đăng nhập, token hay API key của Claude Code. Vì Afar chạy ngay trong Claude Code, prompt gửi từ điện thoại dùng cùng thông tin xác thực như khi bạn gõ trên máy tính.

### Có cách nào thay Remote Control của Claude Code không?

Có, Afar là một cách. Remote Control cần gói Claude trả phí, không hỗ trợ API key và chạy qua tài khoản Claude, nên phiên hiện trên mọi thiết bị đăng nhập tài khoản đó ([tài liệu Claude Code](https://code.claude.com/docs/en/remote-control)). Afar ghép điện thoại với đúng một máy tính bằng mã QR và mã 6 số, không cần đăng nhập Claude trên điện thoại. Tin nhắn được mã hóa đầu cuối và đi qua relay mà bạn có thể tự chạy. Dùng cả hai cùng lúc cũng được.

### Có thể mở phiên mới, gửi ảnh hoặc dùng lệnh slash trên điện thoại không?

Có. Trong **Phiên mới**, bạn chọn thư mục, model và chế độ quyền. Nút dấu cộng cho phép thêm ảnh hoặc file. Gõ `/` để xem các lệnh có sẵn dùng được trên điện thoại, cùng các lệnh và skill của bạn hoặc của dự án. Xem [App trên điện thoại](phone-app.md).

### Có thể duyệt kế hoạch hoặc chuyển sang chế độ lập kế hoạch từ điện thoại không?

Có. Bạn có thể duyệt kế hoạch của Claude trên điện thoại. Nếu muốn xóa ngữ cảnh hoặc chọn Ultraplan khi duyệt, hãy thao tác trên máy tính. Với phiên terminal, bạn có thể chuyển sang **Lập kế hoạch** từ điện thoại. Với phiên Claude Desktop chạy Claude Code 2.1.335 trở lên, bạn có thể chọn bất kỳ chế độ nào Desktop hỗ trợ cho phiên đó. Nếu chuyển sang chế độ ít hỏi quyền hơn, bạn xác nhận trên điện thoại rồi duyệt trên máy tính để áp dụng.

### Claude bị treo thì làm sao dừng từ điện thoại?

Nhấn nút dừng để kết thúc lượt hiện tại, giống như nhấn Esc ở terminal. Các lệnh Claude đã khởi chạy dưới nền vẫn tiếp tục chạy. Mở [bảng Agent](phone-app.md#agent) để xem đầu ra và dừng từng lệnh.

### Làm sao kết nối với Claude Code từ điện thoại sau khi đóng hết cửa sổ trên máy tính?

Gõ `/afar keep-on` hoặc nhờ Claude “giữ cho phiên chạy khi tôi đi vắng”. Khi đó, dù đã đóng hết cửa sổ Claude Code, bạn vẫn có thể mở hoặc tiếp tục phiên từ điện thoại. Hãy để máy tính thức. Khi máy ngủ, Claude Code tạm dừng và tin nhắn sẽ chờ ở dạng mã hóa cho đến khi máy thức dậy. Xem [cách giữ kết nối với máy tính](getting-started.md#giữ-kết-nối-khi-đóng-cửa-sổ-claude-code).

### Điện thoại mất mạng thì phiên Claude Code có bị mất không?

Điện thoại tự kết nối lại và tải các tin nhắn mới. Tin nhắn gửi đến điện thoại khi mất mạng được giữ trong hộp thư mã hóa. Phần lớn được giữ tối đa một ngày, còn yêu cầu chờ bạn quyết định được giữ tối đa một tuần. Cuộc trò chuyện vẫn nằm trên máy tính nên khi bạn cuộn lên, điện thoại sẽ tải các tin nhắn cũ hơn. Nhiều điện thoại và trình duyệt có thể cùng theo dõi một máy tính. Xem [Quyền riêng tư và bảo mật](privacy-security.md).

### Có thể dùng Claude Code trên máy chủ không có màn hình qua SSH bằng điện thoại không?

Có. Cài Afar trên máy chủ, chạy Claude Code trong `tmux` rồi gõ `/afar` và quét mã QR trong terminal, hoặc ghép đôi trình duyệt bằng liên kết. Khi bạn đóng cửa sổ SSH, phiên vẫn chạy và bạn vẫn điều khiển được từ điện thoại. Xem [Máy chủ qua SSH](server.md).

### Dùng Afar có cần VPN, mở cổng hay thuê máy chủ riêng không?

Không. Máy tính chỉ kết nối ra ngoài đến relay. Relay chuyển tiếp tin nhắn đã mã hóa và không đọc được nội dung. Bạn có thể chạy relay trên máy tính của mình qua Tailscale Funnel, trong tài khoản Cloudflare của mình hoặc trên máy chủ riêng. Trong cả ba trường hợp, chỉ máy tính của bạn mới có thể tạo phòng. Relay dùng chung của Afar đang trong giai đoạn thử nghiệm, phù hợp nếu bạn chỉ muốn thử nhanh. Xem [Relay](relays.md).

## Trong Chrome

### Làm sao cho Claude Code dùng Chrome mà mình đã đăng nhập?

Nhờ Claude “kết nối với Chrome của tôi” hoặc gõ `/afar chrome connect`. Trong từng profile muốn dùng, bật **Chế độ dành cho nhà phát triển** rồi tải tiện ích Afar Browser Link vào một lần. Claude làm việc với các trang bạn đã đăng nhập trong profile đó. Bạn không phải đăng nhập lại hay tạo tài khoản cho tiện ích. Xem [Chrome](chrome.md).

### Có cách nào thay Claude in Chrome mà không phải đăng nhập thêm không?

Có, dùng phần Chrome của Afar. Claude in Chrome cần gói Claude, và tiện ích của nó phải đăng nhập cùng tài khoản claude.ai với Claude Code ([tài liệu Claude Code](https://code.claude.com/docs/en/chrome)). Tiện ích của Afar không có tài khoản: nó chỉ kết nối với Claude Code trên cùng máy, trong profile Chrome bạn chọn. Cần Claude Code 2.1.328 trở lên.

### Làm sao chọn profile Chrome cho Claude dùng?

Nói tên profile, chẳng hạn “dùng profile Work của tôi”. Profile đó sẽ thành mặc định trên máy tính này. Claude cho bạn biết trong phiên nó đã chọn profile nào.

### Nhiều phiên Claude có dùng Chrome cùng lúc mà không lẫn tab không?

Có. Mỗi phiên có một nhóm tab riêng. Claude chỉ đóng tab của bạn khi bạn yêu cầu và không tự chuyển tab của bạn sang nhóm khác. Nếu bạn gõ trong tab Claude đang dùng, Claude sẽ chờ đến khi bạn giao lại tab.

### Afar có dùng được với Microsoft Edge hay Brave không?

Afar đã được kiểm thử trên Google Chrome. Chương trình hỗ trợ của Afar cũng đăng ký với Microsoft Edge và Brave. Bạn có thể tải tiện ích vào hai trình duyệt này bằng các bước tương tự trong chế độ dành cho nhà phát triển, nhưng Afar chưa được kiểm thử trên đó.

### Làm sao ngăn Claude thực hiện thao tác rủi ro trong trình duyệt?

Claude được dặn để bạn tự nhập mật khẩu, mã dùng một lần và số thẻ. Bật **Chế độ cẩn thận** cho profile để Afar hỏi trước khi Claude mở trang web mới hoặc nhấn nút thanh toán, gửi hay xóa, và từ chối gõ vào những ô đó. Trong cửa sổ bật lên của tiện ích có nút dừng Claude ngay trên trình duyệt đó.

## Tài khoản

### Làm sao dùng nhiều tài khoản Claude Code trên cùng một máy và chuyển qua lại?

Gõ `/afar account add Personal` để thêm tài khoản. Mỗi tài khoản có thông tin đăng nhập và cài đặt riêng. Gõ `/afar account Personal` để mở terminal trong cùng dự án bằng tài khoản đó, hoặc nhờ Claude “mở dự án này bằng tài khoản cá nhân của tôi”. Xem [Tài khoản](accounts.md).

### Có chuyển cuộc trò chuyện sang tài khoản Claude Code khác được không?

Có. Gõ `/afar sessions` để xem các cuộc trò chuyện từ những tài khoản khác rồi chọn cuộc trò chuyện cần sao chép hoặc chuyển sang tài khoản hiện tại. Trên điện thoại, mở tùy chọn của phiên rồi chọn **Chuyển sang tài khoản khác**.

## Vẫn gặp sự cố?

Chạy `/afar doctor` hoặc xem [Xử lý sự cố](troubleshooting.md).
