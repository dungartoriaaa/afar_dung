# Kết nối trực tiếp

<sub>[English](../direct-link.md) · **Tiếng Việt** · [简体中文](../zh-CN/direct-link.md) · [日本語](../ja/direct-link.md) · [한국어](../ko/direct-link.md) · [Español](../es/direct-link.md) · [Português (Brasil)](../pt-BR/direct-link.md) · [Deutsch](../de/direct-link.md) · [Français](../fr/direct-link.md)</sub>

Khi mạng cho phép, điện thoại và máy tính trao đổi qua một kênh dữ liệu WebRTC mà không cần đi qua relay. Kết nối trực tiếp được bật sẵn, miễn phí và không cần tài khoản, máy chủ hay mở cổng trên bộ định tuyến. Nếu mất kết nối, Afar tự chuyển về relay. Trang này dành cho người dùng Afar và các agent tham gia phát triển dự án.

## Cách hoạt động

- **Cùng tin nhắn, đường truyền ngắn hơn.** Kênh trực tiếp chuyển đúng những gói tin đã mã hóa đầu cuối mà relay thường chuyển. Relay giúp hai thiết bị tìm thấy nhau và giữ hộp thư khi ứng dụng trên điện thoại đóng.
- **Không cần thêm máy chủ.** Điện thoại gửi đề nghị kết nối qua kênh ghép đôi đã mã hóa bằng các loại tin nhắn mới `rtc.offer`, `rtc.answer`, `rtc.ice` và `rtc.bye`. Relay không cần thay đổi. Cả relay dùng chung, relay riêng lẫn relay trên máy tính này (`afar-core relay serve`) đều dùng được. Mỗi thiết bị tự tìm các địa chỉ cục bộ (ứng viên host) và hỏi máy chủ STUN công cộng miễn phí `stun.cloudflare.com:3478` để biết địa chỉ công cộng của mình. Địa chỉ dự phòng là `stun.l.google.com:19302` của Google.
- **Cả hai bên đều chủ động gửi gói tin.** Không bên nào phải mở cổng trên bộ định tuyến hay dùng VPN. ICE cho hai thiết bị gửi gói kiểm tra đến nhau để mở đường qua hầu hết bộ định tuyến ở nhà và văn phòng.
- **Trên máy tính**, khi nhận đề nghị đầu tiên, phiên đang giữ quyền kết nối với relay sẽ chạy `afar-core direct`, một chế độ của chính helper đang dùng. Mod không có socket riêng nên chuyển đề nghị cho helper và đọc các gói tin của điện thoại từ đầu ra của helper. Khi phiên đang đọc đầu ra kết thúc, stdout đóng và helper dừng ngay. Helper cũng tự dừng nếu không có phiên nào liên lạc trong hai phút. Nhờ vậy, một phiên có thể bận xử lý cả phút mà vẫn giữ được kết nối.

## Chuyển sang kết nối trực tiếp và quay về relay

Ban đầu, mọi tin nhắn đều qua relay. Khi kênh trực tiếp mở, Afar chuyển sang kênh đó. Khi kênh ngừng hoạt động, Afar quay về relay. Người nhận vẫn nhận đủ từng tin nhắn, mỗi tin đúng một lần.

