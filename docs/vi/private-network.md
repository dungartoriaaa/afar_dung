# Dùng Afar trong mạng nội bộ công ty khi không có tên miền

<sub>[English](../private-network.md) · **Tiếng Việt** · [简体中文](../zh-CN/private-network.md) · [日本語](../ja/private-network.md) · [한국어](../ko/private-network.md) · [Español](../es/private-network.md) · [Português (Brasil)](../pt-BR/private-network.md) · [Deutsch](../de/private-network.md) · [Français](../fr/private-network.md)</sub>

Cả nhóm có thể dùng chung một relay Afar trên máy chủ nội bộ qua địa chỉ `http://<private-ip>:<port>` mà không cần tên miền hay chứng chỉ. Các máy chủ chạy Claude Code kết nối tới relay đó. Laptop và điện thoại trong mạng văn phòng hoặc VPN mở app ngay tại địa chỉ của relay. Dữ liệu trao đổi giữa máy tính và điện thoại vẫn được mã hóa đầu cuối. Cách này phù hợp khi dùng thử hoặc trong mạng kín. Để dùng hằng ngày, hãy chuyển sang https theo hướng dẫn cuối trang.

## Các bước

1. **Chạy relay kèm app trên máy chủ nội bộ.** `afar-core relay serve --team` có sẵn app điện thoại và phục vụ app ngay trên địa chỉ của relay. Relay của nhóm cần khóa truy cập để chỉ các máy chủ chạy Claude Code của bạn mới tạo được phòng. Hãy tạo khóa một lần rồi dùng khóa đó để khởi động relay. Relay lắng nghe trên `127.0.0.1` của máy chủ đó:

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   Thay `10.0.0.5:8080` bằng địa chỉ người dùng sẽ nhập. Chỉ tài khoản chạy relay được có quyền đọc thư mục dữ liệu.

2. **Cho truy cập bằng địa chỉ riêng qua http thường.** Có thể dùng bất kỳ reverse proxy nào chuyển tiếp được header `Host` và WebSocket. Với Caddy, dùng địa chỉ bắt đầu bằng `http://` để tắt https tự động:

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   Kiểm tra từ một laptop trong mạng. Lệnh `curl http://10.0.0.5:8080/v1/info` cần trả về `"afar":1` và trường `"app"`. Nếu thiếu `"app"`, relay không có app để phục vụ và không dùng được http thường (xem bảng bên dưới).

