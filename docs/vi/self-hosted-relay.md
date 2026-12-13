# Tự chạy relay

<sub>[English](../self-hosted-relay.md) · **Tiếng Việt** · [简体中文](../zh-CN/self-hosted-relay.md) · [日本語](../ja/self-hosted-relay.md) · [한국어](../ko/self-hosted-relay.md) · [Español](../es/self-hosted-relay.md) · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · [Deutsch](../de/self-hosted-relay.md) · [Français](../fr/self-hosted-relay.md)</sub>

Bạn có thể chạy relay của Afar trên máy chủ Linux bằng `afar-core relay serve`. Chỉ cần một chương trình nhỏ, không cần cài runtime hay Docker. Relay lưu các phòng trong một thư mục và phục vụ app điện thoại ngay tại địa chỉ của relay. Cả nhóm có thể dùng chung một relay.

Có hai cách chạy:

- **Chạy thủ công** theo các bước bên dưới. Cách này không cần quyền root, phù hợp khi dùng thử hoặc chỉ có một người dùng.
- **Chạy dưới dạng dịch vụ systemd** bằng `scripts/afar-team-relay.sh`. Script cài một dịch vụ bị giới hạn quyền và tự khởi động cùng hệ thống. Xem [relay cho nhóm trên máy chủ riêng](deploy.md#relay-cho-nhóm-trên-máy-chủ-riêng).

Máy chủ chạy relay và máy chạy Claude Code có thể là hai máy khác nhau. Trong các ví dụ, hãy thay địa chỉ riêng `10.0.0.5` và tên miền `relay.example.com` bằng giá trị của bạn.

## 1. Tải afar-core

Trên máy chủ, tải bản dựng Linux từ bản phát hành `core-v*` mới nhất trên GitHub và kiểm tra mã SHA-256:

```sh
mkdir -p ~/afar && cd ~/afar
VERSION=0.1.0   # the latest core-v* release
ARCH=x86_64     # or aarch64
BASE=https://github.com/nk-batman21/afar/releases/download/core-v$VERSION
curl -fLO $BASE/afar-core-$ARCH-unknown-linux-musl
curl -fLO $BASE/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
mv afar-core-$ARCH-unknown-linux-musl relay-core && chmod 755 relay-core
```

## 2. Tạo khóa truy cập

Chế độ nhóm chỉ khởi động khi đã đặt `RELAY_ACCESS_KEY`. Tạo khóa một lần rồi giữ lại để dùng khi khởi động lại hoặc cập nhật relay. Mỗi máy tính gửi khóa khi tạo phòng. Điện thoại dùng token riêng của phòng.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. Chạy relay

Chọn một trong hai cách dưới đây.

### A. Dùng http trong mạng riêng

Điện thoại phải ở cùng mạng. Với http thường, bạn không thể nhận thông báo hoặc thêm Afar vào Màn hình chính. Xem [các tính năng dùng được qua http](private-network.md).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. Dùng https với tên miền và Caddy

Bạn cần trỏ tên miền về máy chủ và mở cổng 80, 443. Relay chỉ lắng nghe trên chính máy chủ, còn Caddy xử lý https.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

Thêm cấu hình sau vào `/etc/caddy/Caddyfile` rồi chạy `sudo systemctl reload caddy`:

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

Tùy chọn `--allow-origin` thứ hai cho phép các điện thoại đã mở app trên địa chỉ do Afar cung cấp dùng relay của bạn.

## 4. Kiểm tra

Chạy trên máy chủ:

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

Phản hồi cần có `"afar":1` và `"keyRequired":true`. Nhật ký cần báo relay đã sẵn sàng và có thể nhận ít nhất vài trăm kết nối. Sau đó, trên máy chạy Claude Code, dùng cùng lệnh `curl` với địa chỉ relay để xác nhận máy này cũng nhận được phản hồi.

## 5. Kết nối máy tính

Gõ trong Claude Code trên máy tính:

```text
/afar relay use http://10.0.0.5:8788
```

Nếu dùng tên miền, nhập `https://relay.example.com`. Afar kiểm tra xem relay có trả lời không rồi hỏi khóa truy cập. Dán nội dung của `relay.key`. Khóa chỉ được lưu trên máy tính đó.

## 6. Ghép thiết bị

Gõ `/afar` và quét mã QR, hoặc gõ `/afar pair link` rồi mở liên kết trong trình duyệt. Dùng `/afar doctor` để xác nhận máy tính đang dùng relay.

## Xử lý sự cố

| Dấu hiệu | Cách xử lý |
| --- | --- |
| `No Afar relay answers at ...` và không thấy hỏi khóa | Máy tính không kết nối được tới relay. Thực hiện lại bước 4 từ chính máy tính đó. |
| `Connection refused` | Relay chưa chạy (`ss -ltn` không hiển thị cổng) hoặc đang lắng nghe ở địa chỉ khác (xem `relay.log`). Chạy lại bước 3. |
| `Connection timed out` | Tường lửa đang chặn cổng. Ví dụ về lệnh mở cổng: `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| Trang ghép thiết bị vẫn đang tải và `relay.log` báo `connections capped at 0` | Giới hạn số file được mở quá thấp. Dừng relay, chạy `ulimit -n $(ulimit -Hn)` rồi làm lại bước 3. |
| Relay biến mất sau khi khởi động lại máy | Relay chạy thủ công không tự khởi động lại. Hãy chạy lại hoặc dùng [script systemd](deploy.md#relay-cho-nhóm-trên-máy-chủ-riêng). |

## Dừng và gỡ relay

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

Sau đó dùng `/afar relay` để chuyển các máy tính của bạn sang relay khác.

## Tùy chọn dòng lệnh

Danh sách đầy đủ tùy chọn của `relay serve` (`--max-rooms`, `--max-connections`, `--rooms-per-hour`, `--trusted-proxy` cùng các biến môi trường tương ứng) nằm trong [hướng dẫn triển khai](deploy.md#relay-cho-nhóm-trên-máy-chủ-riêng).
