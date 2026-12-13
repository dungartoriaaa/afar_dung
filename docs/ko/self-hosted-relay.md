# 릴레이 직접 운영하기

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · [简体中文](../zh-CN/self-hosted-relay.md) · [日本語](../ja/self-hosted-relay.md) · **한국어** · [Español](../es/self-hosted-relay.md) · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · [Deutsch](../de/self-hosted-relay.md) · [Français](../fr/self-hosted-relay.md)</sub>

`afar-core relay serve`로 내 Linux 서버에서 Afar 릴레이를 실행할 수 있습니다. 별도 런타임이나 Docker가 필요 없는 작은 프로그램입니다. 룸을 폴더에 보관하고 자체 주소에서 휴대폰 앱을 제공합니다. 팀 전체가 릴레이 하나를 함께 쓸 수 있습니다.

두 가지 실행 방법이 있습니다.

- **직접 실행**하는 방법을 아래에 설명합니다. root 권한이 필요 없으며 시범 운영이나 개인용에 적합합니다.
- **systemd 서비스**로 실행하려면 `scripts/afar-team-relay.sh`를 사용하세요. 권한을 제한한 서비스를 설치하고 부팅 시 자동으로 시작합니다([내 서버에서 팀 릴레이 운영하기](deploy.md#내-서버에서-팀-릴레이-운영하기)).

릴레이를 실행하는 서버와 Claude Code를 실행하는 컴퓨터는 달라도 됩니다. 예시의 사설 주소 `10.0.0.5`와 도메인 `relay.example.com`을 내 환경에 맞게 바꾸세요.

## 1. afar-core 받기

서버에서 GitHub의 최신 `core-v*` 릴리스에 있는 Linux 빌드를 내려받고 SHA-256을 확인합니다.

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

## 2. 액세스 키 만들기

팀 모드를 시작하려면 `RELAY_ACCESS_KEY`를 설정해야 합니다. 키는 한 번만 생성하고 재시작이나 업데이트 때도 같은 키를 쓰도록 보관하세요. 각 컴퓨터는 룸을 만들 때 이 키를 보내고, 휴대폰은 해당 룸의 토큰을 사용합니다.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. 릴레이 실행하기

아래 두 방식 중 하나를 선택하세요.

### A. 사설 네트워크 안에서 http로 실행

휴대폰은 같은 네트워크에 있어야 합니다. 일반 http에서는 알림과 홈 화면에 추가를 쓸 수 없습니다([http에서 사용할 수 있는 기능](private-network.md)).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. 도메인에서 Caddy를 통해 https로 실행

서버를 가리키는 도메인이 필요하며 80번과 443번 포트가 열려 있어야 합니다. 릴레이는 서버 내부에서만 수신하며 Caddy가 https를 처리합니다.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

다음을 `/etc/caddy/Caddyfile`에 추가하고 `sudo systemctl reload caddy`를 실행하세요.

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

두 번째 `--allow-origin` 덕분에 Afar에서 호스팅하는 앱을 연 휴대폰도 내 릴레이를 사용할 수 있습니다.

## 4. 동작 확인

서버에서 실행하세요.

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

응답에 `"afar":1`과 `"keyRequired":true`가 있고, 로그에 릴레이가 준비됐으며 적어도 수백 개의 연결을 받을 수 있다고 표시되어야 합니다. 다음으로 Claude Code를 실행하는 컴퓨터에서 릴레이 주소를 대상으로 같은 `curl`을 실행하세요. 이 컴퓨터에서도 응답을 받아야 합니다.

## 5. 컴퓨터 연결

컴퓨터의 Claude Code에서 다음을 입력하세요.

```text
/afar relay use http://10.0.0.5:8788
```

https라면 `https://relay.example.com`을 사용하세요. Afar가 릴레이의 응답을 확인한 뒤 액세스 키를 물으면 `relay.key`의 내용을 붙여 넣으세요. 키는 해당 컴퓨터에만 저장됩니다.

## 6. 페어링

`/afar`를 입력하고 QR 코드를 스캔하거나, `/afar pair link`를 입력하고 브라우저에서 링크를 여세요. `/afar doctor`로 이 릴레이를 사용 중인지 확인할 수 있습니다.

## 문제 해결

| 증상 | 해결 방법 |
| --- | --- |
| `No Afar relay answers at ...`가 나오고 키를 묻지 않음 | 컴퓨터에서 릴레이에 연결할 수 없습니다. 그 컴퓨터에서 4단계를 다시 진행하세요. |
| `Connection refused` | 릴레이가 실행 중이 아니거나(`ss -ltn`에 포트가 없음) 다른 주소에서 수신하고 있습니다(`relay.log` 확인). 3단계를 다시 실행하세요. |
| `Connection timed out` | 방화벽이 포트를 차단합니다. 예: `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| 페어링 페이지가 Loading에서 멈추고 `relay.log`에 `connections capped at 0`이 표시됨 | 열 수 있는 파일 수가 너무 적습니다. 릴레이를 멈추고 `ulimit -n $(ulimit -Hn)`를 실행한 뒤 3단계를 다시 진행하세요. |
| 재부팅 후 릴레이가 사라짐 | 직접 시작한 릴레이는 자동으로 재시작되지 않습니다. 다시 시작하거나 [systemd 스크립트](deploy.md#내-서버에서-팀-릴레이-운영하기)를 사용하세요. |

## 중지와 제거

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

그다음 `/afar relay`로 컴퓨터를 다른 릴레이로 옮기세요.

## 플래그

`relay serve`의 모든 플래그(`--max-rooms`, `--max-connections`, `--rooms-per-hour`, `--trusted-proxy` 및 관련 환경 변수)는 [deploy.md](deploy.md#내-서버에서-팀-릴레이-운영하기)에 나와 있습니다.