3. **Cấp khóa truy cập cho mỗi máy chủ chạy Claude Code một lần**, cùng với địa chỉ ở bước tiếp theo. Điện thoại không cần khóa này. Xem [khóa truy cập cho relay của nhóm](deploy.md#giới-hạn-quyền-tạo-phòng-bằng-khóa-truy-cập).

4. **Trỏ từng máy chủ chạy Claude Code về relay** bằng một trong các cách sau:
   - Trong khối `env` của `~/.claude/settings.json`, thêm `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`.
   - Gõ `/afar relay`, chọn **Other** rồi nhập `http://10.0.0.5:8080`.
   - Nhờ Claude dùng relay tại địa chỉ đó. Công cụ `relay_setup` sẽ hỏi trước khi thay đổi.

   Sau đó `/afar status` và `/afar relay` sẽ hiển thị “Plain http on a private network”.

5. **Ghép từng điện thoại hoặc laptop.** `/afar` hiển thị mã QR và liên kết đến `http://10.0.0.5:8080/#...`, tức app chạy trên chính relay. Trình duyệt chặn trang https kết nối tới relay dùng http thường nên liên kết không trỏ tới app https do Afar cung cấp. Trên điện thoại, dùng **ứng dụng camera** để quét mã QR. Nút quét bên trong Afar cần https. Trên laptop, mở liên kết trực tiếp hoặc mở `http://10.0.0.5:8080`, chọn **Ghép bằng link** rồi dán liên kết vào. Sau đó, nhập mã 6 số hiển thị trên thiết bị vào máy tính chạy Claude Code.

6. **Khi mở app lần đầu**, bạn sẽ thấy thông báo rằng app đang dùng http thường. Phần Cài đặt luôn có một dấu hiệu nhỏ hiển thị địa chỉ này.

## Quy tắc kiểm tra địa chỉ

Afar chỉ chấp nhận http thường cho các địa chỉ bên dưới. Mọi địa chỉ khác đều cần https. Mod (`relayBase`), liên kết ghép (`packages/protocol/src/ticket.ts`), `relay.move` và app cùng dùng quy tắc trong `packages/protocol/src/private-http.ts`. Hàm `relay_address` của `scripts/afar-server.sh --relay` có cùng danh sách và cách viết. Nếu sửa, cần cập nhật đồng thời cả hai nơi.

| Loại | Địa chỉ được phép |
|---|---|
| Loopback | `127.0.0.0/8`, `[::1]` và các tên `localhost`, `*.localhost` (xem bên dưới) |
| Dải IPv4 riêng | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` |
| IPv6 | Dải unique local `fc00::/7` và link-local `fe80::/10` |
| Tên máy | Một nhãn không có dấu chấm (như `relay`), hoặc tên kết thúc bằng `.local`, `.lan`, `.internal`, `.intranet`, `.corp`, `.home.arpa` hay `.localhost` |

Afar kiểm tra địa chỉ đúng như bạn nhập, trước khi trình duyệt viết lại:

- **Giao thức:** phải ghi đúng `http://` bằng chữ thường. Afar luôn chấp nhận `https://`.
- **Địa chỉ relay** qua http thường không được chứa `?`, `#` hay `@` ở bất kỳ vị trí nào. Riêng liên kết ghép có vé ghép nằm sau `#` và chỉ kiểm tra tên máy.
- **Cổng:** có thể bỏ trống hoặc ghi `:` theo sau là chữ số.
- **Tên máy:** chuyển về chữ thường khi so sánh.
- **IPv4:** chỉ nhận bốn phần thập phân ngăn bằng dấu chấm. Mỗi phần từ `0` đến `255`, không có số 0 đứng trước. Afar từ chối `010.0.0.1` (bát phân), `0x0a.1` và `0x0a000001` (thập lục phân), `10.1` (dạng rút gọn) và `167772161` (một số duy nhất) vì trình duyệt diễn giải chúng thành địa chỉ khác.
- **IPv6:** đặt trong ngoặc vuông, chỉ dùng chữ số thập lục phân và dấu hai chấm, ghi đầy đủ nhóm đầu tiên, như `[fd12:3456::1]`, `[fc00::1]`, `[fe80::1]`. Địa chỉ `[::1]` phải viết đúng như vậy. Afar từ chối `[fc0::1]`, `[::ffff:10.0.0.1]` và mọi dạng có dấu chấm.
- **Tên:** chỉ dùng chữ cái, chữ số, dấu chấm và gạch nối. Không bắt đầu hay kết thúc bằng dấu chấm hoặc gạch nối, không để trống nhãn (`a..corp`) hoặc thêm dấu chấm cuối tên (`relay.corp.`). Trình duyệt coi nhãn đơn chỉ gồm chữ số, hoặc `0x` theo sau là chữ số thập lục phân, là địa chỉ IPv4 nên Afar từ chối. Riêng `0xrelay` là tên hợp lệ.

Mọi tên khác (như `relay.example.com`, `relay.corp.test`) và mọi địa chỉ IP công cộng đều cần https.

## Những tính năng dùng được qua http thường

| Dùng được qua http thường | Cần https |
|---|---|
| Ghép bằng mã QR qua ứng dụng camera hoặc dán liên kết, sau đó xác nhận bằng mã 6 số | Quét mã trong app vì trình duyệt không cấp quyền camera cho trang http thường |
| Các phiên, cập nhật trực tiếp, prompt, quyết định và ảnh | Thông báo vì không có service worker hay push |
| Cài đặt, ngôn ngữ và giao diện | Thêm Afar vào Màn hình chính như một ứng dụng |
| Khóa app bằng PIN (mã được băm bằng mã nguồn của giao thức, có thể mất vài giây trên điện thoại) | Khóa app bằng khóa truy cập (Face ID, vân tay) |
| Kết nối trực tiếp giữa điện thoại và máy tính nếu mạng cho phép | Mở app khi ngoại tuyến vì mỗi lần truy cập phải tải app từ relay |

## Bảo mật

Tin nhắn, tiêu đề, prompt, kết quả và hình ảnh vẫn được mã hóa đầu cuối. Relay và những người khác trên mạng chỉ thấy bản mã, giống như khi dùng https. Tuy nhiên, http thường không bảo vệ chính trang app. Bất kỳ ai có thể sửa lưu lượng qua mạng, chẳng hạn qua router bị xâm nhập, điểm phát Wi-Fi giả hoặc trên đường truyền VPN, đều có thể gửi cho bạn một bản app đã bị sửa để đọc nội dung bạn gõ. Chỉ nên dùng thử http thường trong mạng bạn tin cậy. Khi dùng hằng ngày, hãy chọn https.

Chỉ app do chính relay phục vụ mới kết nối được tới relay qua http thường. Điện thoại đã ghép từ địa chỉ app https của Afar không tự chuyển theo vì trình duyệt chặn kết nối xuống http. Hãy mở app ở địa chỉ relay và ghép lại. Sau này, điện thoại đang dùng app qua http vẫn chuyển được sang relay https.

## Chuyển sang https

Với cả hai cách dưới đây, sau khi cấu hình, người dùng mở địa chỉ https và ghép lại mỗi điện thoại một lần. Điện thoại lưu khóa theo địa chỉ dùng lúc ghép.

- **Dùng Caddy với cơ quan cấp chứng chỉ riêng** (`tls internal`), không cần tên miền. Caddyfile trên máy chủ nội bộ:

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Khởi động lại relay với `--allow-origin https://10.0.0.5:8443`. Sau đó cài chứng chỉ gốc của Caddy (file `pki/authorities/local/root.crt` trong thư mục dữ liệu của Caddy) trên từng điện thoại và laptop. Trên iPhone, mở chứng chỉ, cài hồ sơ rồi vào Cài đặt, Cài đặt chung, Giới thiệu, Cài đặt tin cậy chứng nhận để bật tin cậy hoàn toàn. Trên Android, vào Cài đặt, Bảo mật, Cài đặt chứng chỉ, Chứng chỉ CA. Trên laptop, thêm chứng chỉ vào kho chứng chỉ gốc tin cậy của hệ thống.
- **Dùng tên miền nội bộ có chứng chỉ hợp lệ**, chẳng hạn `afar.corp.example.com` với chứng chỉ do CA của công ty cấp hoặc do CA công cộng cấp sau khi xác minh DNS. Trỏ Caddy hoặc reverse proxy bạn đang dùng tới `127.0.0.1:8787` rồi khởi động lại relay với `--allow-origin` đặt thành origin https đó.

Cuối cùng, trỏ các máy chủ chạy Claude Code tới địa chỉ https (bằng `AFAR_RELAY_URL`, hoặc gõ `/afar relay` và chọn **Other**) rồi ghép lại từng điện thoại từ địa chỉ đó. Sau khi ghép, bạn có thể nhận thông báo, cài app và khóa app bằng khóa truy cập.