- Bên gửi đánh số thứ tự cho tin nhắn. Với mỗi khối, bên nhận ghi nhớ số cao nhất đã nhận và bỏ các tin có số thấp hơn đến sau. Vì vậy, khi đổi đường truyền, thứ tự gửi lại rất quan trọng.
- **Chuyển sang kênh trực tiếp.** Trong lúc thiết lập hoặc sử dụng kênh, bên gửi giữ lại các tin đã gửi qua relay cho đến khi bên nhận xác nhận qua kênh trực tiếp. Ngay khi kênh mở, bên gửi gửi lại các tin chưa được xác nhận theo đúng thứ tự, rồi mới gửi tin mới. Bản sao qua relay đến sau sẽ bị loại. Phần có thể gửi lại này chứa tối đa 512 tin và 256 KiB. Khi vượt giới hạn, các tin cũ nhất chờ xác nhận hoặc chờ hết 60 giây. Nếu đã tắt kết nối trực tiếp hoặc không có kênh nào đang được thiết lập hay đang mở, bên gửi không giữ bản sao.
- **Quay về relay.** Bên gửi cũng giữ các tin gửi trực tiếp chưa được xác nhận. Nếu kênh đóng, im lặng 8 giây, nhận tin mà không xác nhận tin nào trong 10 giây, hoặc gặp lỗi ghi, bên gửi chuyển đúng các tin còn chờ qua relay trước, theo thứ tự ban đầu. Afar không dùng lại kênh đã hỏng. Mỗi kênh mới có mã riêng.
- **Không phải chờ đến tin nhắn tiếp theo.** Khi còn tin chờ xác nhận trên kênh trực tiếp, máy tính kiểm tra lại mỗi 2 giây để chuyển tin sang relay ngay khi phát hiện kênh đóng hoặc bị kẹt. Trước khi kết luận kênh bị kẹt, máy tính đọc các xác nhận mới nhất của điện thoại từ helper. Vì vậy, phiên tạm ngừng gửi tin vẫn giữ được kết nối. Nếu điện thoại kết nối lại với relay, những tin đang chờ xác nhận trên kênh trực tiếp vẫn do kênh đó xử lý.
- **Khi đổi mạng** (từ Wi-Fi sang mạng di động hoặc khi địa chỉ thay đổi), hai bên khởi động lại ICE trên cùng kênh. Nếu tìm được đường truyền mới, kênh vẫn hoạt động. Cả hai bên đều coi lần khởi động lại là dấu hiệu bên kia còn liên lạc. Sau 4 giây không thấy tín hiệu từ điện thoại, helper báo kênh im lặng. Máy tính thăm dò relay thường xuyên trở lại để kịp nhận đề nghị mới từ điện thoại. Helper đóng kênh sau 15 giây mất tín hiệu, còn điện thoại ngừng chờ sau 8 giây. **Khi trang bị ẩn** do khóa màn hình, chuyển ứng dụng hoặc iOS đưa ứng dụng xuống nền, điện thoại gửi tín hiệu đóng kênh ngay. Lúc này thông báo đẩy hoạt động như trước. Khi trang hiện lại, nếu đã nhận tín hiệu từ máy tính trong 15 phút qua, điện thoại thử kết nối trực tiếp ngay khi kết nối lại được với relay, không chờ máy tính trả lời ping.
- **Thiết lập kênh.** Điện thoại gửi đề nghị ngay khi tìm được ứng viên đầu tiên mà helper có thể dùng (STUN hoặc TURN). Các ứng viên host của điện thoại là tên mDNS nên helper bỏ qua. Điện thoại chờ tối đa 1,5 giây kể từ khi bắt đầu kết nối rồi gửi đề nghị. Các ứng viên tìm được sau đó được gửi bằng `rtc.ice`. Khi khởi động lại ICE, các ứng viên thu thập được sẽ đi cùng đề nghị mới, không gửi trước. Helper trả lời ngay khi nhận kết quả STUN cho IPv4, khi đã có kết quả cho tất cả các họ địa chỉ hoặc khi hết 1,2 giây. Nếu mới có kết quả IPv6, helper tiếp tục chờ để máy dùng cả hai giao thức có thể gửi cả địa chỉ IPv4 công cộng.
- **Thử lại.** Sau một lần thất bại, điện thoại chờ 10 giây, rồi lần lượt 1, 5 và 30 phút giữa các lần thử. Nếu máy tính báo đã tắt kết nối trực tiếp hoặc chưa có helper, điện thoại hỏi lại sau 10 phút. Nếu AFAR_CORE_BIN trỏ đến chương trình chưa được người dùng chấp nhận trong `/afar`, điện thoại hỏi lại sau một phút. Như vậy, khoảng một phút sau khi bạn chọn **Use it**, kênh có thể mở. Điện thoại chỉ bắt đầu kết nối với máy tính đã gửi tín hiệu trong phút vừa qua.
- **Hộp thư vẫn nằm trên relay.** Tin nhắn gửi đến điện thoại khi ứng dụng đã đóng, các yêu cầu chờ quyết định trong một tuần, cùng mọi đề nghị và phản hồi thiết lập kênh vẫn đi qua relay. Các quyết định về quyền luôn qua relay, kể cả khi kênh trực tiếp đang mở. Nhờ vậy, chúng được lưu vào hộp thư theo đúng thứ tự với các cập nhật của phiên.
- **Máy tính ít phải thăm dò relay hơn.** Nếu mọi điện thoại đang mở ứng dụng đều có kênh trực tiếp và vẫn phát tín hiệu, mod chỉ thăm dò mỗi 15 giây khi phiên đang chạy thay vì mỗi 3 giây. Ngay khi có kênh im lặng hoặc đóng, mod quay lại nhịp nhanh. Khi một kênh mở, mod đọc relay ngay. Nếu helper có socket nối đến relay (trường hợp thường gặp) hoặc relay chạy ngay trên máy tính này, máy tính không phải thăm dò. Đề nghị của điện thoại đến ngay khi gửi.
- **Tin nhắn lớn** được chia thành các phần 16 KiB (mỗi phần chứa 15.000 ký tự văn bản của gói tin, tối đa 64 phần). Bên nhận ghép các phần lại theo thứ tự. Kích thước này dùng được với kênh dữ liệu của mọi trình duyệt.

