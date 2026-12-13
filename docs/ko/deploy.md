# 릴레이와 휴대폰 앱 배포하기

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · [简体中文](../zh-CN/deploy.md) · [日本語](../ja/deploy.md) · **한국어** · [Español](../es/deploy.md) · [Português (Brasil)](../pt-BR/deploy.md) · [Deutsch](../de/deploy.md) · [Français](../fr/deploy.md)</sub>

인터넷에 배포하는 구성 요소는 두 가지입니다. 릴레이는 Durable Objects를 사용하는 Worker이고, 휴대폰 앱은 별도 Worker가 독립된 오리진에서 제공하는 정적 파일입니다. 둘 다 Cloudflare 무료 플랜에서 동작합니다. 다른 곳에서 따로 실행할 서비스는 없습니다.

앞부분에서는 직접 또는 AI 에이전트를 이용해 전용 릴레이를 설치하는 방법을 설명합니다. 뒷부분은 공유 릴레이와 휴대폰 앱을 운영하는 유지관리자를 위한 절차입니다.

## 내 릴레이

**실제로 사용할 때는 전용 릴레이를 운영하세요.** Afar에서 한 번에 설정할 수 있고 비용 없이 내 컴퓨터만 사용할 수 있습니다. 잠깐 시험해 볼 때는 실험용 Afar 공유 릴레이도 쓸 수 있습니다. 설치할 것이 없고 페어링에 1분 정도 걸립니다. 모두가 Cloudflare 무료 플랜 하나를 쓰므로 속도가 느려지거나 잠시 접속이 안 될 수 있습니다. 한 컴퓨터가 일일 할당량을 다 쓰면 휴대폰에서 열어 둔 앱의 실시간 업데이트는 일시 중지되지만, 세션 상태, 승인 요청과 응답, 휴대폰에서 보낸 메시지는 계속 전달됩니다.

추천하는 방법은 두 가지이며, 어느 쪽이든 컴퓨터 한 대와 무료 계정만 있으면 됩니다. **서버 없이 이 컴퓨터에서 실행**하면 컴퓨터가 릴레이 역할을 하고 Tailscale Funnel이 외부 접속을 제공합니다. 가장 안정적으로 오래 쓸 수 있는 방법이며, Cloudflare 할당량을 쓰지 않습니다. 무료 Tailscale 계정이 필요하고 컴퓨터에만 Tailscale을 설치하면 됩니다. 휴대폰에는 설치할 것이 없습니다. 다른 방법과 마찬가지로 사용하는 동안 컴퓨터를 켜 두세요. OS별 절차, Funnel의 제한, 에이전트에 맡길 수 있는 프롬프트는 [서버 없이 릴레이 설정하기](no-server.md)에 있습니다. **내 Cloudflare 계정에 무료 릴레이를 배포**할 수도 있습니다. 아래 방법으로 Afar가 약 2분 만에 배포를 마칩니다. 팀이나 상시 가동 장비에는 Docker를 쓰는 서버도 적합합니다.

### Afar에서 한 번에 설정하기

아직 휴대폰을 페어링하지 않은 컴퓨터에서 처음 `/afar`를 실행하면 QR 코드가 나오기 전에 휴대폰을 어떻게 연결할지 묻습니다(**How should your phone reach this computer?**). 이 컴퓨터에서 릴레이를 실행할 수 있으면 해당 릴레이가, 그렇지 않으면 내 Cloudflare 릴레이가 맨 먼저 표시됩니다. 실험용 공유 릴레이인 **Afar's shared relay (experimental)**는 목록 맨 끝에 있습니다. 선택에 따라 아래 절차를 거쳐 선택한 릴레이에서 QR 코드를 발급합니다. 이미 페어링했다면 `/afar` 패널의 **Relay** 행에서 **Make it unlimited**를 누르세요. 페어링 직후 화면과 **Setup** 탭에 있습니다. `/afar relay`를 입력하거나 Claude에게 “내 Afar 릴레이를 설정해 줘”라고 요청해도 됩니다. Claude는 모드의 `relay_setup` 도구를 호출합니다. 사용 중인 릴레이와 오늘 사용한 할당량이 표시되고, 접속 방식을 고르는 질문이 하나 나옵니다. 동의하기 전에는 설정을 변경하지 않습니다.

