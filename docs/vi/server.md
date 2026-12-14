# Dùng Claude Code trên máy chủ từ trình duyệt

<sub>[English](../server.md) · **Tiếng Việt** · [简体中文](../zh-CN/server.md) · [日本語](../ja/server.md) · [한국어](../ko/server.md) · [Español](../es/server.md) · [Português (Brasil)](../pt-BR/server.md) · [Deutsch](../de/server.md) · [Français](../fr/server.md)</sub>

Mỗi người dùng một máy chủ Linux riêng và đăng nhập tài khoản Claude của mình bằng Claude Code ngay trên máy chủ. Afar cho phép bạn dùng Claude Code từ trình duyệt hoặc điện thoại với giao diện tương tự Claude Desktop. Sau lần thiết lập đầu, bạn không cần thao tác trong terminal nữa. Khi bạn gập laptop, các phiên vẫn chạy trên máy chủ.

Mỗi người dùng tài khoản Claude của mình trên máy chủ riêng. Đừng dùng chung thông tin đăng nhập. Afar không bao giờ xem, lưu hay chuyển tiếp mã đăng nhập, token hoặc mật khẩu Claude, và cũng không sửa đổi Claude Code.

Claude Desktop cũng có thể kết nối tới máy chủ qua môi trường SSH. Dùng Afar trong trình duyệt phù hợp khi bạn muốn làm việc trên điện thoại hoặc bất kỳ hệ điều hành nào mà không phải cài app, chẳng hạn trên Chromebook hoặc laptop bị hạn chế cài đặt. Phiên vẫn chạy khi laptop ngủ.

## Cách nhanh nhất nếu đã dùng SSH và tmux

Nếu đã dùng Claude Code trên máy chủ qua SSH, bạn chỉ cần cài thêm plugin. Hãy chạy Claude Code trong `tmux` để phiên vẫn chạy sau khi đóng cửa sổ SSH.

```sh
tmux new -s afar
claude
```

[Cài Afar](getting-started.md) ở đó, gõ `/afar` rồi quét mã QR hiện trong terminal. Bạn cũng có thể dùng `/afar pair link` rồi mở link trong trình duyệt. Sau khi đóng cửa sổ SSH, phiên vẫn chạy và bạn vẫn điều khiển được từ điện thoại. Để trở lại phiên, chạy `tmux attach -t afar`.

Nếu người dùng chỉ truy cập máy chủ từ trình duyệt và cần Claude Code tiếp tục chạy sau khi đăng xuất hoặc khởi động lại, hãy thiết lập như dưới đây.

## Dành cho quản trị viên