Cả hai bên gửi dùng chung một quy tắc, được cài đặt trong `DirectPath` ở `packages/protocol/src/direct.ts`. Phía điện thoại dùng quy tắc này cho kênh trực tiếp (`web/src/remote/direct.ts`), còn trên máy tính, mỗi phiên dùng nó cho hàng đợi gửi (`plugin/src/bridge/outbox.ts`).

## Quyền riêng tư

- **Relay chỉ thấy tín hiệu đã mã hóa.** Đề nghị, phản hồi và địa chỉ ứng viên đều được mã hóa bằng khóa ghép đôi như mọi tin nhắn khác. Relay chỉ thấy kích thước và thời điểm truyền, không phân biệt được các tín hiệu này với tin nhắn thông thường.
- **Relay không thể chen vào giữa.** Dấu vân tay DTLS dùng để bảo vệ kênh chỉ được gửi qua kênh đã xác thực và mã hóa đầu cuối. Relay không thể mạo danh một bên với bên kia.
- **Hai lớp mã hóa.** Kênh dữ liệu được mã hóa bằng DTLS. Bên trong kênh, từng gói tin vẫn được mã hóa bằng khóa ghép đôi như khi qua relay.
- **Địa chỉ nào được chia sẻ?** Qua danh sách ứng viên, điện thoại và máy tính biết địa chỉ IP cục bộ và công cộng của nhau. Trước đó chỉ relay thấy các địa chỉ này. Máy chủ STUN chỉ thấy địa chỉ công cộng của thiết bị gửi yêu cầu. Khi bật TURN, máy chủ TURN chuyển tiếp lưu lượng đã mã hóa.
- Tắt kết nối trực tiếp ở một trong hai đầu sẽ dừng toàn bộ quá trình này.

## Tường lửa Windows

Khi điện thoại kết nối lần đầu, helper mở một cổng UDP trên địa chỉ mạng của máy tính. Windows có thể hiện thông báo **Windows Defender Firewall has blocked some features of this app** cho `afar-core`, với hai lựa chọn **Allow** và **Cancel**. Cả hai đều dùng được.

- **Allow** cho phép các gói đầu tiên từ điện thoại đến thẳng máy tính.
- **Cancel** (hoặc đóng cửa sổ) giữ nguyên quy tắc chặn lưu lượng đến khi máy tính chưa gửi yêu cầu. Trên hầu hết mạng, các gói kiểm tra do helper gửi đi vẫn mở đường cho gói trả lời từ điện thoại và kênh vẫn được thiết lập. Nếu không thiết lập được, mọi lưu lượng tiếp tục qua relay.

Windows ghi nhớ lựa chọn cho tệp đó và không hỏi lại. Afar không yêu cầu quyền quản trị hay tự thêm quy tắc tường lửa. Máy Mac bật tường lửa ứng dụng có thể hiện câu hỏi tương tự, với các lựa chọn có tác dụng tương tự. Trường hợp này chưa được kiểm chứng trên Mac.

## Tắt kết nối trực tiếp

- **Trên điện thoại**, mở **Cài đặt** > **Kết nối** và tắt **Kết nối trực tiếp**. Điện thoại đóng kênh hiện tại và ngừng thử kết nối trực tiếp.
- **Trên máy tính**, nhập `/afar direct off`. Máy tính báo cho điện thoại biết kết nối trực tiếp đã tắt. Các điện thoại sẽ hỏi lại sau 10 phút. Trong vòng vài giây helper dừng, gửi tín hiệu đóng kênh để điện thoại chuyển ngay về relay. Nhập `/afar direct on` để bật lại.

## Xem đường truyền đang dùng

