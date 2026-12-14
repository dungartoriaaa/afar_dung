# Chạy relay ngay trên máy tính, không cần máy chủ

<sub>[English](../no-server.md) · **Tiếng Việt** · [简体中文](../zh-CN/no-server.md) · [日本語](../ja/no-server.md) · [한국어](../ko/no-server.md) · [Español](../es/no-server.md) · [Português (Brasil)](../pt-BR/no-server.md) · [Deutsch](../de/no-server.md) · [Français](../fr/no-server.md)</sub>

Để dùng Afar lâu dài, bạn có thể dùng chính máy tính của mình làm relay. Bạn không cần máy chủ của Afar, tài khoản Cloudflare hay máy chủ riêng, và cũng không phải cài gì trên điện thoại. Chỉ cần tài khoản Tailscale miễn phí, Tailscale trên máy tính và vài phút thiết lập lần đầu. Sau đó relay tự chạy mỗi khi bạn đăng nhập.

Lệnh `afar-core relay serve` chạy nền tại `127.0.0.1:8788` và cung cấp cùng API với relay dùng chung của Afar ([core/README.md](../../core/README.md#home-relay)). [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) cấp địa chỉ công cộng cố định `https://<machine>.<tailnet>.ts.net` với chứng chỉ hợp lệ. Điện thoại truy cập được từ bất cứ đâu như khi mở một trang https. Afar tự chuyển các điện thoại đã ghép sang đó, không cần quét lại. Tin nhắn vẫn được mã hóa đầu cuối như trên mọi relay. Đây cũng là cách nhanh nhất khi không dùng socket của helper. Afar đọc trực tiếp relay của mình tại `127.0.0.1` bằng một yêu cầu mà relay giữ đến khi có tin từ điện thoại. Afar cũng gửi tin tới địa chỉ này nên không cần chờ bộ hẹn giờ hoặc vòng qua Funnel rồi quay lại.

Bạn cần:

- Một [tài khoản Tailscale miễn phí](https://login.tailscale.com/start) và Tailscale trên máy tính này. Điện thoại không cần app Tailscale hay VPN.
- Giữ máy tính thức vì các phiên chạy trên máy đó, giống mọi cách dùng relay khác.
- Claude Code đã cài Afar. Xem [Bắt đầu](getting-started.md#1-cài-đặt).

Nếu chưa có app Tailscale, Afar có thể dùng nút Tailscale tích hợp để đưa relay ra ngoài mạng. Bạn chỉ cần đăng nhập một lần trong trình duyệt. Chọn **On this computer, no server** để dùng cách này khi máy chưa cài app. Xem [hướng dẫn cho nút Tailscale tích hợp](../dev/no-server-embedded.md).

## Tự thiết lập

### 1. Cài Tailscale bằng một lệnh

| Hệ điều hành | Lệnh | Cách đăng nhập sau khi cài |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e` ([Tailscale cho Windows](https://tailscale.com/kb/1022/install-windows)) | Bấm biểu tượng Tailscale trên thanh tác vụ, chọn **Log in** rồi đăng nhập trong trình duyệt |
| macOS | `brew install tailscale && sudo brew services start tailscale` ([cài qua Homebrew](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | Chạy `sudo tailscale up --operator=$USER` rồi đăng nhập trong trình duyệt vừa mở |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh` ([Tailscale cho Linux](https://tailscale.com/kb/1031/install-linux)) | Chạy `sudo tailscale up --operator=$USER` rồi đăng nhập trong trình duyệt vừa mở |

Trong [bảng so sánh các bản macOS](https://tailscale.com/kb/1065/macos-variants), Tailscale chỉ ghi hỗ trợ Funnel cho `tailscaled` mã nguồn mở cài qua Homebrew. Bản App Store và app độc lập không được liệt kê cho tính năng này. Theo Tailscale, bản mã nguồn mở cũng ít được kiểm thử hơn. Nếu app Tailscale hiện tại trên Mac của bạn đã dùng được Funnel, Afar sẽ dùng ngay bản đó. Tùy chọn `--operator=$USER` cho phép tài khoản của bạn mở cổng qua Tailscale mà không cần `sudo` ([tài liệu CLI](https://tailscale.com/kb/1080/cli)).

### 2. Để Afar thiết lập relay

Trong Claude Code, gõ `/afar relay` rồi chọn **On this computer, no server (Tailscale Funnel)**. Bạn cũng có thể bấm **Make it unlimited** ở dòng Relay trong bảng `/afar` (nút sẽ là **Change** khi đã dùng relay riêng), hoặc nhờ Claude chạy relay của Afar ngay trên máy tính. Nếu máy chưa ghép điện thoại, lần gõ `/afar` đầu tiên sẽ hỏi cách kết nối trước khi hiện QR. Chọn phương án trên ngay ở đó. Nếu dùng được, đây là lựa chọn được khuyên dùng và thao tác chọn cũng là xác nhận. Nếu dùng `/afar relay`, hãy xác nhận một lần. Sau đó Afar sẽ:

1. Kiểm tra Tailscale đã đăng nhập và đọc địa chỉ của máy. Nếu Tailscale chưa cài, đã đăng xuất hoặc đang dừng, Afar chỉ ra bước cần thực hiện (cài đặt, đăng nhập hoặc kết nối từ biểu tượng Tailscale) rồi tự tiếp tục khi kết nối được.
2. Sao chép helper sang thư mục riêng và chạy relay tại đó, có thiết lập tự chạy khi đăng nhập. Windows dùng tác vụ theo lịch chạy ngoài Claude Desktop nên vẫn hoạt động sau khi đóng Claude Code. macOS dùng LaunchAgent. Linux dùng dịch vụ systemd của người dùng với chế độ lingering, nên dịch vụ có thể chạy ngay khi khởi động máy, trước khi có người đăng nhập.
3. Chạy `tailscale funnel --bg 8788`. Thiết lập này được giữ qua các lần khởi động lại.
4. Chờ địa chỉ công cộng trả lời rồi chuyển điện thoại sang đó. Lần sau mở Afar, điện thoại sẽ tự chuyển.

### 3. Cho phép Funnel một lần

Lần đầu, Tailscale có thể đưa ra liên kết để bật Funnel cho tailnet của bạn. Afar sẽ hiển thị liên kết đó. Hãy mở và xác nhận. Đây là lần duy nhất bạn cần bấm trong bảng quản trị Tailscale. Thao tác này cũng bật chứng chỉ HTTPS cho tailnet. Afar kiểm tra Funnel mỗi vài giây và tiếp tục khi Funnel hoạt động. Việc cấp chứng chỉ mới có thể mất một phút.

Nếu bạn đã chọn phương án này trong lần gõ `/afar` đầu tiên, mã QR sẽ hiện ngay khi relay trả lời, và điện thoại sẽ ghép trực tiếp qua relay đó. Nếu đã dùng `/afar relay` để thiết lập trước khi ghép, gõ `/afar` rồi quét mã QR để ghép qua relay riêng.

## Nhờ agent thiết lập

Dán đoạn sau vào Claude Code hoặc agent có thể dùng shell như Codex, Cursor. Agent sẽ chỉ ra các bước cần bạn tự làm.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

Bạn cần tự đăng nhập Tailscale, cho phép Funnel một lần, xác nhận khi Afar hỏi và quét mã QR nếu chưa ghép điện thoại.

## Cập nhật

Dịch vụ relay chạy từ các bản sao của `afar-core` và, nếu dùng nút tích hợp, `afar-net` trong thư mục riêng. Nhờ vậy việc tải bản mới không xung đột với chương trình đang chạy. Sau khi Afar cập nhật, phiên Claude Code đầu tiên được mở sẽ so sánh từng bản sao với chương trình Afar đang dùng: bản đã ghim, hoặc bản tại đường dẫn trong `AFAR_CORE_BIN` hay `AFAR_NET_BIN`. Nếu khác, Afar thay bản sao, khởi động lại dịch vụ, giữ nguyên các phòng trong `data` và ghi vào cuộc trò chuyện dòng “Updated the relay on this computer to afar-core <version>.” Mục **Relay update** trong `/afar doctor` hiển thị lần cập nhật gần nhất. Việc này diễn ra dưới nền, không giữ lượt của phiên. Nạp nóng Afar không kích hoạt cập nhật này.

- **Chỉ một phiên thực hiện.** Khi nhiều phiên khởi động cùng lúc, một phiên giữ và gia hạn quyền thực hiện trong kho dữ liệu của Afar trong lúc chờ. Nếu phiên đó kết thúc giữa chừng, phiên khác tiếp quản sau 5 phút.
- **Mỗi chương trình thử một lần.** Nếu không thay được bản sao, relay khởi động lại với bản cũ. Afar chỉ thử lại khi chương trình có thay đổi, chẳng hạn ở lần cập nhật sau hoặc khi bạn build lại tại đường dẫn `AFAR_CORE_BIN`. Để thiết lập lại ngay, gõ `/afar relay`.
- **Chờ lúc ít gián đoạn.** Khởi động lại chỉ khiến các điện thoại đang mở cần vài giây để kết nối lại và không làm gián đoạn tác vụ trên máy tính. Afar chờ đến khi không còn lượt chính của phiên nào đang chạy và truyền nội dung sang điện thoại, cũng không có quyết định hay câu hỏi đang chờ. Agent và lệnh chạy nền không chặn cập nhật. Nếu sau 30 phút vẫn chưa có thời điểm như vậy, Afar cập nhật ở lần kế tiếp không có câu hỏi hoặc quyết định đang chờ. Trên điện thoại đang mở sẽ hiện “Afar đang cập nhật relay trên máy tính của bạn; vài giây nữa sẽ kết nối lại”. Afar dừng relay, chép chương trình mới vào rồi khởi động lại. Trên Windows, Afar có thể phải thử chép lại trong vài giây cho đến khi chương trình cũ nhả file. Nếu phiên kết thúc trước, phiên mở sau sẽ thực hiện.
- **Cập nhật ngay trên máy tính này.** Khi relay mới đang chờ, `/afar doctor` hiển thị trạng thái ở dòng **Relay update**. Bạn có thể tự gõ `/afar relay update` trên máy tính để cập nhật ngay, mỗi lần vẫn chỉ một phiên thực hiện. Chương trình từng cập nhật thất bại cũng được thử lại. Điện thoại, plugin và Claude không thể chạy lệnh này. Hãy chạy một lần sau bản cập nhật tăng mức ưu tiên của relay (cao hơn bình thường trên Windows, launch agent tiêu chuẩn trên macOS) để relay khởi động lại với mức ưu tiên mới. Xem [Cập nhật](updating.md#nếu-chạy-relay-trên-máy-tính-này).
- **Kiểm tra sau khi khởi động lại.** Afar kiểm tra relay ở cả cổng cục bộ và địa chỉ công cộng. Nếu kết nối được trong khoảng một phút, Afar thông báo một dòng. Nếu lâu hơn, Afar báo điện thoại đang kết nối lại rồi thêm một dòng khi kết nối được. Nếu sau bốn phút relay vẫn chưa hoạt động, Afar và `/afar doctor` sẽ hiển thị nguyên nhân và cách sửa.
- **Chương trình ngoài bản Afar kiểm tra.** Afar chỉ chạy chương trình trong `AFAR_CORE_BIN` hoặc `AFAR_NET_BIN` mà không hỏi lại nếu đường dẫn đúng với đường dẫn bạn đã chấp nhận khi thiết lập. Build lại tại đó không cần xác nhận mới vì để sửa được file đã cần quyền của tài khoản. Afar ghi lại SHA-256 của từng bản sao để tham khảo. Với đường dẫn mới, Afar hỏi một lần trên máy tính. Điện thoại có thể hiển thị câu hỏi nhưng không thể trả lời. Nếu bạn từ chối, hoặc helper đang chạy dưới nền qua chế độ keep-on nên không ai trả lời được, relay giữ bản sao hiện tại và `/afar doctor` nêu lý do.
- **Chỉ áp dụng cho dịch vụ Afar tự cài.** Afar chỉ cập nhật khi chính nó đã thiết lập relay trên máy này và các file dịch vụ vẫn ở đúng vị trí. Afar không can thiệp relay chạy trong Docker.

## Tải app từ địa chỉ riêng của máy tính

Khi dùng relay trên máy tính này, điện thoại cũng tải app ngay từ địa chỉ của bạn. Mã QR mở `https://<machine>.<tailnet>.ts.net/` do cùng helper phục vụ với relay, nên bạn không còn phụ thuộc vào địa chỉ app của Afar. Không cần bật thêm tùy chọn nào.

1. Thiết lập relay như trên nếu relay chưa chạy.
2. Gõ `/afar`. Nếu đang hiện QR, chọn **New code**. Bên dưới QR, bảng báo “The app now loads from your own address: `<machine>.<tailnet>.ts.net`”.
3. Quét mã bằng camera điện thoại rồi ghép như bình thường. Trên iPhone, thêm Afar từ địa chỉ này vào Màn hình chính (Chia sẻ, rồi Thêm vào Màn hình chính) để nhận thông báo.

Điện thoại đã ghép qua địa chỉ app cũ của Afar sẽ tự chuyển relay và vẫn hoạt động. Nếu cũng muốn cài app từ địa chỉ riêng, hãy mở địa chỉ đó trên điện thoại, thêm vào Màn hình chính rồi ghép bằng mã mới. Sau đó, xóa mục thiết bị cũ trong thẻ Devices của `/afar`.

Một số trục trặc thường gặp:

- **Mã QR vẫn mở `afar-app.afarhq.workers.dev`.** Helper đang chạy relay là phiên bản cũ. Mở phiên Claude Code mới để Afar tự cập nhật relay (xem mục Cập nhật) hoặc thiết lập relay lại bằng `/afar relay`. Nếu bạn đã đặt `AFAR_APP_ORIGIN`, giá trị đó được ưu tiên.
- **Trang mở nhưng báo không kết nối được tới relay.** Kiểm tra địa chỉ từ bên ngoài mạng. Lệnh `curl https://<machine>.<tailnet>.ts.net/v1/info` cần trả về trường `"app"`. Nếu Funnel đang tắt, `/afar relay` sẽ hiển thị liên kết để bật.
- **Trang trắng hoặc báo lỗi chứng chỉ ngay sau khi thiết lập.** Chứng chỉ Funnel mới có thể mất một phút mới dùng được. Hãy tải lại trang.
- **Sau này bạn chuyển sang relay khác.** Điện thoại đã cài app từ địa chỉ này vẫn hoạt động chừng nào máy tính còn phục vụ app. Sau khi tắt relay tại đây, điện thoại chạy bản đã lưu và không nhận bản cập nhật cho đến khi ghép lại từ địa chỉ mới.

## Giới hạn

- **Máy tính phải bật và thức.** Như mọi phương án khác, máy đang ngủ không thể chạy phiên hoặc trả lời điện thoại. Yêu cầu cần quyết định chờ trên máy tính tới khi máy thức.
- **Điều khoản của Funnel.** Funnel có trong tất cả các gói Tailscale, gồm gói Personal miễn phí dành cho mục đích phi thương mại ([bảng giá](https://tailscale.com/pricing)). Băng thông qua Funnel chịu giới hạn mà người dùng không thể cấu hình và Tailscale không công bố con số cụ thể ([Funnel](https://tailscale.com/kb/1223/funnel)). Afar chủ yếu truyền văn bản đã mã hóa, khoảng vài MB cho mỗi giờ theo dõi. Funnel chỉ hoạt động qua TLS ở cổng 443, 8443 hoặc 10000.
- **Dùng cho nhóm.** Gói Tailscale miễn phí dành cho cá nhân. Nhóm hoặc công ty cần gói trả phí hoặc có thể dùng relay khác trên tài khoản Cloudflare hay máy chủ riêng ([hướng dẫn triển khai](deploy.md#relay-riêng)).
- **Địa chỉ được công khai.** Chứng chỉ Funnel đưa tên `<machine>.<tailnet>.ts.net` vào nhật ký minh bạch chứng chỉ công cộng ([HTTPS trong Tailscale](https://tailscale.com/kb/1153/enabling-https)). Relay chỉ lưu bản mã và giá trị băm của token. Chỉ chương trình chạy ngay trên máy tính và đọc được bí mật trong thư mục dữ liệu của relay mới tạo được phòng. Yêu cầu đến qua Funnel hoặc đầu vào khác không đọc được bí mật, nên người lạ biết địa chỉ cũng không lưu được gì.
- **Mỗi máy tính có một relay riêng** để phục vụ các điện thoại đã ghép với máy đó. Máy tính khác của bạn chạy relay của riêng nó.
- **Không có TURN.** Relay này không cấp thông tin truy cập TURN. Lưu lượng đi qua relay như khi dùng relay chung.

## Tắt relay

Gõ `/afar relay off` hoặc nhờ Claude tắt relay Afar trên máy tính này. Công cụ `net_setup` với `way: "off"` sẽ hỏi bạn trước. Afar từ chối tắt khi điện thoại vẫn dùng relay này. Khi đã có thể tắt, Afar gỡ phần tự khởi động của relay và nút Tailscale tích hợp, dừng cả hai, xóa đúng ánh xạ Funnel mà Afar đã tạo rồi hỏi có đăng xuất nút tích hợp khỏi Tailscale không. Các phòng vẫn nằm trong `~/.claude/afar-relay/data` đến khi bạn xóa thư mục đó.

Nếu bạn chuyển điện thoại sang relay khác (gõ `/afar relay` rồi chọn **Go back to the shared relay**, dùng `/afar relay reset` hoặc chọn relay bất kỳ), relay cũ sẽ tự tắt. Nếu không có điện thoại nào cần nhận thông báo chuyển, nó tắt ngay. Nếu có, nó chờ từng điện thoại mở Afar và chuyển xong, tối đa 7 ngày. Điện thoại chưa mở trong khoảng đó phải ghép lại. Lệnh `/afar relay off` không chờ như vậy.

Bạn cũng có thể tắt thủ công sau khi các điện thoại đã dùng relay khác. Trong các lệnh dưới đây, `dir` là thư mục `afar-relay` bên trong thư mục cấu hình Claude Code. Thư mục cấu hình mặc định là `~/.claude` trừ khi đã đặt `CLAUDE_CONFIG_DIR`.

**Windows (PowerShell).** Dừng tác vụ theo lịch không dừng tiến trình mà tác vụ đã khởi chạy, nên cần kết thúc các tiến trình đó:

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** Nếu chỉ chạy `launchctl bootout`, file LaunchAgent vẫn còn và relay sẽ chạy lại vào lần đăng nhập sau:

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux (dịch vụ systemd của người dùng)**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

Khi thiết lập, Afar bật lingering (`loginctl enable-linger`) nếu tính năng này chưa bật, để các dịch vụ của bạn vẫn chạy sau khi đăng xuất. Có thể tắt bằng `loginctl disable-linger "$USER"` nếu trước đó bạn không bật và không còn dịch vụ nào cần. Chế độ keep-on của chính Afar (`afar-host.service`) cần tính năng này.

**Funnel khi dùng app Tailscale.** Lệnh `tailscale serve status` hiển thị ánh xạ của Afar từ `https://<machine>.<tailnet>.ts.net` sang `http://127.0.0.1:8788`. Chỉ gỡ ánh xạ đó bằng lệnh tương ứng với lệnh `tailscale funnel --bg 8788` mà Afar đã chạy:

```sh
tailscale funnel --https=443 off
```

Tránh dùng `tailscale funnel reset` vì nó xóa cả các thiết lập Serve và Funnel khác trên máy tính ([tài liệu CLI](https://tailscale.com/kb/1311/tailscale-funnel)). Khi dùng nút tích hợp, chỉ cần dừng nút là Funnel của nó cũng dừng.

**Đăng xuất nút tích hợp** là tùy chọn. Sau khi đăng xuất, lần thiết lập tiếp theo sẽ cần đăng nhập lại. Làm xong các bước ở trên, vào thư mục relay và chạy `afar-net logout --state <dir>/net` như trong [hướng dẫn](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell). Lệnh sẽ từ chối nếu nút vẫn đang chạy.