1. Tạo máy chủ dùng Ubuntu 22.04, Ubuntu 24.04 hoặc Debian 12. Tạo cho người dùng một tài khoản thường, không dùng root. RAM 2 GB đủ để chạy vài phiên cùng lúc.
2. Đăng nhập qua SSH bằng tài khoản của người dùng, hoặc chạy `sudo -iu <their user>` từ tài khoản của bạn. Tiếp theo, chạy lệnh dưới đây.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   Địa chỉ này lấy script từ nhánh `main`, vì vậy chỉ dùng để thử. Khi Afar có bản phát hành, hãy lấy script theo tag của bản đó và đối chiếu checksum trước khi chạy. Lấy `<tag>` và `<sha256>` từ trang phát hành để bảo đảm file bạn chạy đúng là file đã công bố.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   Nếu nhóm có relay riêng, thêm `--relay https://relay.example.com` ([hướng dẫn bên dưới](#dùng-chung-một-relay-cho-nhiều-máy-chủ)).

   Bạn có thể chạy lại script. Mỗi lần chạy, script kiểm tra các bước sau và chỉ bổ sung phần còn thiếu.
   1. Dùng apt cài `curl` và `tmux` nếu còn thiếu, yêu cầu mật khẩu sudo khi cần.
   2. Cài Claude Code bằng trình cài đặt của Anthropic (`https://claude.ai/install.sh`).
   3. Cài plugin Afar từ marketplace `nk-batman21/afar`. Lần đầu trình duyệt kết nối, Afar lấy helper đi kèm và đối chiếu với phiên bản plugin đã ấn định.
   4. Chạy Claude Code ở chế độ nền cho Afar bằng dịch vụ systemd của người dùng `afar-host.service`, cũng là dịch vụ do `/afar keep-on` tạo. Script bật lingering để dịch vụ tự chạy khi khởi động và tiếp tục chạy sau khi đăng xuất. Nếu không có systemd, script khởi chạy ngay và thêm một dòng `@reboot` vào crontab của người dùng.
   5. Kiểm tra người dùng đã đăng nhập Claude Code chưa. Nếu chưa, script mở `claude` để họ đăng nhập một lần bằng tài khoản của mình (xem bên dưới).
   6. In một link ghép dùng một lần.
3. Gửi link cho đúng người qua tin nhắn riêng. Link chỉ dùng được một lần trong vòng 10 phút. Nếu hết hạn, chạy `sh afar-server.sh pair-link` trong terminal để lấy link mới. Nếu kết nối SSH không cấp terminal (`ssh` thiếu `-t`), trình thiết lập sẽ thông báo và không in link. Lệnh `pair-link` cũng từ chối chạy.

Để thiết lập nhiều máy chủ, chạy cùng lệnh trên từng máy bằng tài khoản của người sẽ dùng máy đó (xem phần tiếp theo). Chỉ bước đăng nhập cần đích thân người dùng thực hiện.

## Dùng chung một relay cho nhiều máy chủ

Một nhóm có thể cho tất cả máy chủ dùng chung [relay Afar riêng](deploy.md#relay-riêng) trên tên miền của nhóm, ví dụ `https://relay.example.com`. Truyền địa chỉ đó khi chạy script.

```sh
sh afar-server.sh --relay https://relay.example.com
```

Bạn cũng có thể đặt `AFAR_RELAY_URL` thay cho tùy chọn trên. Relay nội bộ có thể dùng HTTP thường, ví dụ `--relay http://10.0.0.5:8787`. Phiên và quá trình ghép vẫn được mã hóa đầu cuối, nhưng khóa truy cập relay được gửi qua mạng mà không được mã hóa, nên chỉ dùng HTTP trên mạng bạn tin cậy. Nếu relay yêu cầu khóa (`RELAY_ACCESS_KEY`, xem [khóa truy cập](deploy.md#giới-hạn-quyền-tạo-phòng-bằng-khóa-truy-cập)), hãy cung cấp cả khóa. Cả Worker lẫn `afar-core relay serve` chỉ kiểm tra khóa khi tạo phòng (`POST /v1/rooms` với `Authorization: Bearer <key>`). Khi đó `/v1/info` trả về `"keyRequired": true`. Thiếu khóa sẽ nhận lỗi `relay-key-required`, sai khóa sẽ nhận lỗi `relay-key-wrong`. Relay giới hạn theo giờ đối với địa chỉ liên tục gửi sai khóa. Việc ghép, điện thoại kết nối vào phòng và mọi yêu cầu sau đó đều dùng token riêng của phòng. Phòng tạo trước khi đặt khóa vẫn hoạt động. Khóa ngăn người lạ bắt đầu dùng relay. Máy đã có phòng vẫn kết nối được.

Để cung cấp khóa, lưu khóa vào file chỉ bạn đọc được rồi dùng `--relay-key-file <file>`, hoặc đặt `AFAR_RELAY_KEY=<key>` trong shell trước khi chạy. `--relay-key <key>` cũng dùng được, nhưng người dùng khác trên máy chủ có thể thấy dòng lệnh trong danh sách tiến trình. Script từ chối khóa chứa ký tự xuống dòng hoặc ký tự điều khiển khác. Nó chỉ đưa khóa vào môi trường của dịch vụ nền, trong file unit mà chỉ người dùng đó đọc được. Trên máy không có systemd, khóa nằm trong `~/.claude/afar-host/host.env` với cùng quyền đọc, không bao giờ nằm trong crontab. Script không in khóa, không truyền khóa trên dòng lệnh và không đưa khóa vào link ghép. Các phiên mà Claude Code chạy nền mở từ trình duyệt không nhận khóa trong môi trường, nên tool Bash của Claude cũng không thấy khóa. Afar giữ khóa trong kho riêng cạnh token của phòng.

Trước khi cài Claude Code hoặc thiết lập dịch vụ, script kiểm tra địa chỉ relay và phản hồi từ `<relay>/v1/info`. Địa chỉ phải dùng HTTPS, hoặc dùng `http://` với máy chỉ truy cập được từ mạng riêng (loopback, IPv4 10/8, 172.16/12, 192.168/16, 100.64/10 hoặc 169.254/16, IPv6 fc00::/7 hoặc fe80::/10, tên máy một nhãn, hoặc tên kết thúc bằng .local, .lan, .internal, .intranet, .corp, .home.arpa hay .localhost). Phản hồi phải đúng là của relay Afar. Nếu một điều kiện không đạt, script dừng và báo lý do trong một dòng. Máy chủ dùng relay này ngay từ đầu. Bạn không phải xác nhận hay chuyển từ relay dùng chung. Nếu relay phục vụ cả app, link ghép mở app trên tên miền đó. Khi chạy lại mà không có `--relay`, script giữ relay và khóa đã thiết lập. `/afar keep-on` ghi lại cấu hình dịch vụ theo môi trường của phiên hiện tại, nên chỉ chạy lệnh này khi phiên có cùng `AFAR_RELAY_URL` và `AFAR_RELAY_KEY`, hoặc chạy lại script sau đó.

Từ máy của bạn, có thể chạy lần lượt cho danh sách máy chủ và tài khoản tương ứng như sau.

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

Khóa đi qua luồng nhập đã mã hóa của SSH rồi được ghi vào file mà chỉ người dùng đó đọc được. Khóa không xuất hiện trên dòng lệnh của cả hai máy.

Cuối mỗi lần chạy, script in link ghép của máy chủ để bạn gửi cho người dùng. Khi không có terminal (`ssh` không kèm `-t`), script in hướng dẫn đăng nhập và không tạo link. Sau đó người dùng đăng nhập bằng `claude` và chạy `sh afar-server.sh pair-link` trong terminal để tạo link mới.

## Dùng relay nội bộ tại văn phòng và Tailscale khi ở ngoài

Cùng một máy chủ có thể nhận kết nối qua hai đường. Tại văn phòng, thiết bị dùng relay công ty ở địa chỉ riêng. Bên ngoài, người dùng vào qua Tailscale Funnel tại `https://<name>.<tailnet>.ts.net` mà không cần VPN. Bạn có thể công bố relay bằng một hoặc nhiều tài khoản Tailscale. Mỗi tài khoản là một danh tính có địa chỉ riêng. Mọi đường đều dẫn tới cùng các phiên. Khi một đường ngừng phản hồi, thiết bị biết nhiều đường sẽ chuyển sang đường kế tiếp trong vài giây. Xem [các đường kết nối tới relay](../dev/relay-paths.md).

1. Lưu khóa truy cập relay công ty vào file chỉ bạn đọc được. Trong terminal (`ssh -t`), chạy script với địa chỉ relay và một tùy chọn `--tailscale` cho mỗi tài khoản.

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. Script in một trang đăng nhập Tailscale cho mỗi danh tính. Tự mở từng trang và đăng nhập đúng tài khoản tương ứng (dùng tài khoản miễn phí được). Ai mở trước sẽ sở hữu node đó, nên đừng gửi các trang này cho người khác. Nếu Tailscale yêu cầu, bấm nút bật HTTPS và Funnel. Afar sẽ tự tiếp tục. Mỗi địa chỉ lúc này là một đường vào cho mọi thiết bị đã ghép.
3. Kiểm tra trạng thái từng danh tính hoặc hiển thị lại trang đăng nhập.

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. Tạo một link ghép riêng cho từng thiết bị.

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   Thiết bị ghép qua bất kỳ đường nào cũng nhận được thông tin các đường còn lại, nên bạn có thể mang laptop từ văn phòng về nhà và tiếp tục dùng.
5. Để thêm relay sau này khi không có ai trong phiên, dùng `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`, `path remove <address>` và `path list` để thêm, xóa hoặc liệt kê các đường kết nối. Khi đang trong phiên, dùng `/afar relay add <address>` hoặc chọn **Add a path** ở dòng **Relay** trên bảng Afar.

Chạy lại script sẽ giữ nguyên những gì đang hoạt động. Tên gồm chữ thường, chữ số và dấu gạch nối. Tên sẽ xuất hiện công khai trong địa chỉ và nhật ký chứng chỉ, nên tránh dùng tên người hoặc tên thật của máy chủ. Mỗi danh tính chạy dưới dạng một dịch vụ systemd riêng của người dùng. Dịch vụ đầu tiên là `afar-net.service`, các dịch vụ sau là `afar-net-<name>.service`. Tất cả cùng công bố một relay trên cổng loopback của máy chủ. `/afar doctor` liệt kê từng danh tính, địa chỉ và thời điểm khóa hết hạn.

## Cài từ bản mã nguồn

Nếu máy chủ không truy cập được GitHub hoặc bạn muốn dùng bản tự biên dịch, hãy biên dịch các thành phần sau một lần rồi chép sang máy chủ.

- `afar-src.tar.gz` chứa mã nguồn. Tạo file bằng `git archive --format=tar.gz -o afar-src.tar.gz HEAD`. Trong đó đã có `plugin/hooks/register.js` được build sẵn.
- `afar-core` cho Linux chứa cả app điện thoại và tiện ích mở rộng. Chạy `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build`, sau đó `cargo build --release -p afar-core --target x86_64-unknown-linux-musl` (hoặc `cargo zigbuild` như khi tạo bản phát hành).
- Để biên dịch `afar-net` cho Linux, mở thư mục `net/` và chạy `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`.

Trên từng máy chủ, đăng nhập bằng tài khoản của người sẽ sử dụng, lưu các file vào thư mục riêng mà người khác không có quyền ghi, rồi chạy script từ mã nguồn đã giải nén.

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>` (hoặc `AFAR_SERVER_MARKETPLACE`) cài plugin từ thư mục chứa `.claude-plugin/marketplace.json`. Claude Code đọc plugin trực tiếp từ đó, nên giữ nguyên thư mục này. Để cập nhật, giải nén bản mới đè lên bản cũ, hoặc giải nén vào thư mục mới rồi chạy lại script với thư mục đó. Nếu máy chủ có thể truy cập kho mã, bạn cũng có thể dùng `owner/repo`.
- `--core-bin <path>` và `--net-bin <path>` (hoặc `AFAR_CORE_BIN` và `AFAR_NET_BIN`) chỉ định đường dẫn tuyệt đối đến helper của Afar và node Tailscale cho Claude Code chạy nền. Script từ chối chương trình mà người dùng không có quyền chạy hoặc người khác có thể sửa hay thay thế. Cả hai đều không có bản phát hành được ghim để đối chiếu. Trên máy có giao diện, Afar chỉ chạy helper do `AFAR_CORE_BIN` chỉ định khi người dùng nhấn **Use it** trên bảng Afar. Máy chủ không có bảng này, nên việc truyền `--core-bin` trên dòng lệnh thiết lập chính là bước xác nhận. Script yêu cầu Claude Code chạy nền ghi nhận lựa chọn qua thư mục riêng (`~/.claude/afar-host/links`, giống như `pair-link`). Nó chỉ ghi nhận đường dẫn do chính dịch vụ chỉ định. Script sau đó khởi động lại dịch vụ một lần để dùng helper ngay. Đường dẫn chỉ lấy từ biến môi trường sẽ được đưa vào dịch vụ nhưng không được tự động chấp nhận. Các danh tính `--tailscale` và relay mà chúng công bố trên máy chủ chạy các chương trình ở những đường dẫn này.
- Khi chạy lại mà không có các tùy chọn này, script giữ những đường dẫn dịch vụ đang dùng. `/afar keep-on` ghi lại dịch vụ theo môi trường của phiên rồi bỏ các đường dẫn đó, nên trên máy chủ như vậy hãy dùng lại script.

## Dành cho người sử dụng

1. **Đăng nhập một lần.** Nếu bước thiết lập yêu cầu, chạy `claude` trên máy chủ (quản trị viên có thể mở phiên SSH giúp bạn), làm theo hướng dẫn ban đầu, đăng nhập bằng tài khoản Claude của mình rồi gõ `/exit`. Đây là bước đăng nhập của Claude Code. Afar không tham gia. Khi chỉ cần đăng nhập lại, dùng `claude auth login`.
2. **Mở link** trong trình duyệt bạn sẽ dùng (Chrome, Edge, Safari hoặc Firefox). Kiểm tra tên máy chủ và đối chiếu khóa với khóa mà script của quản trị viên đã in. Đặt tên cho trình duyệt rồi nhấn **Ghép trình duyệt này**.
3. **Bắt đầu làm việc.** Nhấn **Phiên mới**, chọn hoặc tạo một thư mục dự án rồi nhập yêu cầu. Claude Code hỏi trước khi chạy lệnh hoặc sửa file. Bạn trả lời ngay trong trình duyệt. Bạn có thể gập laptop bất cứ lúc nào. Phiên vẫn chạy trên máy chủ và bạn có thể tiếp tục từ chỗ đang làm trên bất kỳ trình duyệt hay điện thoại nào đã ghép.

Để dùng cả điện thoại, hãy xin quản trị viên một link nữa và mở trên điện thoại. Mỗi link ghép được một trình duyệt hoặc một điện thoại.

## Gỡ một trình duyệt

Trong app trên trình duyệt, mở **Cài đặt** rồi tìm mục **Thiết bị đã ghép với** tên máy chủ của bạn. Gỡ trình duyệt bạn không còn dùng. Trình duyệt ghép bằng link có nhãn **Ghép bằng link**. `/afar` trên máy chủ cũng cho biết cách thiết bị đã ghép. Quản trị viên cũng có thể chạy `claude` trên máy chủ, gõ `/afar` rồi mở **Devices**.

## Bảo vệ link ghép

- **Giữ kín link.** Người đầu tiên mở link trong thời hạn hiệu lực có thể ghép trình duyệt để dùng Claude Code trên máy chủ. Vì thế hãy gửi qua kênh riêng tư. Khi dùng link này, bạn không phải nhập mã trên máy chủ.
- **Chỉ dùng một lần.** Relay nhận một yêu cầu bắt tay cho mỗi link. Sau khi ghép trình duyệt đầu tiên, máy chủ kết thúc quá trình ghép. Lần mở tiếp theo sẽ báo link đã dùng. Nếu bạn nhận được thông báo đó ngay lần đầu, link đã bị lộ. Hãy gỡ trình duyệt lạ theo hướng dẫn trên và xin link mới.
- **Hết hạn nhanh.** Sau 10 phút, link bị xóa khỏi cả relay và máy chủ. Relay có từ trước khi tính năng này ra mắt chỉ cho phép 5 phút. Khi đó link hiển thị thời hạn 4 phút.
- **Giới hạn số lần ghép.** Mỗi máy chủ có tối đa hai link còn hiệu lực cùng lúc. Relay cho phép tối đa ba vé ghép thuộc bất kỳ loại nào cho mỗi máy chủ và giới hạn số lần thử ghép theo địa chỉ.
- **Mở link chưa bắt đầu ghép.** Bản xem trước link của app chat hoặc trình quét bảo mật chỉ tải trang, không gửi yêu cầu ghép. Trình duyệt hiển thị tên máy chủ, khóa và relay trước, chỉ ghép khi người dùng nhấn nút. Bí mật nằm trong phần `#` của link, phần mà trình duyệt không gửi tới máy chủ.
- **Chỉ tài khoản của người dùng mới được yêu cầu, và chỉ từ terminal.** `pair-link` ghi yêu cầu vào thư mục chỉ người đó mở được (`~/.claude/afar-host/links`, quyền 700). Claude Code chạy nền kiểm tra điều này trước khi trả lời. Lệnh yêu cầu cả đầu vào và đầu ra phải là terminal. Tiến trình chạy bằng cùng tài khoản nhưng thiếu terminal, kể cả tool Bash của Claude, không thể gọi lệnh trực tiếp.
- **Mỗi lần ghép bằng link đều có thông báo.** Tiến trình chạy bằng tài khoản người dùng vẫn có thể yêu cầu Claude Code chạy nền tạo link, chẳng hạn khi một phiên gặp prompt injection. Vì vậy mỗi lần ghép bằng link đều thêm một dòng vào `~/.claude/afar-host/paired-by-link.log` trên máy chủ và để lại ghi chú trong phiên đã tạo link (`/afar pair link`). Mọi trình duyệt hoặc điện thoại đã ghép đều hiện “Có thiết bị mới được ghép bằng link: &lt;name&gt;” cho đến khi bạn đóng thông báo. Nếu không nhận ra tên đó, hãy gỡ thiết bị.
- Sau khi ghép, mọi dữ liệu đều được mã hóa đầu cuối, giống như khi ghép điện thoại bằng mã QR. Xem [kiến trúc và quy trình ghép](../dev/architecture.md#crypto-and-pairing).

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| `Afar's background Claude Code did not answer` | Kiểm tra bằng `systemctl --user status afar-host` và `journalctl --user -u afar-host -n 50`. Chạy lại `sh afar-server.sh` để sửa. |
| Trình duyệt báo link đã hết hạn hoặc đã dùng | Xin link mới bằng `sh afar-server.sh pair-link`. Nếu bạn chưa dùng link cũ, hãy gỡ trình duyệt lạ. |
| Trình duyệt báo khóa không khớp | Link đã bị thay đổi hoặc thuộc máy chủ khác. Dừng ghép và xin quản trị viên link mới. |
| Máy chủ hiện ngoại tuyến trong trình duyệt | Máy chủ đang tắt hoặc Claude Code chạy nền đã dừng. Dùng `systemctl --user restart afar-host` để khởi động lại dịch vụ. |
| Phiên mới mãi không bắt đầu | Trình duyệt sẽ báo nguyên nhân. Nếu cần đăng nhập, chạy `claude` rồi `/login`. Nếu còn câu hỏi khi chạy lần đầu, chạy `claude` và trả lời. Nếu phiên bản đã quá cũ, dùng `claude update`. |
| Sau khi khởi động lại, phải có người đăng nhập thì máy chủ mới phản hồi | Lingering đang tắt. Bật bằng `sudo loginctl enable-linger <user>`. |
| Phiên kết thúc sau 30 phút không hoạt động | Máy thiếu tmux nên phiên chạy không có terminal. Cài bằng `sudo apt-get install tmux`. |
| `could not start afar-host.service` khi dùng `sudo -iu` | Tài khoản đăng nhập chưa có trình quản lý dịch vụ người dùng. Chạy `sudo loginctl enable-linger <user>` rồi chạy lại script. |

Để tắt, dùng `/afar keep-off` trong một phiên Claude Code trên máy chủ. Lệnh dừng Claude Code chạy nền và gỡ dịch vụ. Các phiên đã mở từ trình duyệt vẫn chạy vì dịch vụ chỉ dừng tiến trình của chính nó (`KillMode=process`). Khởi động lại host vì thế không làm mất công việc đang chạy. Người dùng cũng thường gõ keep-off ngay trong một phiên như vậy. Các phiên tiếp tục chạy trong tmux. Dùng `tmux ls` để xem các phiên mang tên `afar-...` và `tmux kill-session -t afar-...` để kết thúc một phiên. Phiên không có cửa sổ kết thúc sau 30 phút không hoạt động. Khi host đã tắt, điện thoại và trình duyệt không thể kết nối tới các phiên nữa.

Trên máy chủ macOS, dùng `/afar keep-on` trong một phiên Claude Code. LaunchAgent khởi chạy khi người dùng đăng nhập. Trên các bản phân phối Linux khác, script hoạt động nếu đã có `curl` và `tmux`, vì script chỉ cài gói bằng apt. Nếu không có systemd, host khởi chạy từ cron. `/afar keep-off` không xóa mục đó, nên hãy gỡ bằng `crontab -e`.