- **Trên điện thoại**, dòng trạng thái hiển thị **Trực tuyến · Trực tiếp** hoặc **Trực tuyến · Qua relay** theo ngôn ngữ của ứng dụng. Nếu helper trên máy tính đang chờ bạn chấp nhận, dòng này cho biết kết nối trực tiếp đang chờ helper và nhắc bạn chọn **Use it** trong `/afar` trên máy tính.
- **Trên máy tính**, dòng **Direct** trong `/afar status` có thể ghi **Direct: on. iPhone direct, Pixel via relay now.** Nếu đã tắt hoặc máy tính chưa thể kết nối trực tiếp (chẳng hạn chưa có helper), dòng này cho biết trạng thái hoặc lý do và mọi lưu lượng đều qua relay.

## TURN (tùy chọn)

Với mạng không có đường truyền trực tiếp, TURN chuyển các gói đã mã hóa của kênh qua một máy chủ. Tính năng này mặc định tắt và không dùng thêm máy chủ nào của Afar. Trong **Cài đặt** > **Kết nối**, bên dưới **Kết nối trực tiếp**, bạn có thể bật **Dùng máy chủ TURN**. Nếu relay đã được cấu hình khóa Cloudflare TURN riêng, điện thoại yêu cầu relay dùng khóa đó để cấp thông tin xác thực ngắn hạn. Điện thoại chờ tối đa 5 giây rồi thử kết nối một lần. Relay chỉ cấp thông tin xác thực khi máy tính đang kết nối với nó qua WebSocket. Nếu không, relay trả về `computer-offline`. Helper duy trì WebSocket trong suốt thời gian chạy ([kiến trúc kết nối](../dev/architecture.md#connection-modes)), nên điện thoại có thể lấy thông tin xác thực lúc đó. Nếu máy tính chỉ thăm dò relay vì không có helper, điện thoại tiếp tục mà không dùng TURN. Relay chạy trên chính máy tính này cũng không có dịch vụ TURN và trả về `turn-unavailable`. Trong cả hai trường hợp, relay vẫn chuyển tiếp lưu lượng như trước.

## Kết quả đo

Thử nghiệm trên một máy Windows dùng Chromium không giao diện để chạy mã điện thoại thật (`web/src/remote/direct.ts`), kết nối với bản phát hành của `afar-core direct`. Mọi socket đều ở 127.0.0.1. Một thành phần thay thế relay ngay trong tiến trình đảm nhiệm việc trao đổi tín hiệu. Không có dịch vụ nào được triển khai. Thử nghiệm kiểm tra từng tin nhắn theo cả hai chiều để bảo đảm tin đến đúng một lần, đúng thứ tự.

| | Tải đều (mỗi chiều một tin mỗi 200 ms trong 30 giây) | Tải cao (mỗi chiều khoảng một tin mỗi 30 ms và 11 tin cỡ 150 KB mỗi tin, đóng kênh và buộc dừng helper giữa chừng) |
| --- | --- | --- |
| Số tin mỗi chiều | 154, tất cả đến đúng một lần và đúng thứ tự | 1.649, tất cả đến đúng một lần và đúng thứ tự |
| Số tin gửi trực tiếp | 147/154 (7 tin đầu gửi trước khi kênh mở) | 580 ở một chiều, 579 ở chiều kia. Tất cả tin gửi khi kênh mở đều đi trực tiếp |
| Thời gian từ lúc bắt đầu đến khi mở kênh | 1,9 giây | 2,0 giây |
| Thời gian khứ hồi trên kênh (loopback) | Trung vị 2,0 ms, phân vị 95 là 3,6 ms | Trung vị 1,6 ms, phân vị 95 là 2,4 ms |
| Số tin qua relay | 18 thay vì 370 (giảm 95%) | 2.478 thay vì 3.800 (giảm 35%, do thử nghiệm chủ động ngắt kênh khoảng 32 trong tổng số 50 giây) |
| Máy tính đóng kênh | | Chuyển về relay sau 31 ms, kết nối trực tiếp trở lại sau 10,7 giây (lần thử lại đầu tiên) |
| Buộc dừng helper | | Chuyển về relay sau 10,1 giây (điện thoại phát hiện sự cố sau khi dành đủ 8 giây cho ICE khởi động lại), kết nối trực tiếp trở lại sau 21 giây |

Một phép thử khác mô phỏng các khoảng nghỉ giữa tin nhắn. Chỉ máy tính gửi, mỗi 12 giây một tin trong 50 giây, cứ hai tin lại kèm một quyết định về quyền. Cả 5 tin đều đến đúng một lần, đúng thứ tự. Có 4 tin đi trực tiếp, cả hai quyết định đều đi qua relay. Kênh vẫn mở suốt các khoảng nghỉ và không lần nào bị báo im lặng. Khi bật tên mDNS trong Chromium (cả hai ứng viên đều có đuôi `.local`), thử nghiệm tải đều cho cùng kết quả, kênh mở sau 1,9 giây.

Với hạn mức miễn phí hằng ngày, relay không còn phải lưu tin nhắn gửi trực tiếp theo thời gian thực tới điện thoại đang mở ứng dụng. Khi chưa có kênh trực tiếp, một giờ theo dõi tiêu tốn khoảng 7.000 đến 10.000 đơn vị. Hầu hết là yêu cầu gửi mỗi giây khi phiên đang truyền nội dung và yêu cầu kiểm tra mỗi 3 giây khi ứng dụng trên điện thoại đang mở. Khi kênh trực tiếp hoạt động, mod chuyển tin nhắn của điện thoại đó sang helper trên cùng máy thay vì gửi đến relay. Máy tính chỉ kiểm tra relay mỗi 15 giây, từ 1.200 xuống 240 yêu cầu mỗi giờ, tương ứng từ 2.400 xuống 480 đơn vị. Phần còn lại gồm các lần kiểm tra đó, một đề nghị và một phản hồi mỗi lần mở kênh, cùng những tin gửi qua relay khi chưa có kênh. Tổng cộng khoảng 500 đơn vị cho một giờ theo dõi. Đây là ước tính từ mã nguồn và tỷ lệ đo được ở trên. Chưa có phép đo trên relay thật.

## Dành cho agent và lập trình viên

**Mã nguồn**

| Thành phần | Vị trí |
| --- | --- |
| Quy tắc chung, khung dữ liệu, xác nhận, hằng số | `packages/protocol/src/direct.ts` và phần đọc tin `rtc.*` trong `packages/protocol/src/messages.ts` |
| Kênh và cài đặt trên điện thoại | `web/src/remote/direct.ts`, `web/src/remote/direct-prefs.ts`. Tích hợp trong `web/src/remote/live.ts`, giao diện cài đặt trong `web/src/screens/Settings.tsx` |
| Helper | `core/src/direct/` (`mod.rs` xử lý socket, STUN và đầu ra, `api.rs` cung cấp API loopback, `peer.rs` quản lý kênh str0m của một điện thoại, cùng `frames.rs` và `stun.rs`) |
| Mod | `plugin/src/bridge/direct.ts` (khởi chạy helper, trả lời đề nghị và gọi API của helper), `plugin/src/bridge/outbox.ts` (đường truyền của từng bên gửi), `plugin/src/mirror/transport.ts` (tín hiệu và khung dữ liệu), `plugin/src/route.ts` (`/afar status`, `/afar direct`) |

**Định dạng truyền.** Tín hiệu được đóng gói và mã hóa như tin nhắn thông thường. Các loại gồm `rtc.offer {linkId, sdp}`, `rtc.answer {linkId, sdp}`, `rtc.ice {linkId, candidates}` (từ 1 đến 32 dòng ứng viên) và `rtc.bye {linkId?, reason, detail?}`. Lý do đóng có thể là `off`, `unavailable`, `failed` hoặc `closed`. Nếu helper đang chờ được chấp nhận, tin nhắn có thêm `detail: unaccepted` bên cạnh `unavailable`. Điện thoại chưa hỗ trợ chi tiết này vẫn chờ 10 phút. Các tin báo hiệu dùng các khối số thứ tự riêng và luôn đi qua relay. Kênh có nhãn `afar`, bảo đảm tin đến nơi theo đúng thứ tự. Mỗi tin trên kênh có một trong các dạng sau.

- JSON của một gói tin đã mã hóa.
- `{"t":"ack","marks":[[block,seq],...]}`, các mốc xác nhận của 32 khối mới nhất ở bên nhận.
- `{"t":"hb"}`, gửi ít nhất một lần mỗi 2 giây.
- `{"t":"bye"}`.
- Một phần của tin nhắn, `{"t":"p","id","i","n","d"}`.

**Helper.** Lệnh chạy là `afar-core direct --room <id> --parent-pid <pid> [--bind <ip>]... [--stun none|host:port]`. Helper mở một cổng UDP trên địa chỉ của tuyến mặc định (IPv4 và IPv6), hoặc chỉ trên các địa chỉ nêu trong `--bind`. Dòng đầu tiên là `{"type":"ready","port","token","helperVersion","direct":1}`. Sau đó, helper ghi `{"type":"link","peer","linkId","state":"open"|"quiet"|"closed","reason"}` và `{"type":"frame","peer","envelope"}`, kèm một dòng trống mỗi 5 giây. Bên đọc bỏ qua dòng trống. Khi ghi không được nữa, phiên đang đọc đã kết thúc và helper dừng ngay. Nếu không nhận tín hiệu từ điện thoại trong 4 giây, kênh được đánh dấu im lặng (điện thoại gửi tín hiệu cách nhau tối đa 3 giây). Khi nhận lại tín hiệu, kênh trở về trạng thái mở. Sau 15 giây không có tín hiệu, kênh đóng. API loopback chỉ nghe trên 127.0.0.1 và xác thực bằng bearer token.

- `POST /v1/rtc/offer`, `/v1/rtc/ice` và `/v1/rtc/close`. Việc từ chối một đề nghị không ảnh hưởng kênh đang mở. `ice` bỏ qua các dòng ứng viên không dùng được, chẳng hạn tên `.local` của điện thoại, và chỉ trả về 400 khi không có ứng viên nào dùng được.
- `POST /v1/rtc/send` trả về các mốc xác nhận mới nhất của điện thoại, hoặc 409 nếu kênh chưa mở.
- `POST /v1/rtc/ack`.
- `GET /v1/rtc/peers`.
- `POST /v1/heartbeat` được gọi mỗi 5 giây. Helper dừng sau hai phút không nhận được tín hiệu này. Một lần gọi lỗi chưa đủ để dừng helper. Có thể dùng `/v1/shutdown` để tắt.

**Vì sao dùng str0m?** Helper sử dụng [str0m](https://github.com/algesten/str0m) 0.26, một thư viện tách riêng phần vào/ra (sans-IO), hỗ trợ kênh dữ liệu qua SCTP và khởi động lại ICE. Trên Windows (CNG) và macOS, helper dùng cơ chế mật mã có sẵn của hệ điều hành. Trên Linux, backend thuần Rust của str0m cho phép biên dịch chéo các bản musl bằng cargo-zigbuild mà không cần bộ công cụ C. Thiết kế sans-IO phù hợp với helper chạy đơn luồng, cho phép giữ `#![forbid(unsafe_code)]` trong crate và thử kênh hoàn toàn trong bộ nhớ với một đầu str0m thứ hai. webrtc-rs đi kèm bộ xử lý bất đồng bộ và đa phương tiện mà Afar không dùng. str0m làm helper trên Windows tăng khoảng 2,1 MB, lên tổng cộng 4,6 MB khi biên dịch str0m cùng các crate SCTP và DTLS với tùy chọn tối ưu dung lượng. Mã hóa thuần Rust làm tăng thêm khoảng 1,5 MB. Khi biên dịch theo cách này trên Windows, helper có kích thước 6,1 MB. Dự kiến helper trên Linux cũng gần mức 6 MB, nhưng chưa đo trên Linux.

**Kiểm thử**

- `cargo test -p afar-core` kiểm tra khung dữ liệu, STUN, kênh nối với điện thoại mô phỏng trong bộ nhớ (mở kênh, tín hiệu định kỳ và khi mất tín hiệu, đóng kênh, hết thời gian chờ, khởi động lại ICE), cùng tiến trình qua loopback (`core/tests/direct.rs`).
- `packages/protocol/test/direct.test.ts` kiểm tra khung dữ liệu và quy tắc chuyển đường truyền.
- `web/src/remote/direct.test.ts` kiểm tra kênh phía điện thoại bằng RTCPeerConnection giả lập.
- `plugin/tests/direct-link.test.ts` kiểm tra đề nghị kết nối, thao tác tắt, khung dữ liệu, chuyển hàng đợi gửi về relay, gửi lại, kiểm tra lại và tạm dừng, quyết định qua relay, khung đến trong lúc đổi relay và kênh im lặng.

Thử nghiệm trực tiếp nói trên chạy bên ngoài kho mã nguồn. Một script Node khởi chạy helper với `--bind 127.0.0.1 --stun none`, đóng gói mã điện thoại vào một trang được phục vụ bằng cách chặn yêu cầu mạng và điều khiển Chromium không giao diện với `--allow-loopback-in-peer-connection`.