| 선택 항목 | 선택 후 진행 과정 |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)**<br>서버 없이 이 컴퓨터에서 실행(Tailscale Funnel, 항상 첫 번째 항목) | Tailscale에 로그인되어 있으면 동의 후 Afar가 이 컴퓨터에서 `afar-core relay serve`를 시작해 로그인할 때마다 실행되도록 설정합니다. `tailscale funnel --bg 8788`로 공개하고 휴대폰의 접속 주소를 `https://<machine>.<tailnet>.ts.net`으로 바꿉니다. Tailscale이 없으면 이 OS에 맞는 설치 명령을, 로그아웃 상태면 로그인 방법을, Funnel이 꺼져 있으면 활성화 링크를 표시합니다([설정 안내](no-server.md)). |
| **Run my own relay here, reachable through my Tailscale**<br>여기서 내 릴레이를 실행하고 Tailscale로 접속(Docker와 실행 중인 Tailscale이 있는 경우) | [서버 설정 절차](#내-서버나-항상-켜-두는-컴퓨터)에 따라 비공개 환경 변수 파일에 액세스 키를 넣고 Docker 릴레이를 실행하세요. HTTPS 주소는 Tailscale Funnel로 설정하세요. |
| **Run my own relay here**<br>여기서 내 릴레이 실행(Docker는 있고 Tailscale은 없는 경우) | [서버 설정 절차](#내-서버나-항상-켜-두는-컴퓨터)에 따라 키 파일을 지정해 컨테이너를 시작한 뒤, **Other**에 HTTPS 주소를 입력하세요. |
| **My own Cloudflare relay (free, about 2 minutes)**<br>내 Cloudflare 릴레이(무료, 약 2분) | 동의하면 Afar가 아래 설정을 진행합니다. 브라우저에서 Cloudflare에 로그인하면 Afar가 해당 계정에 릴레이를 배포하고 액세스 키를 설정합니다. 동작을 확인한 뒤 휴대폰을 옮깁니다. |
| **My own server or always-on computer**<br>내 서버 또는 항상 켜 두는 컴퓨터(이 컴퓨터에서 Docker를 찾지 못한 경우) | 서버 설정 절차를 안내한 뒤 주소를 입력받습니다(아래 참고). |
| **I already have a relay address**<br>이미 사용 중인 주소 | **Other**에 주소를 입력합니다. |
| **Keep the shared relay**<br>공유 릴레이 계속 사용 | 현재 설정을 유지합니다. |

Afar는 해당 주소의 `GET /v1/info`가 휴대폰 앱을 허용하는 Afar 릴레이로 응답하는지 확인한 다음 페어링된 휴대폰을 옮깁니다. 휴대폰에서 다음번에 Afar를 열 때 바뀌므로 QR 코드를 다시 스캔할 필요가 없습니다([이전 방식](../dev/architecture.md#self-hosting)). 7일 안에 앱을 열지 않은 휴대폰은 다시 페어링해야 합니다. `/afar relay use <https address>`와 `/afar relay reset`(공유 릴레이로 복귀) 명령을 쓰면 선택 화면을 거치지 않고 같은 작업을 수행합니다. 휴대폰이 `AFAR_RELAY_URL`로 지정한 릴레이를 사용하기 시작하면 그 설정이 우선합니다(아래 참고).

### 내 도메인에서 휴대폰 앱 제공하기

전용 릴레이는 휴대폰 앱도 제공합니다. QR 코드는 릴레이 자체 주소(`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, 서버 도메인 또는 `https://<machine>.<tailnet>.ts.net`)로 앱을 열므로 Afar에서 호스팅하는 앱에 의존하지 않습니다. 호스팅된 앱과 동일한 빌드를 릴레이와 함께 배포하므로 별도 설정은 없습니다. 자세한 내용은 [내 릴레이에서 앱을 제공하는 방식](../dev/architecture.md#the-app-on-a-relay-of-your-own)을 참고하세요.

1. 위의 방법 중 하나로 릴레이를 설정하세요. Afar에서 한 번에 설정하거나, `pnpm deploy:own-relay --access-key`를 실행하거나, 키 파일을 지정해 Docker 이미지를 실행하면 됩니다.
2. `/afar`를 입력하거나 **New code**를 누르세요. 패널에서 QR 코드 아래에 **The app now loads from your own address: &lt;host&gt;** 문구가 표시됩니다.
3. QR 코드를 스캔해 페어링하세요. iPhone에서는 해당 주소로 접속해 Afar를 홈 화면에 추가하세요.

기존 휴대폰은 처음 앱을 설치한 주소를 유지하며 이전과 같이 새 릴레이로 연결됩니다. 새 주소에서 앱을 추가하는 것은 선택 사항입니다. 원한다면 휴대폰에서 새 주소를 열어 홈 화면에 추가한 뒤 새 코드로 페어링하세요. 나중에 Afar가 설정하는 릴레이도 기존에 페어링한 휴대폰을 허용합니다.

문제가 생기면 다음을 확인하세요.

- **QR 코드를 스캔해도 호스팅된 앱이 열립니다.** `curl <relay>/v1/info` 응답에 `"app"`이 있는지 확인하세요. 없다면 헬퍼를 찾지 못해 앱을 제외하고 Cloudflare 릴레이를 배포했거나(한 줄 안내가 나옵니다. 다시 설정하세요), Docker 이미지가 오래되었거나(다시 pull하세요), 프록시 뒤에서 릴레이가 하위 경로에 설정된 경우입니다. 앱은 주소의 루트에서 동작해야 합니다. `AFAR_APP_ORIGIN`을 설정했다면 그 값이 우선합니다.
- **프록시 뒤의 서버에서 앱이 `origin-refused`를 반환합니다.** 프록시가 원래 `Host` 헤더를 전달하거나 `X-Forwarded-Host`를 설정해야 합니다. Caddy는 둘 다 처리합니다. nginx에서는 `proxy_set_header Host $host;`를 추가하세요.
- **직접 운영하는 릴레이로 휴대폰을 옮길 때 “does not let the phone app in”이 표시됩니다.** 릴레이의 `ALLOWED_APP_ORIGINS`에 Afar가 알려 주는 주소 목록을 설정하고 다시 시도하세요. 호스팅된 앱 주소와 휴대폰이 페어링된 각 주소를 쉼표로 구분해 넣습니다.

### Afar로 내 Cloudflare 계정에 릴레이 배포하기

Afar는 내장 릴레이를 플러그인의 데이터 폴더에 기록합니다. 공유 릴레이와 같은 Worker가 플러그인의 `relay-bundle/` 폴더에 `wrangler.toml`과 함께 들어 있습니다. Durable Objects 두 개와 해당 마이그레이션을 포함하며 컴퓨터별 할당량은 없습니다. Afar는 그 폴더에서 `npx --yes --ignore-scripts wrangler@4.164.0`으로 Cloudflare의 도구인 Wrangler를 실행합니다. `relay/package.json`에 고정된 버전을 받아오며, 배포에 필요 없는 패키지 설치 스크립트는 실행하지 않습니다.

1. `afar-relay-` 뒤에 영문자나 숫자 여섯 자리를 붙인 고유 이름으로 `wrangler deploy`를 실행합니다. 휴대폰 앱은 Worker와 함께 정적 에셋으로 배포됩니다. Afar 헬퍼가 자체 내장 빌드를 파일로 기록합니다. Wrangler에 로그인하지 않았다면 `wrangler login`이 브라우저에서 Cloudflare를 엽니다. 로그인하거나 무료 계정을 만들면 배포를 다시 진행합니다. 로그인 정보는 Wrangler가 직접 보관하며 Afar는 읽거나 출력하거나 저장하지 않습니다.
2. Cloudflare 계정이 여러 개면 Afar가 사용할 계정을 묻습니다. Worker를 배포한 적 없는 계정은 먼저 무료 `workers.dev` 이름이 필요합니다. Afar가 안내하는 Cloudflare 페이지에서 이름을 선택하면 배포를 다시 진행합니다.
3. Afar는 Wrangler가 출력한 주소 `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`가 응답할 때까지 기다린 뒤 액세스 키 설정을 확인합니다. 새 `workers.dev` 이름이 응답하기까지 몇 분 정도 걸릴 수 있습니다. 처음 설정할 때는 Afar가 키를 생성해 Worker의 `RELAY_ACCESS_KEY` 시크릿에 설정합니다. `/v1/info`가 `"keyRequired": true`를 반환하면 이 컴퓨터에 키를 저장하고 휴대폰의 접속 주소를 옮깁니다. 업데이트할 때 릴레이가 키를 요구하고 Afar에 그 키가 저장되어 있으면 같은 키를 유지합니다. 기존 방은 각자 쓰던 토큰을 계속 사용합니다.
4. Wrangler의 로그인 정보는 해당 컴퓨터에 남으며, 그 정보로 Cloudflare 계정 전체를 관리할 수 있습니다. Afar에 이 정보가 다시 필요한 시점은 릴레이를 업데이트할 때뿐이므로 마지막에 Wrangler 로그아웃 명령인 `npx --yes --ignore-scripts wrangler@4.164.0 logout`을 안내합니다.

Node 22 이상이 필요합니다. 없으면 Afar가 한 줄로 알리고 [**Deploy to Cloudflare**](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) 버튼(저장소 공개 후 사용 가능)과 Docker를 이용하는 방법을 안내합니다. 설정을 다시 실행하면 동일한 Worker가 현재 Afar에 포함된 릴레이 버전으로 업데이트됩니다.

Cloudflare 무료 플랜의 하루 한도는 Worker 요청 100,000건([Workers 제한](https://developers.cloudflare.com/workers/platform/limits/)), Durable Objects 요청 100,000건, 실행 시간 13,000 GB·초, 읽기 500만 행, 쓰기 100,000행입니다. 저장 공간은 5 GB입니다([Durable Objects 요금](https://developers.cloudflare.com/durable-objects/platform/pricing/)). 일일 한도는 매일 00:00 UTC에 초기화됩니다. 한도를 넘으면 초기화될 때까지 요청이 실패하며 추가 요금은 없습니다. 전용 릴레이는 하루 할당량 전체를 쓸 수 있어 공유 릴레이에서 컴퓨터 한 대에 주어지는 할당량의 약 세 배입니다. Workers Paid 플랜은 일일 한도가 없고 월별 제공량도 더 큽니다(같은 문서 참고). 자체 서버에는 Cloudflare 한도가 적용되지 않습니다. 릴레이는 `DAILY_REQUEST_BUDGET`을 기준으로 당일 사용량을 집계해 80%부터 경고합니다.

### 내 서버나 항상 켜 두는 컴퓨터

서버와 Afar를 사용하는 컴퓨터에서 다음 설정을 차례로 진행하세요.

**서버 쪽**에는 Docker가 있는 상시 가동 장비를 준비합니다.

1. 직접 관리하는 디렉터리에 본인만 읽고 쓸 수 있는 키 파일을 한 번 만드세요. 업데이트에도 쓰므로 보관해 두세요.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   이 파일을 지정해 릴레이를 시작하세요. 이 컴퓨터의 로컬 포트 8787에서만 수신하고 볼륨에 데이터를 보관합니다. 재부팅하면 자동으로 다시 시작됩니다.

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   이미지는 릴레이를 릴리스할 때마다 배포됩니다(아래 참고). 첫 릴리스 전에는 체크아웃한 소스에서 `docker build -f relay/Dockerfile -t afar-relay .`로 빌드하세요.

2. 다음 중 하나로 바뀌지 않는 HTTPS 주소를 부여하세요.

   - **Caddy**를 사용하려면 도메인의 DNS를 서버로 지정하고 80, 443 포트를 연 뒤 `caddy reverse-proxy --from relay.example.com --to localhost:8787`을 실행하세요. 인증서는 Caddy가 직접 발급받습니다. WebSocket 연결을 전달하는 다른 리버스 프록시도 사용할 수 있습니다.
   - **이름 있는 Cloudflare Tunnel**을 사용하려면 Cloudflare에서 관리하는 도메인이 필요합니다. 대시보드에서 `http://localhost:8787`로 연결되는 공개 호스트 이름을 지정해 터널을 만들고 표시된 `cloudflared tunnel run --token <token>` 명령을 실행하세요([터널 만들기](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)).
   - **Tailscale Funnel**을 쓰면 별도 도메인 없이 고정된 `*.ts.net` 이름을 쓸 수 있습니다. `tailscale funnel --bg 8787`을 실행하세요. tailnet에서 HTTPS와 `funnel` 속성을 켜야 합니다([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).

   빠른 터널(`cloudflared tunnel --url`로 만드는 `trycloudflare.com` 주소)은 사용하지 마세요. 시작할 때마다 주소가 달라져 재시작 후에는 휴대폰이 릴레이를 찾지 못합니다([빠른 터널](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)).

3. HTTPS 주소의 `/v1/info`가 `"keyRequired": true`를 반환하는지 확인한 뒤 그 주소를 복사하세요. 예를 들면 `https://relay.example.com` 또는 `https://<machine>.<tailnet>.ts.net`입니다.

**Afar를 쓰는 컴퓨터**에서 `/afar relay`를 열고 **Other**를 선택해 주소를 입력하세요. Afar가 키를 요청하면 서버의 `relay.env`에서 `RELAY_ACCESS_KEY=` 뒤에 적힌 값을 입력하세요. 휴대폰의 접속 주소는 자동으로 바뀝니다.

자체 서버에는 Cloudflare 제한이 없습니다. 이미지에서는 릴레이의 일일 한도와 컴퓨터별 할당량이 꺼져 있어(`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`) 할당량 때문에 요청이 지연되지 않습니다. 팀이 서버 한 대를 공유한다면 [afar-core](#내-서버에서-팀-릴레이-운영하기)가 더 적은 자원으로 동작합니다.

### 도메인 없이 사내 네트워크에서 운영하기

시험 운영에는 도메인이나 인증서 없이 사내 서버의 `http://<private-ip>:<port>`에 릴레이를 두어도 됩니다. 업무 서버가 이 릴레이를 가리키도록 설정하고, 같은 네트워크의 휴대폰과 노트북에서 릴레이가 제공하는 앱을 엽니다. 메시지는 여전히 종단 간 암호화되지만 페이지 자체는 보호되지 않습니다. 알림, 설치, 앱 안에서 카메라로 스캔하기, 패스키 잠금, 오프라인 사용에는 HTTPS가 필요합니다. 설정 절차, Afar가 평문 HTTP로 허용하는 사설 주소 목록, HTTPS로 전환하는 방법은 [사설 네트워크 안내](private-network.md)를 참고하세요.

### 액세스 키로 팀 릴레이 보호하기

직접 운영하는 릴레이에 방을 만들려면 어떤 방식이든 키가 필요합니다. 휴대폰은 페어링 티켓과 방 토큰을 사용합니다. 키를 설정하기 전에 만든 방도 계속 동작합니다.

- **이 컴퓨터에서 Tailscale Funnel을 쓰는 경우** Afar가 로컬 비밀 값을 생성합니다. 루프백 포트에 직접 연결해 그 값을 제시하는 프로그램만 방을 만들 수 있습니다. Funnel을 거쳐 들어온 방 생성 요청은 거부됩니다.
- **내 Cloudflare 계정을 쓰는 경우** 설정 과정에서 Afar가 Worker의 시크릿을 지정하고 이 컴퓨터에 저장합니다. 클론한 소스에서 직접 배포할 때는 첫 배포에 `pnpm deploy:own-relay --access-key`를 사용하세요. 키는 터미널에 한 번만 표시됩니다. 수동으로 배포한 Worker는 해당 Worker를 소유한 계정에서 `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>`을 실행해 `RELAY_ACCESS_KEY`를 설정하세요.
- **내 서버를 쓰는 경우** Docker는 위에서 만든 비공개 환경 변수 파일에서 키를 읽습니다. `afar-core relay serve --team`을 시작하려면 `RELAY_ACCESS_KEY`가 필요합니다. 팀용 설치 도구를 쓰면 키가 자동으로 생성됩니다.

서버나 수동으로 배포한 Worker에 연결할 때는 각 컴퓨터의 `/afar relay`에서 **Other**를 선택해 주소를 입력하세요. 릴레이의 `GET /v1/info`가 `"keyRequired": true`를 반환하면 Afar가 그 컴퓨터에서 키를 요청합니다. `relay_setup`을 사용할 때도 Afar 대화 상자에 키를 입력하세요. 무인 설정을 하려면 그 컴퓨터의 비공개 환경 변수에 `AFAR_RELAY_URL`과 `AFAR_RELAY_KEY`를 모두 설정하세요.

**`AFAR_RELAY_KEY`** 환경 변수는 `AFAR_RELAY_URL`로 지정한 릴레이의 액세스 키이며 그 릴레이로만 전송됩니다. 서버 설정에서 `--relay <url> --relay-key <key>`를 지정하면 이 두 환경 변수로 Claude Code에 전달됩니다. Afar는 `/afar relay`에서 입력받은 키를 릴레이 주소별로 구분해 자체 저장소에 방 토큰과 함께 보관합니다. 이 컴퓨터가 해당 릴레이에 방을 만들 때(최초 페어링, 이전, 복구)에만 전송합니다. 페어링 QR 코드나 링크, 휴대폰, 대화 기록, 로그에는 들어가지 않습니다.

릴레이가 키를 거부하면 방 생성이 중단됩니다. Afar는 보관하던 키를 버리고 다시 입력하는 방법을 한 줄로 안내합니다. 릴레이는 키를 상수 시간에 비교하며, 키가 없으면 `relay-key-required`, 틀리면 `relay-key-wrong`과 함께 `401`을 반환합니다. 한 주소에서 시간당 생성 한도를 넘으면 해당 시간이 끝날 때까지 `429 rate-limited`를 반환합니다. 키를 쓰는 릴레이의 기본 한도는 600건이어서 사무실의 주소 하나를 공유하는 팀도 함께 시작할 수 있습니다. `RELAY_ROOMS_PER_HOUR`로 횟수를 정하며 0은 무제한입니다. Worker는 잘못된 키로 시도한 횟수도 포함합니다. `afar-core relay serve`는 한 시간에 잘못된 키를 12회 보낸 주소도 차단합니다. 키를 바꾸려면 릴레이에 새 키를 설정하고 각 컴퓨터에도 전달하세요. 기존 방은 자체 토큰으로 계속 동작합니다.

### 내 서버에서 팀 릴레이 운영하기

팀에서 사내 서버 한 대로 운영한다면 `afar-core relay serve --team`을 사용하세요. 5 MB짜리 프로그램 하나로 동작해 Docker나 별도 런타임이 필요 없습니다. 방은 폴더에 저장하고 내장된 휴대폰 앱은 릴레이 주소에서 제공합니다. 시범 운영할 때는 사내 네트워크에서 `http://<private IP>:<port>`로 접속합니다. 나중에 같은 릴레이를 Caddy 뒤에 두고 도메인과 HTTPS를 적용하면 휴대폰도 자동으로 따라갑니다.

1. **서버 사양을 정하세요.** 노트북에서 [측정한 결과](../dev/architecture.md#many-computers-on-one-relay), 컴퓨터 200대가 각각 휴대폰 3대로 동시에 스트리밍할 때 CPU 0.34코어와 메모리 21 MB(최대 29 MB)를 사용했습니다. 컴퓨터 50대에서는 0.09코어와 12 MB였습니다. 열린 소켓마다 약 15 KB와 파일 하나를 사용하고, 사용 중인 방마다 파일 하나가 더 필요합니다. 사용량이 많은 이용자 30~40명이라면 1 vCPU, 메모리 512 MB, 디스크 2 GB의 작은 VM으로 충분합니다. 방마다 우편함 크기는 최대 20 MB이며 휴대폰으로 보는 중에는 거의 저장하지 않습니다. systemd가 있는 Linux에서 x86-64와 ARM64를 지원합니다.
2. **Linux용 afar-core를 준비하세요.** 아래 스크립트는 고정된 릴리스를 받아 SHA-256을 확인합니다. 첫 `core-v*` 릴리스가 고정되기 전까지는 앱을 포함해 직접 빌드한 후 그 경로를 넘기세요. `pnpm -C packages/protocol build && pnpm -C web build`를 실행한 다음 `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl`(또는 `aarch64-unknown-linux-musl`)를 실행하고 `target/<target>/release/afar-core`를 서버에 복사합니다.
3. **스크립트를 실행하세요.** 서버에 체크아웃한 소스에서 root 권한으로 실행합니다. 시범 운영할 때는 서버의 사설 주소를 지정하세요.

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   `--bind`를 생략하면 서버의 외부 통신에 쓰는 사설 주소를 선택합니다. `--bind 0.0.0.0`은 모든 주소에서 수신하되 안내하는 주소는 같은 사설 주소입니다. 스크립트는 `/usr/local/bin`에 프로그램을 설치하고 로그인할 수 없는 시스템 사용자 `afar-relay`를 만듭니다. 액세스 키를 `/etc/afar-relay/relay.env`에 한 번 기록하고(`umask 077`으로 생성, 모드 0600, root 전용) `afar-relay.service`를 시작합니다. 서비스는 `--team`으로 실행하며 방을 `/var/lib/afar-relay`에 저장하고(`StateDirectory`), `LimitNOFILE=65536`을 적용합니다. Linux capability를 부여하지 않고, 시스템을 읽기 전용으로 두며, 전용 `/tmp`와 시스템 호출 필터를 사용합니다(`systemd-analyze security` 평가 1.4, OK). `GET /v1/health`가 응답하면 바로 쓸 수 있는 두 구성인 평문 HTTP와 Caddy를 경유하는 HTTPS 설정을 키와 함께 표시합니다. 다시 실행해도 키와 방을 유지하며, 달라진 부분이 있을 때만 수정하고 릴레이를 재시작합니다.
4. **키를 관리하세요.** 컴퓨터가 방을 만들 때만 필요하며 휴대폰에는 필요 없습니다. `sudo cat /etc/afar-relay/relay.env` 명령으로 다시 확인할 수 있습니다. 바꾸려면 키가 있는 줄을 삭제하고 스크립트를 다시 실행한 다음 새 키를 각 컴퓨터에 전달하세요. 기존 방은 계속 동작합니다.
5. **각 컴퓨터의 접속 주소를 한 번 설정하세요.** `~/.claude/settings.json`의 `env` 블록에 `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"` 형식으로 지정합니다. 또는 `/afar relay`에서 **Other**를 선택하고 주소를 입력한 뒤 Afar가 요청할 때 키를 넣습니다. 서버 설정에서는 `--relay http://10.0.0.5:8787 --relay-key <key>`를 사용해도 됩니다. 사내 네트워크의 휴대폰에서 같은 주소로 앱을 엽니다. 사설 주소의 평문 HTTP를 쓸 때 휴대폰과 모드에서 가능한 기능과 요구 사항은 [사설 네트워크 안내](private-network.md)를 참고하세요.
6. **필요할 때 도메인에 HTTPS를 적용하세요.** `relay.example.com`의 DNS를 서버로 지정하고 Caddy를 설치한 뒤 `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`을 실행하세요. 릴레이는 127.0.0.1에서만 수신하고 Caddy가 보낸 `X-Forwarded-For`를 신뢰합니다(`--trusted-proxy 127.0.0.1`). 따라서 주소별 한도는 Caddy 주소 하나에 합산되지 않고 클라이언트별로 적용됩니다. `/etc/caddy/Caddyfile`에 다음을 추가하세요.

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   이어서 `sudo systemctl reload caddy`를 실행하세요. `/afar relay use https://relay.example.com`(또는 새 `AFAR_RELAY_URL`)로 컴퓨터의 접속 주소를 옮기면 휴대폰은 QR 코드를 다시 스캔하지 않아도 새 주소로 연결됩니다.
7. **동작을 확인하세요.** `curl http://10.0.0.5:8787/v1/health`에 `ok`와 함께 방 수와 연결 수, 각각의 상한이 표시됩니다. 간단한 실행 로그는 `journalctl -u afar-relay`에서 확인할 수 있습니다. 릴레이를 재시작하면(업데이트, 재부팅 또는 `systemctl restart afar-relay`) 메모리 내용을 저장하고 모든 소켓에 재접속을 요청한 뒤(종료 코드 1012) 모든 방을 복원합니다. 휴대폰과 컴퓨터는 몇 초 안에 다시 연결됩니다.

| 옵션 | 환경 변수 | 기본값 | 동작 |
| --- | --- | --- | --- |
| `--team` | | 꺼짐 | 다른 컴퓨터가 방을 만들려면 액세스 키가 필요 |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` 또는 `::`는 모든 주소에서 수신 |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, 팀 모드 2,000 | 초과 시 `409 room-cap` |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, 팀 모드 10,000 | 시작할 때 열 수 있는 파일 수를 하드 리밋까지 높임(macOS가 거부하면 10,240). 방과 연결을 모두 수용할 수 없으면 연결 256개를 확보하기 위해 방 수부터 줄이고 한 줄로 알림. 연결을 16개도 확보할 수 없으면 `ulimit -n`과 `LimitNOFILE`을 안내하는 오류로 중단 |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, 키가 있으면 600 | 접속 원본 주소별로 적용. 0은 무제한 |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | 없음 | 여기에 지정한 상대가 보낸 `X-Forwarded-For`만 클라이언트 주소로 인정 |
| | `RELAY_ACCESS_KEY` | 없음 | `--team`으로 시작할 때 필수 |

**afar-core와 TypeScript 릴레이 중에서 선택하기.** 직접 운영하는 서버에는 `afar-core relay serve --team`이 적합합니다. Claude Code가 텍스트를 출력한 순간부터 휴대폰이 받을 때까지의 시간(p50 / p95)은 컴퓨터 50대에 각각 휴대폰 3대를 연결했을 때 145 / 267 ms, 200대에 각각 3대를 연결했을 때 148 / 271 ms였습니다. CPU 사용량은 0.1코어에서 0.34코어 사이였고, 메모리는 12 MB에서 29 MB 사이였습니다. 공유 릴레이와 코드가 같은 TypeScript 릴레이는 `workerd`(Docker 이미지)에서 컴퓨터 50대에 각각 3대를 연결했을 때 221 / 1,082 ms, 0.64코어, 211 MB였으며 Docker가 필요합니다([측정 결과](../dev/architecture.md#many-computers-on-one-relay)). 자체 서버 없이 Cloudflare 무료 플랜을 쓰거나 이미 팀 서비스를 Docker로 운영한다면 TypeScript 릴레이를 선택하세요.

### AI 에이전트에 설정 맡기기

위 작업은 모두 에이전트에게 평소 쓰는 말로 요청할 수 있습니다.

**Afar가 설치된 Claude Code를 쓴다면** Afar 플러그인이 세 가지 도구를 제공합니다. `relay_status`는 현재 릴레이, 오늘 사용량, 이 컴퓨터의 할당량을 보여 줍니다. `relay_setup`은 패널 버튼과 같은 설정을 실행하고, `relay_setup_here`는 서버 없이 이 컴퓨터에서 릴레이를 설정합니다([에이전트에 맡기는 방법](no-server.md#ai에-설정-맡기기)). 두 설정 도구 모두 변경 전에 컴퓨터에서 확인을 요청합니다. 다음 중 하나를 붙여 넣으세요.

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

**모드 도구 없이 클론한 소스에서 설정하는 경우** 내 터미널에서 `pnpm install`을 실행한 다음 `pnpm deploy:own-relay --access-key`를 실행하세요. Wrangler가 로그인을 위해 브라우저를 열 수도 있습니다. 명령은 릴레이 주소와 키를 한 번만 출력합니다. 둘 다 Afar의 릴레이 설정 대화 상자에 붙여 넣으세요. 또는 이 컴퓨터의 비공개 환경 변수에 `AFAR_RELAY_URL`과 `AFAR_RELAY_KEY`를 모두 설정하고 Claude Code를 재시작하세요. 키는 채팅에 붙여 넣지 마세요. 나중에 업데이트할 때는 같은 Worker 이름으로 `pnpm deploy:own-relay --name=afar-relay-xxxxxx`를 실행하면 기존 시크릿을 유지합니다.

다음에 시작할 때 `AFAR_RELAY_URL`이 휴대폰에서 아직 쓰지 않는 릴레이를 가리키면 Afar는 컴퓨터에 주소를 표시하고 그곳으로 옮길지 묻습니다. 프로젝트 저장소에 포함된 `.claude/settings.json`에서도 이 변수를 설정할 수 있습니다. 그래서 이용자가 동의하기 전에는 옮기지 않습니다.

동의 전이나 응답할 사람이 없는 환경(`claude -p`, SDK 프로그램, 백그라운드 호스트)에서 컴퓨터는 휴대폰이 쓰는 릴레이를 계속 사용하고, `/afar status`에서 변수가 지정한 릴레이를 별도로 표시합니다. 동의하면 `GET /v1/info`가 휴대폰 앱을 허용하는 Afar 릴레이로 응답하는지 확인한 다음, 같은 암호화 절차로 페어링된 휴대폰을 옮기고 대화 기록에 한 줄 남깁니다. 선택을 저장하므로 다시 묻지 않습니다. 거절한 경우에도 그 주소에 대한 선택을 기억하며, 나중에 `/afar relay use <address>`로 옮길 수 있습니다. 공유 릴레이나 로컬 `http://` 주소에는 이 절차를 적용하지 않습니다. 아직 릴레이가 응답하지 않으면 휴대폰이 쓰는 릴레이를 계속 사용하고 이유를 안내한 뒤 다음 시작 때 다시 묻습니다.

## 공유 릴레이와 휴대폰 앱(유지관리자용)

### 1. Cloudflare 로그인

```sh
pnpm --filter @afar/relay exec wrangler login
```

브라우저가 열리면 Cloudflare 계정에서 Wrangler 사용을 허용하세요. 결제 수단을 등록할 필요는 없습니다.

### 2. 릴레이 배포

```sh
pnpm deploy:shared-relay
```

이 명령은 `pnpm deploy:relay`에 컴퓨터별 하루 할당량(`ROOM_DAILY_BUDGET=30000`, [산정 기준](../../relay/README.md#budget-and-storage))을 설정한 것입니다. 전용 릴레이에서는 이 제한을 끕니다. Wrangler가 `https://afar-relay.<account>.workers.dev` 같은 주소를 출력합니다. 브라우저에서 열면 Afar 릴레이가 동작 중임을 알리는 짧은 페이지가 나옵니다.

### 3. 휴대폰 앱 배포

다음 명령으로 빌드하고 배포하세요. `web/`을 변경할 때마다 다시 실행합니다. `web/wrangler.toml`을 사용해 `web/dist`를 정적 에셋으로 배포합니다. Cloudflare의 새 정적 사이트는 Workers에서 제공합니다. `relay/`에서 `wrangler pages project create`를 실행하면 릴레이가 앱 이름으로 한 번 더 배포되므로 해당 Pages 명령은 쓰지 마세요.

```sh
pnpm deploy:web
```

Wrangler가 앱 주소 `https://afar-app.<account>.workers.dev`를 출력합니다. 브라우저가 어느 경로로 이동해도 `index.html`을 반환하도록 설정되어 있어(`not_found_handling`) `/settings`나 세션 링크를 새로고침해도 열립니다. 빌드에 콘텐츠 보안 정책을 담은 `_headers`가 포함되므로 휴대폰에서 이 주소를 바로 사용할 수 있습니다.

**앱 오리진은 계속 유지해야 합니다.** 휴대폰의 키가 이 오리진에 저장되므로 나중에 앱 주소를 바꾸면 모든 휴대폰을 다시 페어링해야 합니다. 도메인을 사용할 예정이면 첫 페어링 전에 `afar-app` Worker에 연결하세요.

### 4. 앱에서 릴레이에 연결하도록 허용하기

릴레이는 목록에 지정한 앱 오리진에서 온 브라우저 요청만 허용합니다. 앱 주소를 지정해 다시 배포하세요.

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

설정을 유지하려면 `relay/wrangler.toml`의 `[vars]`에 같은 값을 넣고 커밋하세요.

### 5. 플러그인의 접속 주소 설정

배포한 주소를 플러그인에 내장하기 전에 시험하려면 두 주소를 지정해 Claude Code를 시작하세요.

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

Windows PowerShell에서는 먼저 `$env:AFAR_RELAY_URL = "..."`과 `$env:AFAR_APP_ORIGIN = "..."`로 설정하세요. 그다음 `/afar`를 입력하면 배포한 앱을 여는 QR 코드가 표시됩니다.

동작을 확인한 뒤 `plugin/src/config.ts`의 `PUBLIC`에 두 주소를 적으세요. 이후 설치된 플러그인은 별도 설정 없이 해당 주소를 사용합니다.

## 릴레이 이미지 릴리스

`/afar relay`와 위 절차에서 사용하는 이미지는 태그를 기준으로 **Release the relay image** 워크플로가 배포합니다([워크플로 정의](../../.github/workflows/release-relay.yml)).

1. `relay/package.json`의 `version`을 설정하고 커밋한 뒤 `main`을 푸시하세요. 릴레이는 `/v1/info`에서 이 버전을 반환합니다.
2. `git tag relay-v0.1.0`과 `git push origin relay-v0.1.0`을 실행하세요. 태그가 `relay/package.json`의 버전과 다르면 워크플로가 거부합니다.
3. x86-64와 ARM 러너에서 각각 이미지를 빌드하고 `/v1/info` 응답을 확인한 뒤 두 아키텍처 모두에 대해 `ghcr.io/nk-batman21/afar-relay:0.1.0`과 `:latest`를 배포합니다.
4. 처음 한 번은 GitHub에서 패키지 설정을 열어 공개로 바꾸세요. 비공개로 두면 로그인하지 않은 사용자는 `docker run`으로 이미지를 받을 수 없습니다.

## afar-core 릴리스

Chrome 헬퍼는 GitHub 릴리스로 제공되며 모드가 내려받아 검증합니다([배포 방식](../dev/chrome-link.md#distribution)).

1. `core/Cargo.toml`의 `version`을 새 버전으로 설정하고 커밋한 뒤 `main`을 푸시하세요.
2. 그 커밋에 태그를 붙이고 태그를 푸시하세요. 태그가 `core/Cargo.toml`의 버전과 다르면 워크플로가 거부합니다.

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. 저장소의 **Actions** 탭에서 **Release afar-core**가 완료될 때까지 기다리세요. `afar-core-<target>` 파일 6개와 체크섬 파일 `SHA256SUMS`가 포함된 `core-v0.2.0` 릴리스가 공개됩니다.
4. 모드에 사용할 버전을 고정하고 다시 빌드하세요.

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. `plugin/src/browser/core-release.ts`와 `plugin/hooks/register.js`를 함께 커밋하세요. 이후 `/afar chrome connect`는 해당 릴리스를 내려받습니다.
6. `scripts/afar-team-relay.sh`에도 동일한 릴리스를 고정하세요. `PIN_VERSION`, `PIN_BASE_URL`(끝이 `/`인 릴리스 다운로드 주소), `SHA256SUMS`에 있는 `afar-core-x86_64-unknown-linux-musl`과 `afar-core-aarch64-unknown-linux-musl`의 SHA-256을 지정합니다. 이후 스크립트는 `--binary` 없이 해당 릴리스를 설치합니다.

릴리스 없이 빌드를 시험하려면 **Run workflow**로 워크플로를 수동 실행하세요. 동일한 파일이 워크플로 아티팩트로 올라갑니다.

테스트 빌드는 헬퍼를 플러그인에 포함하므로 어느 OS에서든 같은 방법으로 설치합니다([배포 방식](../dev/chrome-link.md#distribution)). 헬퍼 파일 이름을 `afar-core-<target>[.exe]`와 `afar-net-<target>[.exe]`로 지정해 한 폴더에 넣으세요. `plugin/`에서 `node scripts/pin-bundle.mjs <that folder>`와 `node scripts/build.mjs`를 실행하고 패키징한 플러그인의 `bin/`에도 같은 파일을 복사하세요. 테스터는 `claude plugin marketplace add <folder>/afar`와 `claude plugin install afar@afar`를 실행합니다. 이 테스트용 고정 설정은 커밋하지 마세요. `pin-core.mjs`가 릴리스용 버전으로 덮어씁니다.

## 선택 사항: 직접 연결할 수 없는 휴대폰을 위한 TURN

직접 연결 기능이 릴리스된 후에만 필요합니다. TURN 환경 변수와 시크릿은 [릴레이 README](../../relay/README.md#cloudflare-setup)에 있습니다. Cloudflare가 TURN을 켜기 전에 결제 수단을 요청할 수 있습니다. 릴레이는 사용량을 검사해 월간 무료 한도 1,000 GB에 도달하기 한참 전에 자격 증명 발급을 중단합니다.
