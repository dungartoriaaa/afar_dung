# Triển khai relay và app điện thoại

<sub>[English](../deploy.md) · **Tiếng Việt** · [简体中文](../zh-CN/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [Português (Brasil)](../pt-BR/deploy.md) · [Deutsch](../de/deploy.md) · [Français](../fr/deploy.md)</sub>

Afar có hai thành phần cần đưa lên internet. Cả hai đều chạy được trên gói miễn phí của Cloudflare. Relay là một Worker dùng Durable Objects. App điện thoại gồm các file tĩnh do một Worker khác phục vụ từ origin riêng. Bạn không cần chạy thêm thành phần nào ở nơi khác.

Phần đầu dành cho người muốn thiết lập relay riêng, dù tự làm hay nhờ một agent AI. Phần còn lại dành cho người phụ trách vận hành relay dùng chung và app điện thoại.

## Relay riêng

Relay chung của Afar đang trong giai đoạn thử nghiệm, dành cho người muốn dùng thử nhanh. Bạn mất khoảng một phút để ghép và không cần cài gì thêm. Relay chạy trên gói Cloudflare miễn phí dùng chung cho mọi người nên có thể chậm hoặc tạm thời không truy cập được. Hạn mức mỗi ngày được chia cho các máy tính. Khi một máy dùng hết phần của mình, các điện thoại đang mở app sẽ tạm ngừng nhận nội dung trực tiếp từ máy đó. Trạng thái phiên, quyết định, câu trả lời và tin nhắn từ điện thoại vẫn được gửi. **Khi dùng Afar ngoài mục đích thử nghiệm, hãy thiết lập relay riêng.** Relay riêng cũng miễn phí, chỉ các máy tính của bạn mới dùng được và bạn có thể thiết lập ngay từ Afar trong một bước.

Có hai cách được khuyên dùng chỉ cần máy tính này và một tài khoản miễn phí. **Chạy ngay trên máy tính, không cần máy chủ riêng.** Máy tính tự chạy relay và dùng Tailscale Funnel để điện thoại truy cập từ bên ngoài. Đây là cách ổn định nhất, không tốn hạn mức Cloudflare. Bạn chỉ cần tài khoản Tailscale miễn phí và cài Tailscale trên máy tính. Không cần cài gì trên điện thoại. Cũng như các cách khác, máy tính phải đang thức. Xem [hướng dẫn theo hệ điều hành, giới hạn của Funnel và câu lệnh để nhờ agent thiết lập](no-server.md). **Dùng relay Cloudflare miễn phí của riêng bạn.** Afar triển khai relay vào tài khoản của bạn trong khoảng hai phút (xem bên dưới). Với nhóm làm việc hoặc máy luôn bật, có thể dùng máy chủ chạy Docker.

### Cách khuyên dùng: thiết lập ngay từ Afar

Trên máy chưa ghép điện thoại, lần đầu gõ `/afar`, bạn sẽ thấy câu hỏi **How should your phone reach this computer?** trước khi mã QR xuất hiện. Afar ưu tiên relay riêng: lựa chọn đầu tiên là chạy relay trên máy tính này qua Tailscale Funnel nếu có thể, hoặc dùng relay Cloudflare của bạn nếu máy không chạy được relay qua Funnel. Relay chung thử nghiệm của Afar nằm cuối danh sách. Chọn cách nào, Afar cũng thực hiện bước tương ứng bên dưới rồi tạo mã QR trên chính relay bạn chọn. Sau khi ghép, bạn có thể nhấn **Make it unlimited** ở dòng **Relay** trong bảng `/afar` (hiện sau khi ghép và trong tab **Setup**), gõ `/afar relay` hoặc bảo Claude “thiết lập relay Afar riêng cho tôi”. Claude sẽ gọi tool `relay_setup` của mod. Afar hiển thị relay đang dùng và hạn mức đã dùng trong ngày, rồi hỏi bạn muốn làm gì. Afar chỉ bắt đầu sau khi bạn đồng ý.

| Lựa chọn | Bước tiếp theo |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)**<br>Chạy trên máy tính này qua Tailscale Funnel, không cần máy chủ riêng (luôn đứng đầu) | Khi bạn đã đăng nhập Tailscale và xác nhận, Afar chạy `afar-core relay serve` trên máy này, đặt cho relay tự chạy mỗi lần đăng nhập, dùng `tailscale funnel --bg 8788` để điện thoại truy cập từ bên ngoài rồi chuyển các điện thoại sang `https://<machine>.<tailnet>.ts.net`. Nếu chưa có Tailscale, Afar hiện lệnh cài cho hệ điều hành của bạn. Nếu chưa đăng nhập, Afar chỉ cách đăng nhập. Nếu Funnel đang tắt, Afar hiện link để bật. Xem [hướng dẫn Tailscale Funnel](no-server.md). |
| **Run my own relay here, reachable through my Tailscale**<br>Chạy relay tại đây và truy cập qua Tailscale của bạn (khi tìm thấy Docker và Tailscale đang chạy) | Làm theo [hướng dẫn cho máy chủ](#máy-chủ-riêng-hoặc-máy-tính-luôn-bật) để chạy relay Docker với file biến môi trường chứa khóa. Chọn Tailscale Funnel để cấp địa chỉ HTTPS cho relay. |
| **Run my own relay here**<br>Chạy relay tại đây (có Docker nhưng không có Tailscale) | Làm theo [hướng dẫn cho máy chủ](#máy-chủ-riêng-hoặc-máy-tính-luôn-bật) để chạy container với file chứa khóa, rồi nhập địa chỉ HTTPS của relay trong mục **Other**. |
| **My own Cloudflare relay (free, about 2 minutes)**<br>Relay Cloudflare riêng (miễn phí, khoảng hai phút) | Sau khi bạn đồng ý, Cloudflare mở trong trình duyệt để bạn đăng nhập. Afar triển khai relay vào tài khoản của bạn, đặt khóa truy cập cho relay, kiểm tra rồi chuyển các điện thoại sang đó. Chi tiết ở bên dưới. |
| **My own server or always-on computer**<br>Máy chủ riêng hoặc máy tính luôn bật (khi không tìm thấy Docker trên máy này) | Afar hướng dẫn các bước trên máy chủ rồi yêu cầu bạn nhập địa chỉ, như mô tả bên dưới. |
| Bạn đã có địa chỉ relay | Nhập địa chỉ trong mục **Other**. |
| **Keep the shared relay**<br>Tiếp tục dùng relay chung | Giữ nguyên cấu hình hiện tại. |

Afar kiểm tra xem địa chỉ có trả lời `GET /v1/info` đúng như một relay Afar cho phép app điện thoại kết nối hay không, rồi chuyển các điện thoại sang đó. Lần tới khi mở Afar, điện thoại sẽ tự chuyển mà không cần quét lại. Xem [cách chuyển relay](../dev/architecture.md#self-hosting). Điện thoại không mở app trong vòng 7 ngày sẽ phải ghép lại. `/afar relay use <https address>` và `/afar relay reset` (về relay chung) cũng chuyển relay nhưng không hỏi bạn chọn cách nào. Khi các điện thoại đã dùng relay do `AFAR_RELAY_URL` chỉ định, biến này được ưu tiên hơn các thiết lập trên (xem bên dưới).

### Dùng app điện thoại trên tên miền riêng

Relay riêng phục vụ cả app điện thoại, nên mã QR sẽ mở app ngay tại địa chỉ của relay (`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, tên miền của máy chủ hoặc `https://<machine>.<tailnet>.ts.net`). Bạn không phụ thuộc vào app do Afar lưu trữ. Đây là cùng một bản build, được triển khai cùng relay và không cần cấu hình thêm. Xem [cách relay phục vụ app](../dev/architecture.md#the-app-on-a-relay-of-your-own).

1. Thiết lập relay ngay trong Afar, chạy `pnpm deploy:own-relay --access-key` hoặc dùng image Docker với file chứa khóa.
2. Gõ `/afar` hoặc nhấn **New code**. Dưới mã QR, bảng Afar sẽ hiện dòng **The app now loads from your own address: &lt;host&gt;** để cho biết app đã dùng địa chỉ riêng của bạn.
3. Quét mã và ghép thiết bị. Trên iPhone, mở Afar từ địa chỉ này rồi thêm vào màn hình chính.

Điện thoại đã ghép vẫn dùng địa chỉ đã cài app và tự chuyển theo relay như trước. Nếu muốn cài Afar từ địa chỉ mới, mở địa chỉ đó trên điện thoại, thêm app vào màn hình chính rồi ghép bằng mã mới. Mọi relay mà Afar thiết lập sau này cũng cho phép những điện thoại đã ghép kết nối.

Khi gặp sự cố, hãy kiểm tra theo hiện tượng sau.

- **Mã QR vẫn mở app do Afar lưu trữ.** Chạy `curl <relay>/v1/info` và kiểm tra xem có `"app"` không. Nếu thiếu, có thể Afar đã triển khai relay Cloudflare không kèm app vì helper chưa sẵn sàng (Afar đã báo một dòng, hãy thiết lập lại), image Docker quá cũ (tải lại image) hoặc relay nằm ở một đường dẫn con sau proxy (app cần nằm ở gốc địa chỉ). Nếu đã đặt `AFAR_APP_ORIGIN`, biến này sẽ được ưu tiên.
- **App báo `origin-refused` trên máy chủ sau proxy.** Proxy phải chuyển tiếp header `Host` ban đầu hoặc đặt `X-Forwarded-Host`. Caddy thực hiện cả hai. Với nginx, thêm `proxy_set_header Host $host;`.
- **Khi chuyển điện thoại sang relay tự chạy, Afar báo “does not let the phone app in”.** Trên relay, đặt `ALLOWED_APP_ORIGINS` thành danh sách Afar hiển thị (địa chỉ của app do Afar lưu trữ và các địa chỉ đã dùng để ghép điện thoại, ngăn cách bằng dấu phẩy), sau đó thử lại.

### Thiết lập relay trên tài khoản Cloudflare của bạn

Afar chép relay đi kèm vào thư mục dữ liệu của plugin. Relay này dùng cùng Worker với relay chung, được đóng gói trong thư mục `relay-bundle/` của plugin cùng với `wrangler.toml`, hai Durable Objects và cấu hình migration tương ứng. Relay riêng không chia hạn mức theo máy tính. Afar chạy Wrangler, công cụ của Cloudflare, trong thư mục dữ liệu bằng `npx --yes --ignore-scripts wrangler@4.164.0`. Đây chính là bản được ghim trong `relay/package.json`. Quá trình tải không chạy script cài đặt của bất kỳ gói nào vì bước triển khai không cần đến chúng.

1. Afar chạy `wrangler deploy` với tên riêng gồm `afar-relay-` và sáu chữ cái hoặc chữ số. App điện thoại đi cùng Worker dưới dạng file tĩnh do helper của Afar ghi ra từ bản build tích hợp sẵn. Nếu Wrangler chưa đăng nhập, `wrangler login` sẽ mở Cloudflare trong trình duyệt. Sau khi bạn đăng nhập hoặc tạo tài khoản miễn phí, Afar sẽ triển khai lại. Wrangler tự giữ thông tin đăng nhập. Afar không đọc, in hay lưu thông tin đó.
2. Nếu có nhiều tài khoản Cloudflare, Afar sẽ hỏi bạn muốn dùng tài khoản nào. Tài khoản chưa từng triển khai Worker cần có tên `workers.dev` miễn phí trước. Afar đưa bạn tới trang Cloudflare để chọn tên rồi triển khai lại.
3. Afar đọc địa chỉ `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev` do Wrangler in ra, chờ relay phản hồi rồi kiểm tra khóa truy cập. Địa chỉ `workers.dev` mới có thể mất vài phút mới truy cập được. Lần đầu thiết lập, Afar tạo khóa, lưu vào biến bí mật `RELAY_ACCESS_KEY` của Worker và chờ `/v1/info` trả về `"keyRequired": true`. Sau đó Afar lưu khóa trên máy tính này rồi chuyển các điện thoại sang relay mới. Khi cập nhật, nếu relay yêu cầu khóa và Afar đã có khóa đó, Afar sẽ giữ lại khóa cũ. Các phòng hiện có vẫn dùng token riêng.
4. Thông tin đăng nhập Wrangler được giữ trên máy tính này và cho phép quản lý toàn bộ tài khoản Cloudflare của bạn. Afar chỉ cần đến lần nữa khi cập nhật relay, nên ở bước cuối, nó chỉ cách đăng xuất Wrangler bằng `npx --yes --ignore-scripts wrangler@4.164.0 logout`.

Bạn cần Node 22 trở lên. Nếu thiếu, Afar thông báo và đưa ra hai lựa chọn: nút [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) (dùng được khi kho mã đã công khai) và cách chạy bằng Docker. Thiết lập lại sẽ cập nhật chính Worker đó lên bản relay đi kèm Afar.

Gói Cloudflare miễn phí đặt lại hạn mức hằng ngày lúc 00:00 UTC. Mỗi ngày bạn có 100.000 yêu cầu Worker ([giới hạn Workers](https://developers.cloudflare.com/workers/platform/limits/)). Durable Objects có 100.000 yêu cầu, 13.000 GB-giây thời gian chạy, 5 triệu dòng đọc và 100.000 dòng ghi mỗi ngày, cùng 5 GB lưu trữ ([bảng giá Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Khi vượt hạn mức, yêu cầu sẽ thất bại cho đến lần đặt lại tiếp theo, không phát sinh phí. Toàn bộ hạn mức dành cho bạn, khoảng gấp ba phần của một máy tính trên relay dùng chung. Gói Workers Paid không giới hạn theo ngày và cấp hạn mức tháng cao hơn (xem hai trang trên). Máy chủ riêng không chịu hạn mức của Cloudflare. Relay theo dõi hạn mức hằng ngày qua `DAILY_REQUEST_BUDGET` và cảnh báo từ 80%.

### Máy chủ riêng hoặc máy tính luôn bật

Thực hiện phần đầu trên máy chủ và phần sau trên máy tính đang dùng Afar.

**Trên máy chủ** (bất kỳ máy nào luôn bật và có Docker):

1. Trong thư mục do bạn quản lý, tạo một file riêng để lưu khóa. Chỉ cần tạo một lần và giữ lại file để cập nhật relay.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   Khởi chạy relay với file vừa tạo. Relay chỉ lắng nghe ở cổng 8787 trên chính máy đó, lưu dữ liệu trong volume và tự chạy lại sau khi máy khởi động lại.

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   Image được phát hành cùng mỗi bản relay (xem bên dưới). Trước bản phát hành đầu tiên, hãy build image từ bản mã nguồn bằng `docker build -f relay/Dockerfile -t afar-relay .`.

2. Cấp cho relay một địa chỉ HTTPS cố định bằng một trong các cách sau.

   - **Caddy** với tên miền có bản ghi DNS trỏ tới máy chủ. Mở cổng 80 và 443 rồi chạy `caddy reverse-proxy --from relay.example.com --to localhost:8787`. Caddy tự lấy chứng chỉ. Bạn cũng có thể dùng reverse proxy khác hỗ trợ chuyển tiếp WebSocket.
   - **Cloudflare Tunnel có tên** trên tên miền của bạn (tên miền phải nằm trên Cloudflare). Trong bảng điều khiển, tạo tunnel có hostname công khai trỏ tới `http://localhost:8787`, rồi chạy lệnh `cloudflared tunnel run --token <token>` mà Cloudflare hiển thị. Xem [cách tạo tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/).
   - **Tailscale Funnel** cấp tên `*.ts.net` cố định mà không cần tên miền riêng. Chạy `tailscale funnel --bg 8787`. Bạn phải bật HTTPS và thuộc tính `funnel` cho tailnet của mình. Xem [Tailscale Funnel](https://tailscale.com/kb/1223/funnel).

   Tránh dùng quick tunnel (`cloudflared tunnel --url`, địa chỉ `trycloudflare.com`). Địa chỉ này đổi mỗi lần khởi chạy, khiến điện thoại mất kết nối tới relay sau khi khởi động lại. Xem [giới hạn của quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/).

3. Kiểm tra xem `/v1/info` tại địa chỉ HTTPS có trả về `"keyRequired": true` hay không. Sao chép địa chỉ relay, chẳng hạn `https://relay.example.com` hoặc `https://<machine>.<tailnet>.ts.net`.

**Trên máy tính có Afar**, mở `/afar relay` rồi nhập địa chỉ trong mục **Other**. Khi Afar hỏi khóa, nhập phần giá trị sau `RELAY_ACCESS_KEY=` trong file `relay.env` trên máy chủ. Điện thoại sẽ tự chuyển.

Máy chủ riêng không chịu hạn mức Cloudflare. Image tắt giới hạn theo ngày của relay và theo máy tính (`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`), nên các yêu cầu không phải chờ hạn mức được đặt lại. Nếu nhóm chỉ cần một máy chủ, [afar-core](#relay-cho-nhóm-trên-máy-chủ-riêng) tốn ít tài nguyên hơn.

### Trong mạng công ty không có tên miền

Để thử nghiệm, bạn có thể chạy relay trên máy chủ nội bộ tại `http://<private-ip>:<port>`, không cần tên miền hay chứng chỉ. Các máy chủ làm việc trỏ tới relay này. Điện thoại và laptop cùng mạng mở app từ địa chỉ đó. Tin nhắn vẫn được mã hóa đầu cuối nhưng bản thân trang web không được bảo vệ. Thông báo, cài app, quét bằng camera trong app, khóa bằng passkey và sử dụng ngoại tuyến đều cần HTTPS. Xem [cách thiết lập trên mạng riêng](private-network.md) để biết các địa chỉ Afar chấp nhận qua HTTP thường và cách chuyển sang HTTPS.

### Giới hạn quyền tạo phòng bằng khóa truy cập

Mọi relay riêng đều yêu cầu khóa khi máy tính tạo phòng. Điện thoại dùng vé ghép thiết bị và token của phòng. Những phòng tạo trước khi đặt khóa vẫn hoạt động.

- **Trên máy tính này, khi dùng Tailscale Funnel**, Afar tạo một khóa bí mật cục bộ. Chỉ chương trình gửi khóa trực tiếp đến cổng loopback trên máy mới tạo được phòng. Relay từ chối yêu cầu tạo phòng chuyển tiếp qua Funnel.
- **Trong tài khoản Cloudflare của bạn**, Afar đặt và lưu khóa bí mật của Worker khi thiết lập. Nếu tự triển khai từ bản sao của kho mã, hãy dùng `pnpm deploy:own-relay --access-key` cho lần đầu. Lệnh chỉ in khóa một lần trong terminal của bạn. Nếu triển khai Worker thủ công, hãy đặt `RELAY_ACCESS_KEY` bằng `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` trong tài khoản sở hữu Worker.
- **Trên máy chủ của bạn**, Docker đọc khóa từ file biến môi trường riêng ở trên. Lệnh `afar-core relay serve --team` yêu cầu `RELAY_ACCESS_KEY` ngay khi khởi động. Nếu dùng trình cài đặt relay cho nhóm, trình cài đặt sẽ tạo khóa cho bạn.

Với máy chủ riêng hoặc Worker triển khai thủ công, hãy mở `/afar relay` trên từng máy tính và nhập địa chỉ trong mục **Other**. Khi `GET /v1/info` trả về `"keyRequired": true`, Afar sẽ hỏi khóa trên máy tính đó. Nếu dùng `relay_setup`, hãy nhập khóa trong hộp thoại của Afar. Để thiết lập tự động, đặt cả `AFAR_RELAY_URL` và `AFAR_RELAY_KEY` trong môi trường riêng của máy tính.

**`AFAR_RELAY_KEY`** là khóa truy cập của relay do `AFAR_RELAY_URL` chỉ định và chỉ được gửi tới đúng relay đó. Nếu thiết lập máy chủ bằng `--relay <url> --relay-key <key>`, script truyền địa chỉ và khóa cho Claude Code qua hai biến này. Afar giữ khóa nhập trong `/afar relay` ở kho riêng, cạnh token của phòng và theo từng địa chỉ relay. Khóa chỉ được gửi khi máy này tạo phòng trên relay đó (khi ghép lần đầu ở đó, chuyển relay hoặc khôi phục phòng). Khóa không được đưa vào mã QR, link ghép, điện thoại, lịch sử hội thoại hay nhật ký.

Nếu relay từ chối khóa, Afar dừng tạo phòng, xóa khóa đã lưu và in một dòng chỉ cách nhập lại. Relay so sánh khóa trong thời gian hằng định và trả về `401` với `relay-key-required` nếu thiếu khóa, hoặc `relay-key-wrong` nếu sai. Khi một địa chỉ vượt số lần tạo phòng trong một giờ, relay trả về `429 rate-limited` cho tới hết giờ đó. Với relay có khóa, giới hạn mặc định là 600 lần mỗi giờ, đủ để nhiều máy trong văn phòng dùng chung một địa chỉ mạng. `RELAY_ROOMS_PER_HOUR` đặt giới hạn này, giá trị 0 nghĩa là không giới hạn. Worker tính cả các lần gửi sai khóa. `afar-core relay serve` còn chặn một địa chỉ sau 12 lần gửi sai khóa trong một giờ. Để đổi khóa, đặt khóa mới trên relay rồi cấp lại cho từng máy tính. Phòng hiện có tiếp tục dùng token riêng.

### Relay cho nhóm trên máy chủ riêng

Với nhóm dùng chung một máy chủ nội bộ, hãy chạy `afar-core relay serve --team`. Đây là một chương trình 5 MB, không cần Docker hay môi trường chạy riêng. Relay lưu các phòng trong một thư mục và phục vụ app điện thoại tích hợp sẵn ngay tại địa chỉ của nó. Khi thử trong mạng văn phòng, dùng `http://<private IP>:<port>`. Sau đó có thể đặt cùng relay này sau Caddy và dùng HTTPS trên tên miền riêng. Điện thoại sẽ tự chuyển theo.

1. **Chọn cấu hình máy.** Trong [phép đo trên laptop](../dev/architecture.md#many-computers-on-one-relay), 200 máy tính cùng truyền trực tiếp đến 3 điện thoại mỗi máy chỉ dùng 0,34 nhân CPU và 21 MB RAM (cao nhất 29 MB). 50 máy dùng 0,09 nhân và 12 MB. Mỗi socket mở tốn khoảng 15 KB và chiếm một mục trong giới hạn số file đang mở. Mỗi phòng đang hoạt động chiếm thêm một mục. Với 30 đến 40 người dùng thường xuyên ở tải cao, một máy ảo nhỏ là đủ: 1 vCPU, 512 MB RAM và 2 GB ổ đĩa. Hộp thư mỗi phòng tối đa 20 MB. Khi điện thoại đang theo dõi, hầu như không có dữ liệu nào cần lưu. Dùng Linux có systemd, kiến trúc x86-64 hoặc ARM64.
2. **Chuẩn bị afar-core cho Linux.** Script bên dưới tải đúng bản được ghim và kiểm tra SHA-256. Khi script chưa ghim bản phát hành `core-v*` đầu tiên, hãy tự build chương trình có tích hợp app rồi truyền đường dẫn vào script. Chạy `pnpm -C packages/protocol build && pnpm -C web build`, sau đó `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl` (hoặc `aarch64-unknown-linux-musl`), rồi chép `target/<target>/release/afar-core` lên máy chủ.
3. **Chạy script** từ bản mã nguồn trên máy chủ với quyền root. Khi thử nghiệm, dùng địa chỉ riêng của máy chủ.

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   Nếu không có `--bind`, script dùng địa chỉ riêng của giao diện mà máy chủ dùng để gửi lưu lượng ra ngoài. `--bind 0.0.0.0` lắng nghe trên mọi địa chỉ nhưng vẫn công bố địa chỉ riêng đó. Script cài chương trình vào `/usr/local/bin`, tạo người dùng hệ thống `afar-relay` không được phép đăng nhập, ghi khóa truy cập một lần vào `/etc/afar-relay/relay.env` (tạo với `umask 077`, quyền 0600, chỉ root đọc được), rồi khởi chạy `afar-relay.service`. Dịch vụ chạy với `--team`, lưu phòng ở `/var/lib/afar-relay` (`StateDirectory`), đặt `LimitNOFILE=65536`, không cấp Linux capabilities, dùng hệ thống file chỉ đọc, có `/tmp` riêng và bộ lọc system call (`systemd-analyze security` chấm 1,4, mức OK). Script chờ `GET /v1/health` phản hồi rồi in khóa cùng hai cấu hình sẵn dùng: HTTP thường như trên hoặc HTTPS qua Caddy. Khi chạy lại, script giữ nguyên khóa và các phòng, chỉ sửa phần có thay đổi và chỉ khởi động lại relay khi cần.
4. **Khóa truy cập** cho phép máy tính tạo phòng. Điện thoại không cần khóa này. Để xem lại khóa, chạy `sudo cat /etc/afar-relay/relay.env`. Để đổi khóa, xóa dòng đó, chạy lại script và cấp khóa mới cho từng máy tính. Các phòng đã tạo vẫn hoạt động.
5. **Cấu hình từng máy tính một lần.** Trong khối `env` của `~/.claude/settings.json`, thêm `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`. Bạn cũng có thể gõ `/afar relay`, chọn **Other**, nhập địa chỉ rồi nhập khóa khi Afar hỏi. Nếu chạy script thiết lập máy chủ, truyền `--relay http://10.0.0.5:8787 --relay-key <key>`. Điện thoại trong mạng văn phòng mở app tại cùng địa chỉ. Xem [các tính năng và yêu cầu trên mạng riêng](private-network.md) để biết điện thoại và mod dùng được gì qua HTTP thường ở địa chỉ riêng.
6. **Chuyển sang HTTPS trên tên miền riêng.** Trỏ `relay.example.com` đến máy chủ, cài Caddy rồi chạy `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`. Relay chỉ lắng nghe ở 127.0.0.1 và tin cậy header `X-Forwarded-For` từ Caddy (`--trusted-proxy 127.0.0.1`), nên giới hạn theo địa chỉ áp dụng riêng cho từng máy khách. Thêm cấu hình sau vào `/etc/caddy/Caddyfile`.

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   Sau đó chạy `sudo systemctl reload caddy`. Trên các máy tính, dùng `/afar relay use https://relay.example.com` hoặc đặt `AFAR_RELAY_URL` mới. Các điện thoại tự chuyển theo mà không cần quét lại.
7. **Vận hành.** `curl http://10.0.0.5:8787/v1/health` trả về `ok` cùng số phòng và kết nối hiện tại so với giới hạn. `journalctl -u afar-relay` hiển thị các dòng nhật ký ngắn của dịch vụ. Khi dịch vụ khởi động lại, chẳng hạn qua `systemctl restart afar-relay` khi cập nhật hoặc khi máy khởi động lại, relay lưu dữ liệu đang giữ trong bộ nhớ, yêu cầu tất cả socket kết nối lại (mã đóng 1012) rồi khôi phục mọi phòng. Điện thoại và máy tính kết nối lại sau vài giây.

| Tùy chọn | Biến môi trường | Mặc định | Tác dụng |
| --- | --- | --- | --- |
| `--team` | | Tắt | Máy tính khác cần khóa truy cập để tạo phòng. |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` hoặc `::` lắng nghe trên mọi địa chỉ. |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, chế độ nhóm 2.000 | Trả về `409 room-cap` khi vượt mức. |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, chế độ nhóm 10.000 | Khi khởi động, relay nâng giới hạn số file được mở lên mức tối đa hệ thống cho phép (10.240 nếu macOS từ chối mức cao hơn). Nếu vẫn không đủ cho cả phòng và kết nối, relay giảm số phòng trước để giữ 256 kết nối và ghi một dòng thông báo. Nếu còn dưới 16 kết nối, relay dừng và báo lỗi có nêu `ulimit -n` và `LimitNOFILE`. |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, hoặc 600 khi có khóa | Tính theo từng địa chỉ nguồn. Đặt 0 để bỏ giới hạn. |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | Không có | Chỉ chấp nhận `X-Forwarded-For` để nhận diện máy khách khi header do các proxy này gửi. |
| | `RELAY_ACCESS_KEY` | Không có | Phải đặt khi khởi động với `--team`. |

**Chọn afar-core hay relay TypeScript.** Với máy chủ tự quản lý, nên dùng `afar-core relay serve --team`. Ở tải 50 máy tính, mỗi máy có 3 điện thoại, độ trễ từ khi Claude Code phát nội dung đến khi điện thoại nhận được là 145 ms ở p50 và 267 ms ở p95. Với 200 máy, mỗi máy 3 điện thoại, kết quả là 148 và 271 ms. Mức sử dụng CPU từ 0,1 đến 0,34 nhân, RAM từ 12 đến 29 MB. Relay TypeScript chạy bằng `workerd` trong image Docker dùng cùng mã với relay chung. Với 50 máy, mỗi máy 3 điện thoại, kết quả là 221 và 1.082 ms, 0,64 nhân CPU và 211 MB RAM. Bản này cần Docker. Xem [số liệu thử tải](../dev/architecture.md#many-computers-on-one-relay). Chọn relay TypeScript khi dùng gói Cloudflare miễn phí để không phải chạy máy chủ hoặc khi nhóm đã vận hành các dịch vụ bằng Docker.

### Nhờ agent AI thiết lập

Bạn có thể nhờ agent thực hiện các bước trên bằng lời thường.

**Với Claude Code đã cài Afar.** Mod cung cấp ba tool cho Claude: `relay_status` cho biết relay hiện tại, hạn mức đã dùng trong ngày và phần dành cho máy tính này, `relay_setup` mở cùng quy trình thiết lập như nút trên bảng Afar, còn `relay_setup_here` chạy relay ngay trên máy tính mà không cần máy chủ riêng (xem [hướng dẫn nhờ agent thiết lập](no-server.md#nhờ-agent-thiết-lập)). Mỗi tool thiết lập đều hỏi bạn trên máy tính trước khi thay đổi. Bạn có thể dán một trong các yêu cầu sau.

```text
Run Afar's relay on this computer with no server, using Tailscale Funnel, and move my phones to it.
```

```text
Set up my own Afar relay on my free Cloudflare account and move my phones to it.
```

```text
Is Afar's shared relay busy today? If it is, set up my own relay.
```

```text
I run an Afar relay on my server at https://relay.example.com. Move Afar and my phones to it.
```

**Triển khai từ bản sao của kho mã khi không có tool của mod.** Chạy `pnpm install` rồi chạy `pnpm deploy:own-relay --access-key` trong terminal của bạn. Wrangler có thể mở trình duyệt để bạn đăng nhập. Lệnh in địa chỉ relay và khóa một lần. Dán cả hai vào hộp thoại thiết lập relay của Afar, hoặc đặt `AFAR_RELAY_URL` và `AFAR_RELAY_KEY` trong môi trường riêng của máy tính rồi khởi động lại Claude Code. Đừng dán khóa vào chat. Khi cập nhật, dùng `pnpm deploy:own-relay --name=afar-relay-xxxxxx` với đúng tên Worker đã triển khai để giữ lại khóa hiện tại.

Lần khởi động tiếp theo, nếu `AFAR_RELAY_URL` chỉ tới relay khác với relay các điện thoại đang dùng, Afar sẽ hiển thị địa chỉ và hỏi người dùng trên máy tính có muốn chuyển không. File `.claude/settings.json` mà dự án đưa vào kho mã cũng có thể đặt biến này, nên Afar cần bạn đồng ý trước khi chuyển. Trong lúc chưa xác nhận, hoặc khi không có ai trả lời được (chạy `claude -p`, chương trình SDK hoặc host chạy nền), máy tính vẫn dùng relay hiện tại của các điện thoại. `/afar status` liệt kê riêng relay do biến môi trường chỉ định. Nếu bạn đồng ý, Afar kiểm tra `GET /v1/info` để xác nhận đúng là relay Afar có cho phép app điện thoại kết nối, chuyển các điện thoại đã ghép qua kênh mã hóa, ghi một dòng vào lịch sử hội thoại và lưu lựa chọn để lần sau không phải hỏi lại. Nếu từ chối, Afar cũng ghi nhớ cho địa chỉ đó. Bạn có thể dùng `/afar relay use <address>` để chuyển sang đó sau này. Afar không thực hiện quy trình này với relay dùng chung hoặc địa chỉ `http://` cục bộ. Nếu relay chưa phản hồi, Afar giữ nguyên relay của điện thoại, thông báo cho bạn và hỏi lại khi khởi động lần tới.

## Vận hành relay dùng chung và app điện thoại

### 1. Đăng nhập Cloudflare

```sh
pnpm --filter @afar/relay exec wrangler login
```

Một cửa sổ trình duyệt sẽ hỏi bạn có cho phép Wrangler truy cập tài khoản Cloudflare hay không. Bước này không yêu cầu tài khoản có phương thức thanh toán.

### 2. Triển khai relay

```sh
pnpm deploy:shared-relay
```

Lệnh trên chạy `pnpm deploy:relay` với hạn mức ngày cho mỗi máy tính (`ROOM_DAILY_BUDGET=30000`, xem [cách ước tính hạn mức](../../relay/README.md#budget-and-storage)). Với relay riêng, giới hạn này mặc định tắt. Wrangler in địa chỉ, ví dụ `https://afar-relay.<account>.workers.dev`. Mở địa chỉ trong trình duyệt sẽ thấy một trang ngắn xác nhận đây là relay Afar và relay đang hoạt động.

### 3. Triển khai app điện thoại

Build và phát hành app, rồi lặp lại sau mỗi lần sửa `web/`. Lệnh dưới đây dùng `web/wrangler.toml` để triển khai `web/dist` dưới dạng file tĩnh. Cloudflare hiện phục vụ các trang tĩnh mới từ Workers. Tránh chạy `wrangler pages project create` từ `relay/` vì lệnh này sẽ triển khai relay lần thứ hai dưới tên app.

```sh
pnpm deploy:web
```

Wrangler in địa chỉ của app là `https://afar-app.<account>.workers.dev`. Khi người dùng mở bất kỳ đường dẫn nào, trình duyệt đều nhận `index.html` (theo `not_found_handling`), nên `/settings` và các link phiên vẫn hoạt động sau khi tải lại trang. Bản build đã có `_headers` chứa chính sách bảo mật nội dung, nên điện thoại có thể dùng ngay địa chỉ này.

**Origin của app phải được giữ cố định.** Điện thoại lưu các khóa theo origin. Nếu đổi địa chỉ app sau này, mọi điện thoại phải ghép lại. Nếu định dùng tên miền riêng, hãy gắn tên miền đó với Worker `afar-app` trước lần ghép đầu tiên.

### 4. Cho phép app kết nối với relay

Relay chỉ nhận yêu cầu từ trình duyệt nếu origin của app có trong danh sách cho phép. Triển khai lại relay với địa chỉ của app.

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

Để giữ lại cấu hình, thêm cùng giá trị vào `[vars]` của `relay/wrangler.toml` rồi commit.

### 5. Cho plugin dùng hai địa chỉ vừa triển khai

Để thử trước khi tích hợp các địa chỉ vào plugin, khởi chạy Claude Code với cả hai địa chỉ.

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

Trên Windows PowerShell, đặt trước hai biến bằng `$env:AFAR_RELAY_URL = "..."` và `$env:AFAR_APP_ORIGIN = "..."`. Sau đó `/afar` sẽ hiển thị mã QR dẫn tới app vừa triển khai.

Khi đã xác nhận hoạt động, ghi cả hai địa chỉ vào `PUBLIC` trong `plugin/src/config.ts`. Sau đó người dùng chỉ cần cài plugin để sử dụng ngay.

## Phát hành image relay

Workflow **Release the relay image** tạo image dùng bởi `/afar relay` và các bước trên từ một tag. Xem [workflow phát hành](../../.github/workflows/release-relay.yml).

1. Đặt `version` trong `relay/package.json` (relay trả về giá trị này qua `/v1/info`), commit và push nhánh `main`.
2. Chạy `git tag relay-v0.1.0` rồi `git push origin relay-v0.1.0`. Workflow từ chối tag không khớp với phiên bản trong `relay/package.json`.
3. Workflow build image trên runner x86-64 và ARM, kiểm tra `/v1/info` trên từng kiến trúc rồi phát hành `ghcr.io/nk-batman21/afar-relay:0.1.0` và `:latest` cho cả hai.
4. Chỉ trong lần đầu, mở phần cài đặt của package trên GitHub và chuyển sang công khai. Nếu vẫn để riêng tư, `docker run` không tải được image khi chưa đăng nhập.

## Phát hành afar-core

Helper cho Chrome được phát hành trên GitHub. Mod tải về và kiểm tra helper theo [quy trình phân phối](../dev/chrome-link.md#distribution).

1. Đặt `version` trong `core/Cargo.toml` thành phiên bản mới, commit rồi push `main`.
2. Gắn tag cho commit vừa tạo rồi push tag. Workflow từ chối tag không khớp với phiên bản trong `core/Cargo.toml`.

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. Chờ workflow **Release afar-core** trong tab **Actions** của kho mã hoàn tất. Nó phát hành `core-v0.2.0` cùng sáu file `afar-core-<target>` và `SHA256SUMS`.
4. Ghim bản phát hành trong mod rồi build lại.

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. Commit `plugin/src/browser/core-release.ts` cùng `plugin/hooks/register.js`. Từ đó, `/afar chrome connect` sẽ tải đúng bản phát hành này.
6. Ghim cùng bản trong `scripts/afar-team-relay.sh` bằng cách đặt `PIN_VERSION`, `PIN_BASE_URL` (địa chỉ tải bản phát hành, kết thúc bằng `/`) và SHA-256 của `afar-core-x86_64-unknown-linux-musl` cùng `afar-core-aarch64-unknown-linux-musl` lấy từ `SHA256SUMS`. Từ đó, script tự cài bản này mà không cần `--binary`.

Để thử bản build khi chưa phát hành, chạy workflow thủ công bằng **Run workflow**. Các file tương tự sẽ được tải lên dưới dạng artifact của workflow.

Bản thử nghiệm có cách cài giống nhau trên mọi hệ điều hành vì các helper nằm trong plugin (xem [cách phân phối helper](../dev/chrome-link.md#distribution)). Đặt các file helper có tên `afar-core-<target>[.exe]` và `afar-net-<target>[.exe]` vào cùng thư mục, chuyển tới `plugin/` rồi chạy `node scripts/pin-bundle.mjs <that folder>` và `node scripts/build.mjs`. Chép các file đó vào `bin/` của plugin đã đóng gói. Người thử chạy `claude plugin marketplace add <folder>/afar` và `claude plugin install afar@afar`. Đừng commit cấu hình ghim bản thử, vì `pin-core.mjs` sẽ ghi đè bằng cấu hình của bản phát hành.

## Tùy chọn TURN cho điện thoại thiếu đường kết nối trực tiếp

Chỉ cần TURN sau khi tính năng kết nối trực tiếp được phát hành. Xem [biến môi trường và bí mật cho TURN](../../relay/README.md#cloudflare-setup) trong README của relay. Cloudflare có thể yêu cầu thêm phương thức thanh toán trước khi bật TURN. Relay theo dõi lưu lượng và ngừng cấp thông tin xác thực từ trước khi chạm hạn mức miễn phí 1.000 GB mỗi tháng.
