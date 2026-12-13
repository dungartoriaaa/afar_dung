<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Biểu tượng Afar">

# Afar

### Dùng Claude Code trên điện thoại. Để Claude làm việc ngay trong Chrome của bạn.

Theo dõi trực tiếp các phiên, duyệt lệnh gọi tool và gửi prompt từ bất cứ đâu.<br>
Cho Claude làm việc trong những profile Chrome mà bạn đã đăng nhập.<br>
Không cần đăng nhập trên điện thoại hay đăng nhập lại trong Chrome. Mã hóa đầu cuối, miễn phí và mã nguồn mở.

[![Giấy phép: MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#câu-hỏi-thường-gặp)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#bắt-đầu)
[![9 ngôn ngữ](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../vi/phone-app.md)

<sub>[English](../../README.md) · **Tiếng Việt** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Deutsch](README.de.md) · [Français](README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="Afar trên trình duyệt máy tính và trên điện thoại cùng hiển thị một phiên Claude Code trên DEV-LAPTOP. Hai trong bốn việc đã xong, file src/cart.ts vừa được sửa. Với lệnh npm run migrate:dev, câu hỏi “Chạy lệnh này?” có ba lựa chọn: Có, Có và không hỏi lại, Không.">
</picture>

**[Bắt đầu](#bắt-đầu)** · [Điều khiển từ xa](#điều-khiển-từ-xa-bằng-điện-thoại) · [Chrome](#dùng-claude-ngay-trong-chrome-của-bạn) · [Quyền riêng tư](#quyền-riêng-tư-và-bảo-mật) · [Tài liệu](../vi/README.md) · [Hỏi đáp](#câu-hỏi-thường-gặp) · [Trang web](https://nk-batman21.github.io/afar/vi/)

</div>

<br>

## Vì sao chọn Afar

- **Dùng tiếp các phiên đang có.** Bạn không phải mở thêm app. Afar là một plugin của Claude Code, chạy ngay trong các phiên bạn vẫn mở ở terminal, trong Claude Desktop hay trên máy chủ qua SSH.
- **Không cần đăng nhập trên điện thoại hay đăng nhập lại trong Chrome.** Bạn không cần tài khoản Afar. Trên điện thoại, chỉ cần ghép với máy tính. Claude Code vẫn dùng tài khoản đã đăng nhập trên máy tính. Claude làm việc trong profile Chrome của bạn nên những trang web bạn đã đăng nhập vẫn dùng được ngay. Tiện ích cũng không có tài khoản riêng.
- **Ghép trực tiếp với máy tính.** Quét mã QR rồi gõ mã 6 số trên máy tính là xong. Chỉ những điện thoại và trình duyệt bạn đã duyệt mới thấy được các phiên của máy tính đó.
- **Mã hóa đầu cuối.** Prompt, kết quả, tên file và tên phiên được mã hóa ngay trên máy tính của bạn. Relay ở giữa chỉ chuyển tiếp dữ liệu đã mã hóa.
- **Không cần mở cổng hay dùng VPN.** Máy tính chỉ kết nối ra ngoài. Vì vậy, bạn vẫn có thể kết nối tới laptop ở nhà hay máy chủ nằm sau NAT.
- **Trình duyệt của bạn trên chính máy tính của bạn.** Claude làm việc trong các profile Chrome của bạn trên chính máy tính đó, với nhóm tab riêng, không qua dịch vụ đám mây.

## Điều khiển từ xa bằng điện thoại

Bạn có thể bắt đầu một việc mất nhiều thời gian ở máy tính rồi ra ngoài và tiếp tục xử lý trên điện thoại. Điện thoại hiển thị trực tiếp những gì bạn thấy trong terminal. Khi Claude Code hỏi, bạn có thể trả lời với đúng các lựa chọn như trên máy tính.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="Đoạn minh họa lặp lại: Claude làm việc trên máy tính, còn điện thoại hiển thị trực tiếp cùng một phiên. Khi một lệnh chờ duyệt, người dùng duyệt lệnh ngay trên điện thoại.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="Trên màn hình chính của DEV-LAPTOP, mục Cần bạn có hai phiên, mục Gần đây có năm phiên. Dự án site đang mở rộng, bên dưới có ô để bắt đầu phiên mới."><br><b>Mọi phiên, theo thời gian thực.</b> Trên mỗi máy tính đã ghép, các phiên cần bạn xử lý nằm trên cùng, tiếp theo là các phiên gần đây theo từng dự án.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="Một phiên đang giữa lượt: một kế hoạch, một khối code, một file đã sửa +6 -4, một migration đã chạy, checklist xong 2 trong 4 việc và câu trả lời của Claude đang hiện dần."><br><b>Xem Claude làm việc.</b> Câu trả lời hiện dần ngay khi Claude viết. Bạn thấy Claude đã làm gì ở từng bước và xem được diff mỗi khi Claude sửa file.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="Điện thoại hỏi có cho chạy npm run migrate:dev không. Chạm Có để cho phép một lần, nhấn giữ lựa chọn thứ hai để lưu quy tắc cho dự án này, hoặc chọn Không."><br><b>Duyệt từ bất cứ đâu.</b> Các lựa chọn giữ nguyên câu chữ trong lời nhắc của Claude Code. Câu trả lời đầu tiên có hiệu lực, dù bạn trả lời trên điện thoại hay máy tính.</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="Menu dấu cộng ở ô soạn tin có Thêm ảnh, Thêm tệp (lưu vào uploads/ trong thư mục dự án) và Lệnh /."><br><b>Gửi cả ảnh và file.</b> Bạn có thể gửi ảnh và file tối đa 25 MB. Chúng được lưu vào <code>uploads/</code> trong dự án. Gõ <code>/</code> để chọn lệnh.</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="Menu chọn mô hình ghi Mặc định (khuyên dùng) là Opus 5.5. Opus 5.5 đang được chọn. Bên dưới có Fable 5.2, Sonnet 5.5, Haiku 5.5. Mục Mô hình khác có Opus 5.5 1M và Opus khi lập kế hoạch."><br><b>Các tùy chọn quen thuộc.</b> Chọn mô hình, mức suy luận và chế độ quyền. Xem lượng context đã dùng cùng từng hạn mức của gói và ngày đặt lại.</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="Trên màn hình Bắt đầu ở đâu, bạn có thể chọn thư mục trên DEV-LAPTOP, tạo Thư mục mới hoặc xem danh sách dự án kèm đường dẫn."><br><b>Mở phiên mới.</b> Chọn dự án hoặc thư mục, chọn chế độ rồi đính kèm file vào tin nhắn đầu tiên. Phiên Claude Desktop đang ngủ sẽ thức dậy khi bạn gõ.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="Afar trên trình duyệt máy tính: các phiên được nhóm theo dự án ở thanh bên, phiên đang mở nằm ở giữa với một lệnh chờ duyệt. Bảng Môi trường bên phải hiển thị context và hạn mức, checklist, các file đã đổi và các thao tác với phiên.">
</picture>

<p align="center"><sub>Trên màn hình lớn, Afar có bố cục của một ứng dụng máy tính: các phiên ở thanh bên, cuộc trò chuyện ở giữa, môi trường và file ở bên phải.</sub></p>

### Bạn có thể làm gì

| | |
| --- | --- |
| **Theo dõi** | Xem danh sách phiên theo thời gian thực trên từng máy tính, câu trả lời đang hiện dần, từng bước gọi tool, diff, checklist, các agent và lệnh chạy nền, cùng những file đã đổi. Cuộn lên để tải tin nhắn cũ hơn. |
| **Quyết định** | Cho phép hoặc từ chối bằng đúng các lựa chọn của Claude Code, kể cả lựa chọn không hỏi lại. Trả lời câu hỏi của Claude và duyệt kế hoạch. Khi có lỗi hoặc hết thời gian chờ, yêu cầu không bao giờ tự được duyệt. |
| **Gửi prompt** | Gửi tin nhắn, ảnh, file và lệnh bắt đầu bằng dấu gạch chéo. **Dừng lượt hiện tại** có tác dụng như nhấn Esc trong terminal. Tin nhắn gửi lúc Claude đang làm việc sẽ được xếp hàng chờ, giống như khi bạn gõ trong terminal. Bạn có thể nói thay vì gõ, chính máy tính của bạn chuyển lời nói thành chữ, và nghe đọc to câu trả lời. |
| **Mở và quản lý phiên** | Mở phiên mới trong bất kỳ dự án nào, ở terminal hoặc Claude Desktop. Ghim, đổi tên, lưu trữ, khôi phục và xóa phiên. |
| **Nhận thông báo** | Nhận thông báo đẩy khi Claude cần bạn hoặc đã làm xong. Khóa app bằng Face ID, vân tay hoặc mật mã. |

Xem chi tiết từng màn hình trong [App trên điện thoại](../vi/phone-app.md).

### Những việc vẫn làm trên máy tính

Afar chỉ dùng các chức năng mà Claude Code và Claude Desktop cho phép plugin sử dụng:

- **Đổi chế độ của phiên đang chạy trong terminal.** Từ điện thoại, bạn chỉ có thể chuyển phiên sang chế độ **Lập kế hoạch**. Với Claude Code 2.1.335 trở lên, phiên Claude Desktop có thể chuyển sang bất kỳ chế độ nào Desktop cung cấp. Desktop sẽ yêu cầu bạn xác nhận trên máy tính trước khi chuyển sang chế độ ít hỏi quyền hơn.
- **Chọn chế độ cho phiên mới.** Trong terminal, chế độ **Tự động** và **Bỏ qua mọi quyền** chỉ xuất hiện sau khi bạn đã chấp nhận chế độ tương ứng một lần trong Claude Code. Khi bạn mở phiên từ điện thoại, Claude Desktop chỉ cho dùng chế độ có quyền tối đa bằng phiên đang chạy Afar và không bao giờ mở phiên ở chế độ **Không hỏi**.
- **Cài đặt, plugin, máy chủ MCP và đăng nhập.** Các lệnh thay đổi những mục này và lệnh `/login` chỉ chạy trên máy tính. Bạn cũng cần dùng máy tính để xóa context hoặc dùng Ultraplan khi duyệt kế hoạch.
- **Các lệnh mở bảng trong terminal** như `/usage`, `/cost` và `/stats` không có trên điện thoại. Điện thoại có bảng mức sử dụng riêng. Nếu chỉ gõ `/plan`, phiên sẽ chuyển sang chế độ **Lập kế hoạch**.
- **Lấy lại tin nhắn đang xếp hàng.** Từ Claude Code 2.1.335, tin nhắn gửi giữa lượt được chuyển ngay vào Claude Code. Vì vậy, **Sửa** và **Xóa** chỉ xuất hiện khi máy tính vẫn còn giữ tin nhắn đó.
- **Lưu trữ phiên trong terminal.** Chỉ Claude Desktop có chức năng lưu trữ. Muốn xóa một phiên đang làm việc từ điện thoại, hãy kết thúc phiên đó trên máy tính trước.
- **Chế độ cẩn thận của Chrome** chỉ có thể bật hoặc tắt trên máy tính.

## Dùng Claude ngay trong Chrome của bạn

Nhờ Claude kiểm tra một trang, bấm qua các bước hoặc điền biểu mẫu. Claude dùng chính Chrome trên máy tính đó, trong profile bạn chọn và đã đăng nhập sẵn, với một nhóm tab riêng. Bạn thấy từng thao tác và ảnh chụp màn hình ngay trong phiên, cả trên máy tính lẫn điện thoại.

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="Bên trái, Chrome đang mở trang giá. Hai tab của Claude nằm trong nhóm màu xanh có tên Check pricing (kiểm tra giá). Cửa sổ bật lên của Afar Browser Link hiển thị Đã kết nối. Bên phải, cùng phiên Claude Code trong Afar liệt kê profile đã chọn, trang đã mở, thao tác bấm Yearly để xem giá theo năm và hai ảnh chụp màn hình.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="Một phiên trên điện thoại: Claude chọn profile Chrome có tên Work, mở example.com/pricing, chụp màn hình, bấm Yearly để xem giá theo năm rồi chụp lại."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="Cửa sổ bật lên của Afar Browser Link báo Đã kết nối và cho biết tab này nằm trong nhóm tab của Claude. Bên dưới có nhóm tab theo từng phiên, các công tắc Toàn quyền DevTools và Chế độ cẩn thận, cùng nút Dừng Claude trong trình duyệt này."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="Mở tiện ích trên tab bạn đã mở, chọn phiên Fix checkout flow (sửa quy trình thanh toán) rồi bấm Cho Claude dùng tab này."></td>
</tr>
<tr>
<td valign="top"><b>Từng thao tác hiện ngay trong phiên.</b> Xem Claude đã chọn profile nào, mở trang nào, bấm ở đâu và điền biểu mẫu nào, kèm ảnh chụp màn hình.</td>
<td valign="top"><b>Quản lý ngay trong tiện ích Chrome.</b> Xem nhóm tab của Claude theo phiên, bật tắt Toàn quyền DevTools và Chế độ cẩn thận, hoặc bấm nút dừng Claude trong trình duyệt này.</td>
<td valign="top"><b>Giao tab cho Claude.</b> Trên tab bạn đang mở, chọn phiên rồi bấm một lần. Tab sẽ được thêm vào nhóm của phiên đó.</td>
</tr>
</table>

- **Không cần đăng nhập lại.** Bạn vẫn dùng được các trang web đã đăng nhập trong profile đó. Tiện ích không có tài khoản riêng và cũng không yêu cầu đăng nhập.
- **Claude chọn profile và cho bạn biết đã chọn profile nào.** Nếu bạn chỉ đích danh một profile, chẳng hạn “dùng profile Work của tôi”, Claude sẽ dùng nó làm mặc định trên máy tính đó.
- **Bạn vẫn làm chủ các tab của mình.** Claude dùng nhóm tab riêng, không tự ý di chuyển tab của bạn. Nếu bạn gõ vào tab Claude đang dùng, Claude sẽ chờ đến khi bạn giao lại.
- **Bạn quyết định các thao tác nhạy cảm.** Bạn tự nhập mật khẩu, mã xác nhận và số thẻ. Nếu bật **Chế độ cẩn thận**, Claude sẽ hỏi trước khi vào trang web mới hoặc bấm nút gửi, xóa hay thanh toán. Mặc định chế độ này tắt.
- **Chỉ kết nối cục bộ.** Tiện ích chỉ liên lạc với Afar trên cùng máy tính. Kết nối không qua máy chủ hay dịch vụ đám mây.

Xem cách thiết lập và các quy tắc trong [hướng dẫn Chrome](../vi/chrome.md).

## Bắt đầu

### Cài đặt

Bạn cần Claude Code 2.1.287 trở lên (`claude --version`). Claude Desktop đã có sẵn bản mới hơn.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Mở một phiên Claude Code mới hoặc gõ `/reload-plugins` trong phiên đang mở. Bạn cũng có thể nhờ Claude “cài plugin Afar từ nk-batman21/afar”. Nếu dùng agent hoặc shell khác, bạn có thể xem [Cài đặt bằng agent AI](../vi/agents.md) hoặc cho agent đọc [llms.txt](../../llms.txt).

### Ghép điện thoại

Gõ `/afar`. Trong lần đầu, Afar hỏi điện thoại sẽ kết nối với máy tính này bằng cách nào. Nhấn **Enter** để chọn phương án được khuyên dùng ([nên chọn cách nào?](#điện-thoại-kết-nối-với-máy-tính-bằng-cách-nào)). Quét mã QR bằng điện thoại, rồi gõ mã 6 số hiện trên điện thoại vào máy tính.

Trên iPhone, hãy thêm Afar vào Màn hình chính (**Chia sẻ**, **Thêm vào Màn hình chính**) rồi mở app từ đó để ghép. Thông báo trên iPhone chỉ hoạt động trong app mở từ Màn hình chính. Để ghép trình duyệt máy tính, dùng `/afar pair link` để lấy liên kết dùng một lần.

### Kết nối Chrome

Bước này không bắt buộc. Hãy nhờ Claude “kết nối Chrome của tôi”. Claude sẽ thiết lập helper và cho biết thư mục cần tải ở `chrome://extensions`. Bạn chỉ cần làm một lần cho mỗi profile ([xem các bước](../vi/chrome.md#thiết-lập-một-lần-cho-mỗi-profile-chrome)).

Gặp trục trặc? Gõ `/afar doctor` để kiểm tra bản cài, helper và relay, rồi xem cần sửa gì. Xem thêm trong [Bắt đầu](../vi/getting-started.md).

## Điện thoại kết nối với máy tính bằng cách nào

Điện thoại và máy tính kết nối với nhau qua relay. Relay chỉ thấy các tin nhắn đã mã hóa. Khi mạng cho phép, hai thiết bị kết nối trực tiếp với nhau qua đường truyền mã hóa, bỏ qua relay ([kết nối trực tiếp](../vi/direct-link.md)).

| Relay | Phù hợp khi | Cách thiết lập |
| --- | --- | --- |
| **Chạy trên máy tính này qua Tailscale Funnel** (khuyên dùng) | Dùng hằng ngày, không cần máy chủ | Gõ `/afar relay`. Đăng nhập Tailscale miễn phí một lần, Afar lo phần còn lại ([hướng dẫn](../vi/no-server.md)) |
| **Relay Cloudflare của riêng bạn** | Không cần máy chủ, dùng gói miễn phí | Gõ `/afar relay`, chọn Cloudflare rồi đăng nhập một lần ([hướng dẫn](../vi/deploy.md#thiết-lập-relay-trên-tài-khoản-cloudflare-của-bạn)) |
| **Máy chủ của bạn**, trong mạng riêng hoặc trên Internet | Dùng cho nhóm hoặc trên máy luôn bật | Chạy `afar-core relay serve --team` với khóa truy cập, dùng http thường trong mạng LAN hoặc https sau Caddy ([hướng dẫn từng bước](../vi/self-hosted-relay.md)) |
| **Relay dùng chung của Afar** (thử nghiệm) | Dùng thử nhanh | Không cần thiết lập. Vì mọi người dùng chung nên relay có thể chậm hoặc tạm thời không truy cập được |

Chỉ máy tính của bạn mới có thể tạo phòng trên relay riêng. Relay chạy trên máy tính này dùng khóa bí mật lưu ngay trên máy. Relay trên Cloudflare hoặc trên máy chủ riêng dùng khóa truy cập.

Xem thêm trong [Relay](../vi/relays.md).

## Quyền riêng tư và bảo mật

- **Relay không đọc được phiên của bạn.** Relay thấy địa chỉ IP, thời điểm liên lạc, kích thước tin nhắn và điện thoại nào kết nối với máy tính nào. Relay không thấy nội dung.
- **Afar lưu rất ít dữ liệu.** Khi điện thoại mất kết nối, một hộp thư mã hóa tạm giữ tin nhắn. Phần lớn được giữ một ngày, riêng yêu cầu chờ quyết định được giữ một tuần.
- **Bạn duyệt từng thiết bị.** Để ghép, bạn cần quét mã QR và gõ mã 6 số trên máy tính. Sau đó, bạn có thể gỡ ghép bất cứ lúc nào từ điện thoại hoặc máy tính.
- **Không dùng thông tin đăng nhập Claude.** Afar không bao giờ đọc, gửi hay chuyển tiếp OAuth token hoặc API key của bạn và cũng không tự gọi model.
- **Điện thoại chỉ đưa ra các lựa chọn có trên máy tính.** Với lựa chọn không hỏi lại, bạn cần nhấn giữ một chút để lưu quy tắc lâu dài. Khi chuyển sang chế độ ít hỏi quyền hơn, bạn phải xác nhận trên máy tính.

Xem đầy đủ trong [Quyền riêng tư và bảo mật](../vi/privacy-security.md). Để báo lỗ hổng, xem [SECURITY.md](../../SECURITY.md).

## Cập nhật

Afar kiểm tra phiên bản mới mỗi ngày một lần và báo cho bạn trên máy tính lẫn trong app điện thoại khi có bản mới. Gõ `/afar update`, chạm vào **Cập nhật** trên điện thoại hoặc nhờ Claude “cập nhật Afar”. Afar cập nhật plugin, nạp lại từng phiên đang mở khi phiên đó rảnh, đồng thời cập nhật helper, relay chạy trên máy tính này và tiện ích Chrome. Các thiết bị đã ghép, các phiên và cài đặt của bạn đều được giữ lại. Xem thêm trong [Cập nhật](../vi/updating.md).

## Lệnh

| Lệnh | Tác dụng |
| --- | --- |
| `/afar` | Mở bảng Afar để xem mã QR và mã ghép, thiết bị, thiết lập và tài khoản |
| `/afar pair link` | Tạo liên kết ghép dùng một lần cho trình duyệt |
| `/afar doctor` | Kiểm tra mọi thứ và chỉ ra cần sửa gì |
| `/afar relay` | Chọn hoặc đổi relay. Dùng `/afar relay update` để cập nhật ngay relay trên máy tính này |
| `/afar keep-on` / `keep-off` | Giữ máy tính này kết nối được kể cả khi đã đóng hết cửa sổ Claude Code |
| `/afar chrome connect` | Cho Claude dùng các profile Chrome của bạn |
| `/afar account` | Liệt kê, thêm và đổi tài khoản Claude Code |
| `/afar hide` / `show` | Ẩn một phiên khỏi các điện thoại đã ghép hoặc cho hiện lại |
| `/afar update` | Cập nhật Afar ngay |
| `/afar voice on` | Nhập bằng giọng nói trong app điện thoại, xử lý ngay trên máy tính này; `/afar voice off` để gỡ bỏ |

Bạn hiếm khi phải gõ các lệnh này. Cứ nói bằng lời thường như “ghép điện thoại của tôi”, “kết nối Chrome của tôi” hay “giữ máy chạy khi tôi đi vắng” là được.

## Câu hỏi thường gặp

### Afar tốn bao nhiêu tiền?

Không tốn gì. Afar dùng giấy phép MIT và không tự gọi model. Prompt gửi từ điện thoại dùng Claude y như khi bạn gõ trên máy tính.

### Có cần tài khoản không?

Bạn không cần tài khoản Afar, cũng không phải đăng nhập trên điện thoại hay trong tiện ích Chrome. Claude Code vẫn dùng tài khoản đã đăng nhập trên máy tính. Claude dùng profile Chrome của bạn nên các trang web đã đăng nhập trong profile đó vẫn dùng được ngay. Chỉ khi chọn relay Tailscale hoặc Cloudflare thì mới cần tài khoản của dịch vụ đó.

### Afar hỗ trợ những phiên bản Claude Code nào?

Từ 2.1.287 trở lên, cả trong terminal lẫn Claude Desktop. Điều khiển Chrome cần 2.1.328 trở lên. Đổi chế độ của phiên Claude Desktop từ điện thoại và dùng **Gửi ngay** cần 2.1.335 trở lên.

### Afar khác Remote Control ở chỗ nào?

Remote Control của Claude Code hoạt động qua tài khoản Claude và hiện các phiên trên mọi thiết bị đăng nhập tài khoản đó. Afar ghép từng máy tính với những thiết bị bạn duyệt, không yêu cầu đăng nhập trên điện thoại và còn cho phép điều khiển Chrome trên máy tính đó.

### Máy tính ngủ thì sao?

Claude Code cũng tạm dừng theo. Tin nhắn gửi trong lúc đó được giữ ở dạng mã hóa và sẽ tới nơi khi máy thức dậy.

### Có thể để máy tính chạy nhiều ngày và chỉ dùng điện thoại không?

Được. Gõ `/afar keep-on` để điện thoại vẫn kết nối được khi đã đóng hết cửa sổ Claude Code. Giữ máy tính thức rồi điều khiển từ điện thoại. Trên máy chủ, hãy chạy Claude Code trong `tmux`. Xem [Máy chủ qua SSH](../vi/server.md).

### Có phải học các lệnh của Afar không?

Không. Afar có sẵn skill nên bạn chỉ cần nói “ghép điện thoại của tôi”, “kết nối Chrome của tôi” hay “tôi về nhà đây, cứ để máy chạy”. Claude sẽ hỏi bạn trên máy tính trước khi thay đổi một cài đặt như relay. Bạn chỉ cần tự làm những việc như quét mã QR hay thêm tiện ích Chrome.

### Điện thoại có nhận được code của tôi không?

Điện thoại thấy những gì phiên hiển thị: câu trả lời, từng bước gọi tool cùng kết quả, diff, ảnh và các file dự án trong bảng file. Tất cả đều được mã hóa đầu cuối.

### Afar được kiểm thử những gì, và ở đâu?

Các bài kiểm thử plugin chạy trên Claude Code 2.1.287 và 2.1.335, cùng với các bộ kiểm thử cho app điện thoại, giao thức, relay, helper và tiện ích Chrome. App điện thoại được kiểm tra trên Chromium và WebKit ở chế độ headless, với kích thước màn hình điện thoại và máy tính, bằng cả chín ngôn ngữ. Các phiên thực tế đã được kiểm tra trên Claude Code 2.1.341 ở Linux qua relay tự chạy. Các công cụ thao tác với phiên của Claude Desktop được kiểm thử bằng bản mô phỏng. Các thay đổi mới nhất chưa được kiểm tra trên iPhone thật hay trên macOS.

Xem thêm câu trả lời trong mục [Câu hỏi thường gặp](../vi/faq.md). Nếu gặp sự cố, xem [Xử lý sự cố](../vi/troubleshooting.md) hoặc chạy `/afar doctor`.

## Tài liệu

- **Hướng dẫn:** [Bắt đầu](../vi/getting-started.md) · [App trên điện thoại](../vi/phone-app.md) · [Chrome](../vi/chrome.md) · [Relay](../vi/relays.md) · [Tài khoản](../vi/accounts.md) · [Máy chủ qua SSH](../vi/server.md) · [Cập nhật](../vi/updating.md) · [Câu hỏi thường gặp](../vi/faq.md) · [Xử lý sự cố](../vi/troubleshooting.md) · [Quyền riêng tư và bảo mật](../vi/privacy-security.md)
- **Cho lập trình viên:** [Kiến trúc](../dev/architecture.md) · [Giao thức](../dev/architecture.md#protocol) · [Kiểm thử](../dev/testing.md) · [Phát hành](../dev/releasing.md)
- **Toàn bộ tài liệu bằng 9 ngôn ngữ:** [docs/README.md](../vi/README.md)

## Đóng góp

Báo lỗi, bản sửa lỗi và bài kiểm thử là những đóng góp hữu ích nhất. Nếu muốn thêm tính năng, hãy mở issue trước vì Afar chủ ý giữ phạm vi hẹp. Để báo lỗi bảo mật, hãy làm theo [SECURITY.md](../../SECURITY.md) thay vì mở issue.

```sh
pnpm install
pnpm typecheck
pnpm test
```

Đọc [CONTRIBUTING.md](../../CONTRIBUTING.md) và [Kiểm thử](../dev/testing.md) trước khi mở pull request.

## Giấy phép

[MIT](../../LICENSE). Afar là dự án độc lập, không do Anthropic phát triển hay bảo trợ.

Tác giả có hai lời nhờ, cả hai đều không phải là điều kiện của giấy phép. Mong bạn hỏi tác giả trước khi dùng Afar trong sản phẩm hay dịch vụ của mình. Xin đừng dùng công cụ AI để dịch ngược hay phân tích ngược các bản build của Afar. Toàn bộ mã nguồn đều có ở đây để bạn đọc trực tiếp.
