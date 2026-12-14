# 브라우저에서 서버의 Claude Code 사용하기

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · [简体中文](../zh-CN/server.md) · [日本語](../ja/server.md) · **한국어** · [Español](../es/server.md) · [Português (Brasil)](../pt-BR/server.md) · [Deutsch](../de/server.md) · [Français](../fr/server.md)</sub>

사용자마다 Linux 서버를 한 대씩 준비하고, 각자 자신의 서버에서 Claude Code의 로그인 절차를 거쳐 본인의 Claude 계정에 로그인합니다. 초기 설정을 마치면 터미널을 다시 열 필요 없이 브라우저나 휴대폰에서 Claude Desktop처럼 사용할 수 있습니다. 세션은 서버에서 실행되므로 노트북을 덮어도 작업이 계속됩니다.

각자 자신의 서버에서 자기 Claude 계정을 사용하세요. 로그인 정보를 공유하지 마세요. Afar는 Claude 로그인 코드, 토큰, 비밀번호를 읽거나 저장하거나 전달하지 않으며 Claude Code 자체를 변경하지도 않습니다.

Claude Desktop의 SSH 환경으로도 서버에 접속할 수 있습니다. Afar는 앱 설치가 어려운 업무용 노트북이나 Chromebook에서도 OS에 관계없이 브라우저로 쓸 수 있습니다. 휴대폰으로 접속하거나 노트북이 절전 상태인 동안에도 세션을 계속 실행하고 싶을 때도 편리합니다.

## SSH에서 tmux로 바로 시작하기

이미 SSH로 서버의 Claude Code를 사용하고 있다면 플러그인만 추가하면 됩니다. SSH 창을 닫아도 세션이 유지되도록 `tmux` 안에서 Claude Code를 실행하세요.

```sh
tmux new -s afar
claude
```

그 안에서 [Afar를 설치](getting-started.md)한 뒤 `/afar`를 입력해 터미널의 QR 코드를 스캔하거나, `/afar pair link`를 입력해 나온 링크를 브라우저에서 여세요. SSH 창을 닫아도 세션은 계속 실행되며 휴대폰에서 제어할 수 있습니다. 터미널로 돌아가려면 `tmux attach -t afar`를 실행하세요.

사용자가 브라우저로만 접속하는 서버에서 로그아웃하거나 재부팅한 뒤에도 Claude Code를 사용할 수 있게 하려면 아래 절차를 따르세요.

## 관리자 설정

1. Ubuntu 22.04, Ubuntu 24.04 또는 Debian 12 서버를 만들고, 이용할 사람을 위한 일반 사용자 계정을 만드세요. root 계정은 사용하지 않습니다. 몇 개의 세션을 동시에 실행하는 데는 메모리 2 GB면 충분합니다.
2. 해당 사용자 계정으로 SSH에 접속하거나 관리자 계정에서 `sudo -iu <their user>`를 실행한 뒤 다음 명령을 실행하세요.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   이 주소는 `main`의 최신 내용을 가져오므로 시험용으로만 사용하세요. Afar 릴리스가 나오면 릴리스 태그에서 스크립트를 받아 실행 전에 같은 릴리스에 공개된 체크섬과 대조하세요. 이렇게 하면 배포된 파일과 정확히 같은 파일을 실행할 수 있습니다. `<tag>`와 `<sha256>` 값은 릴리스 페이지에서 가져옵니다.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   팀 전용 릴레이를 쓰려면 `--relay https://relay.example.com` 옵션을 추가하세요([아래 설명](#여러-서버에서-릴레이-하나-사용하기)).

   스크립트는 다시 실행해도 됩니다. 이미 끝난 단계는 확인만 하고 빠진 부분만 보완합니다. 실행 순서는 다음과 같습니다.
   1. `curl`과 `tmux` 중 없는 프로그램을 apt로 설치합니다. 필요하면 sudo 비밀번호를 요청합니다.
   2. Anthropic의 공식 설치 프로그램(`https://claude.ai/install.sh`)으로 Claude Code를 설치합니다.
   3. 마켓플레이스(`nk-batman21/afar`)에서 Afar 플러그인을 설치합니다. 브라우저가 처음 연결될 때 플러그인에 지정된 버전과 대조해 Afar 헬퍼도 가져옵니다.
   4. Afar용 Claude Code를 systemd 사용자 서비스 `afar-host.service`로 백그라운드에서 실행합니다. `/afar keep-on`이 만드는 것과 같은 서비스입니다. linger를 활성화해 부팅 시 시작되고 로그아웃 후에도 유지되게 합니다. systemd가 없으면 즉시 시작한 뒤 사용자의 crontab에 `@reboot` 항목을 추가합니다.
   5. 사용자가 Claude Code에 로그인했는지 확인합니다. 로그인 전이면 `claude`를 시작해 사용자가 자신의 계정으로 한 번 로그인하게 합니다(아래 참고).
   6. 일회용 페어링 링크를 출력합니다.
3. 공용 채널에 올리지 말고 개인 메시지 등 비공개 경로로 이용자에게 링크를 보내세요. 10분 안에 한 번만 쓸 수 있습니다. 만료되면 터미널에서 `sh afar-server.sh pair-link`를 실행해 새 링크를 발급합니다. 터미널을 할당하지 않은 SSH 연결(`ssh`에 `-t` 옵션을 생략한 경우)에서는 설정 스크립트가 링크 대신 이유를 알리고, `pair-link`도 실행을 거부합니다.

서버가 여러 대면 각 서버에서 해당 사용자 계정으로 같은 명령을 실행하세요(다음 절 참고). 본인이 직접 해야 하는 단계는 로그인뿐입니다.

## 여러 서버에서 릴레이 하나 사용하기

팀의 모든 서버가 자체 도메인의 Afar 릴레이 한 대에 접속하도록 설정할 수 있습니다([내 릴레이 운영하기](deploy.md#내-릴레이)). 예를 들어 `https://relay.example.com`을 쓴다면 설정 시 다음처럼 지정합니다.

```sh
sh afar-server.sh --relay https://relay.example.com
```

옵션 대신 `AFAR_RELAY_URL`을 설정해도 됩니다. 내부 네트워크의 릴레이에는 `--relay http://10.0.0.5:8787`처럼 평문 HTTP를 사용할 수 있습니다. 세션과 페어링은 종단 간 암호화되지만 릴레이 액세스 키는 네트워크를 평문으로 통과하므로 신뢰하는 네트워크에서만 사용하세요. 릴레이에 액세스 키(`RELAY_ACCESS_KEY`, [액세스 키 설정](deploy.md#액세스-키로-팀-릴레이-보호하기))가 있다면 키도 전달합니다.

Worker와 `afar-core relay serve` 모두 방을 만들 때(`Authorization: Bearer <key>` 헤더를 포함한 `POST /v1/rooms`)만 키를 확인합니다. 이때 `/v1/info`의 응답에는 `"keyRequired": true`가 표시됩니다. 키가 없으면 `relay-key-required`, 틀리면 `relay-key-wrong`으로 거부되며 잘못된 키를 반복해서 보내는 주소에는 시간당 제한이 적용됩니다. 페어링, 휴대폰 접속, 이후의 모든 호출은 방 자체의 토큰을 사용합니다. 키를 설정하기 전에 만든 방도 그대로 동작합니다. 키는 모르는 사람이 릴레이를 새로 쓰는 것을 막지만, 이미 방을 만든 컴퓨터의 접근까지 막지는 않습니다.

키를 전달하려면 본인만 읽을 수 있는 파일에 넣어 `--relay-key-file <file>`을 지정하거나 먼저 셸에서 `AFAR_RELAY_KEY=<key>`를 설정하세요. `--relay-key <key>`도 동작하지만 명령줄은 서버의 다른 사용자에게도 프로세스 목록에 보입니다. 설정 스크립트는 줄바꿈이나 다른 제어 문자가 있는 키를 거부합니다.

키는 백그라운드 서비스 환경에만 들어가며, 해당 사용자만 읽을 수 있는 유닛 파일에 저장됩니다. systemd가 없으면 마찬가지로 본인만 읽을 수 있는 `~/.claude/afar-host/host.env`에 저장합니다. crontab, 명령줄, 페어링 링크에 넣거나 화면에 출력하지 않습니다. 브라우저에서 백그라운드 Claude Code를 통해 여는 세션의 환경에는 키가 없으므로 그 안의 Claude Bash 도구에도 보이지 않습니다. Afar는 자체 저장소에 방 토큰과 함께 키를 보관합니다.

설정 스크립트는 HTTPS 주소 또는 사설망에서만 접근할 수 있는 호스트를 가리키는 평문 `http://` 주소인지 검사합니다. 허용 대상은 루프백, IPv4의 10/8, 172.16/12, 192.168/16, 100.64/10, 169.254/16, IPv6의 fc00::/7, fe80::/10, 점이 없는 호스트 이름, 또는 .local, .lan, .internal, .intranet, .corp, .home.arpa, .localhost로 끝나는 이름입니다. `<relay>/v1/info`가 Afar 릴레이로 응답하는지도 확인합니다. 어느 검사든 실패하면 이유를 한 줄로 표시하고 Claude Code를 설치하거나 서비스를 설정하기 전에 중단합니다.

서버는 처음부터 지정한 릴레이를 쓰므로 확인을 묻거나 공유 릴레이에서 이전할 일이 없습니다. 릴레이가 앱도 제공한다면 페어링 링크가 해당 도메인의 앱을 엽니다. 나중에 `--relay` 없이 다시 실행해도 기존 릴레이와 키는 유지됩니다. `/afar keep-on`은 실행한 세션의 환경을 사용해 같은 서비스를 다시 작성합니다. `AFAR_RELAY_URL`과 `AFAR_RELAY_KEY` 값이 같은 세션에서만 실행하거나 이후 이 스크립트를 다시 실행하세요.

내 컴퓨터에서 서버와 사용자 목록을 순서대로 설정하는 예입니다.

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

키는 SSH로 암호화된 표준 입력을 통해 해당 사용자만 읽을 수 있는 파일로 전달됩니다. 어느 쪽 컴퓨터에서도 명령줄에 나타나지 않습니다.

설정이 끝날 때마다 해당 서버 이용자에게 보낼 페어링 링크가 표시됩니다. 터미널을 할당하지 않은 경우(`-t` 없이 `ssh` 실행)에는 로그인 화면을 시작하지 않고 로그인 방법만 안내하며, 링크도 만들지 않습니다. 나중에 이용자가 `claude`로 로그인한 뒤 터미널에서 `sh afar-server.sh pair-link`를 실행하면 새 링크가 발급됩니다.

## 사무실에서는 사내 릴레이, 외부에서는 Tailscale 사용하기

한 서버에 두 가지 경로로 동시에 접속할 수 있습니다. 사무실 기기는 사설 주소의 사내 릴레이를 사용하고 외부에서는 VPN 없이 Tailscale Funnel의 `https://<name>.<tailnet>.ts.net`으로 같은 서버에 접속합니다. 한 개 또는 여러 개의 Tailscale 계정으로 공개할 수 있으며, 각 계정은 고유 주소를 가진 별도 ID가 됩니다. 어느 경로를 쓰든 같은 세션에 접속합니다. 여러 경로가 등록된 기기는 현재 경로가 응답하지 않으면 몇 초 안에 다음 경로로 전환합니다([릴레이 연결 경로](../dev/relay-paths.md)).

1. 사내 릴레이의 액세스 키를 본인만 읽을 수 있는 파일에 넣으세요. 터미널(`ssh -t`)에서 릴레이 주소를 지정하고 계정마다 `--tailscale` 옵션을 하나씩 붙여 설정 스크립트를 실행합니다.

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. 스크립트가 ID마다 Tailscale 로그인 페이지를 하나씩 표시합니다. 각 페이지를 직접 열어 해당 계정으로 로그인하세요. 무료 계정도 됩니다. 먼저 여는 사람이 해당 노드의 소유자가 되므로 다른 사람에게 페이지를 보내지 마세요. Tailscale이 요청하면 안내된 버튼으로 HTTPS와 Funnel을 켭니다. 이후 Afar가 자동으로 진행하며 페어링된 모든 기기에서 각각의 주소로 접속할 수 있게 됩니다.
3. 각 ID의 상태를 확인하거나 로그인 페이지를 다시 표시하려면 다음 명령을 사용하세요.

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. 기기마다 별도의 페어링 링크를 만드세요. 링크 하나는 기기 하나에만 쓸 수 있습니다.

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   어떤 경로로 페어링해도 기기에 나머지 경로가 전달되므로 사무실 노트북을 집에 가져가도 계속 쓸 수 있습니다.
5. 나중에 세션을 열지 않은 상태에서 다른 릴레이를 추가하려면 `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`을 쓰세요. 삭제는 `path remove <address>`, 목록 확인은 `path list`입니다. 세션 안에서는 `/afar relay add <address>`를 입력하거나 패널의 **Relay** 행에서 **Add a path**를 선택하세요.

다시 실행해도 이미 동작하는 구성은 바뀌지 않습니다. 이름에는 영문 소문자, 숫자, 하이픈을 쓸 수 있습니다. 주소와 공개 인증서 로그에 이름이 남으므로 사람 이름이나 서버의 실제 이름은 사용하지 마세요. 각 ID는 별도 systemd 사용자 서비스로 실행됩니다. 첫 번째는 `afar-net.service`, 나머지는 `afar-net-<name>.service`이며 모두 서버의 루프백 포트에 있는 같은 릴레이를 공개합니다. `/afar doctor`에서 각 주소와 키 만료일을 확인할 수 있습니다.

## 소스에서 설치하기

서버에서 GitHub에 접속할 수 없거나 자체 빌드를 사용하려면 다음 파일을 한 번 빌드한 뒤 각 서버로 복사하세요.

- `afar-src.tar.gz`는 소스 아카이브입니다. `git archive --format=tar.gz -o afar-src.tar.gz HEAD`로 만들며, 빌드된 `plugin/hooks/register.js`가 포함됩니다.
- Linux용 `afar-core`에는 휴대폰 앱과 확장 프로그램이 들어갑니다. `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build`를 실행한 다음 `cargo build --release -p afar-core --target x86_64-unknown-linux-musl`을 실행합니다. 릴리스 빌드에 쓰는 `cargo zigbuild`를 사용해도 됩니다.
- Linux용 `afar-net`은 `net/`에서 `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`를 실행해 만듭니다.

각 서버에서 실제 이용자 계정으로 로그인하고, 다른 사람이 쓸 수 없는 본인 폴더에 파일을 보관하세요. 다음처럼 소스를 풀고 설정 스크립트를 실행합니다.

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>`(또는 `AFAR_SERVER_MARKETPLACE`)는 `.claude-plugin/marketplace.json`이 들어 있는 폴더에서 플러그인을 설치합니다. Claude Code가 해당 폴더에서 직접 플러그인을 읽으므로 그대로 두세요. 업데이트할 때는 새 아카이브를 같은 위치에 덮어쓰거나 다른 폴더에 푼 뒤 새 폴더를 지정해 설정을 다시 실행합니다. 서버에서 접근할 수 있다면 `owner/repo`도 사용할 수 있습니다.
- `--core-bin <path>`와 `--net-bin <path>`(또는 `AFAR_CORE_BIN`과 `AFAR_NET_BIN`)를 지정하면 백그라운드 Claude Code에 Afar 헬퍼와 Tailscale 노드의 전체 경로를 알려 줍니다. 해당 사용자가 실행할 수 없는 프로그램이나 다른 사용자가 수정하거나 교체할 수 있는 경로는 거부합니다. 두 프로그램 모두 대조할 고정 버전이 없으므로 화면이 있는 컴퓨터에서는 이용자가 Afar 패널에서 **Use it**을 눌러야 `AFAR_CORE_BIN`으로 지정한 헬퍼가 실행됩니다. 패널이 없는 서버에서는 설정 명령줄에 `--core-bin`을 직접 지정하는 것이 이 승인에 해당합니다. 스크립트가 `pair-link`처럼 전용 폴더(`~/.claude/afar-host/links`)를 통해 백그라운드 Claude Code에 승인을 기록하도록 요청합니다. 서비스 자체에 지정된 경로만 기록한 뒤 서비스를 한 번 다시 시작해 헬퍼를 즉시 사용합니다. 환경 변수로만 지정한 경로는 서비스 설정에 들어가더라도 승인되지는 않습니다. `--tailscale` ID와 이 ID들이 서버에서 공개하는 릴레이는 여기에 지정한 프로그램을 실행합니다.
- 이 옵션 없이 다시 실행하면 서비스에 이미 지정된 경로를 유지합니다. `/afar keep-on`은 실행한 세션의 환경을 기준으로 서비스를 다시 작성해 이 경로들을 지우므로, 이런 서버에서는 설정 스크립트를 다시 실행하세요.

## 이용자 사용법

1. **처음 한 번 로그인하세요.** 관리자의 설정 스크립트가 요청하면 서버에서 `claude`를 실행하세요. 관리자가 SSH 세션을 열어 줘도 됩니다. 초기 화면의 안내를 따라 본인의 Claude 계정으로 로그인한 뒤 `/exit`를 입력합니다. Claude Code 자체의 로그인 절차이며 Afar는 관여하지 않습니다. 나중에 로그인만 다시 하려면 `claude auth login`을 실행하세요.
2. **링크를 여세요.** 사용할 브라우저(Chrome, Edge, Safari 또는 Firefox)에서 열고, 서버 이름과 관리자의 설정 화면에 나온 키가 맞는지 확인하세요. 브라우저에 이름을 붙이고 **이 브라우저 페어링**을 누릅니다.
3. **세션을 시작하세요.** **새 세션**을 누르고 프로젝트 폴더를 선택하거나 새로 만든 뒤 메시지를 입력하세요. Claude Code는 명령을 실행하거나 파일을 편집하기 전에 확인을 요청하며, 질문은 브라우저에 표시됩니다. 노트북을 덮어도 세션은 서버에서 계속 실행됩니다. 페어링된 브라우저나 휴대폰으로 언제든 이어서 작업할 수 있습니다.

휴대폰에서도 쓰려면 관리자에게 링크를 하나 더 받아 휴대폰에서 여세요. 링크 하나로 브라우저나 휴대폰 하나만 페어링할 수 있습니다.

## 브라우저 삭제하기

브라우저 앱의 **설정**에서 **{computer}와 연결된 기기**를 열어 더 이상 쓰지 않는 브라우저를 삭제하세요. {computer} 자리에는 서버 이름이 표시됩니다. 링크로 연결한 기기에는 서버에서 `/afar`를 실행했을 때처럼 **링크로 페어링**이라고 나옵니다. 관리자는 서버에서 `claude`를 실행한 뒤 `/afar`의 **Devices**에서도 삭제할 수 있습니다.

## 페어링 링크를 보호하는 방식

- **링크 자체가 비밀입니다.** 유효 시간 안에 링크를 먼저 열어 페어링한 브라우저에서 해당 서버의 Claude Code를 쓸 수 있습니다. 그래서 개인 메시지 등 비공개 경로로만 보내며, 서버에서 별도 코드를 입력할 필요가 없습니다.
- **한 번만 사용할 수 있습니다.** 릴레이는 링크의 첫 연결 요청만 받고, 서버도 첫 브라우저와 페어링한 뒤 접수를 닫습니다. 다시 열면 이미 사용한 링크라고 표시됩니다. 본인이 쓰지 않았는데 이 표시가 나오면 링크가 유출된 것입니다. 위의 절차대로 모르는 브라우저를 삭제하고 새 링크를 요청하세요.
- **10분 후 만료됩니다.** 그 뒤에는 릴레이와 서버에서 모두 사라집니다. 링크 기능보다 오래된 릴레이는 5분을 허용하며 이 경우 링크에는 4분으로 표시됩니다.
- **발급과 시도 횟수가 제한됩니다.** 서버 한 대에서 동시에 열어 둘 수 있는 링크는 2개, 릴레이에 둘 수 있는 페어링 티켓은 종류를 모두 합쳐 서버당 3개입니다. 릴레이는 주소별 페어링 시도 횟수도 제한합니다.
- **페이지를 열기만 해서는 페어링되지 않습니다.** 채팅 앱의 링크 미리보기나 보안 검사기가 페이지를 불러와도 페어링 요청을 보내지 않습니다. 브라우저는 서버 이름, 키, 릴레이를 먼저 표시하고 이용자가 버튼을 눌러야 페어링합니다. 비밀값은 브라우저가 서버로 보내지 않는 링크의 `#` 뒤에 남습니다.
- **이용자 계정으로 터미널에서만 요청할 수 있습니다.** `pair-link`는 해당 사용자만 열 수 있는 폴더(`~/.claude/afar-host/links`, 모드 700)에 요청을 기록하고 백그라운드 Claude Code는 응답 전에 이를 확인합니다. 표준 입력과 출력이 모두 터미널에 연결되어 있어야 하므로 Claude의 Bash 도구처럼 같은 사용자로 실행되더라도 터미널이 없는 프로세스는 이 명령을 직접 실행할 수 없습니다.
- **링크로 페어링하면 기록과 알림이 남습니다.** 이용자 권한으로 동작하는 프로세스가 백그라운드 Claude Code에 직접 링크를 요청할 가능성은 있습니다. 예를 들어 세션이 프롬프트 인젝션의 영향을 받은 경우입니다. 링크로 페어링할 때마다 서버의 `~/.claude/afar-host/paired-by-link.log`에 한 줄을 추가하고 링크를 만든 세션(`/afar pair link`)에도 기록합니다. 이미 페어링된 모든 브라우저와 휴대폰에는 “새 기기가 링크로 페어링됐어요: {name}” 알림이 닫을 때까지 표시됩니다. 모르는 기기라면 삭제하세요.
- 페어링 이후의 통신은 QR 코드로 휴대폰을 페어링했을 때와 똑같이 모두 종단 간 암호화됩니다([암호화와 페어링](../dev/architecture.md#crypto-and-pairing)).

## 문제 해결

| 증상 | 해결 방법 |
| --- | --- |
| `Afar's background Claude Code did not answer` | `systemctl --user status afar-host`와 `journalctl --user -u afar-host -n 50`으로 상태와 로그를 확인하고 `sh afar-server.sh`를 다시 실행해 복구하세요. |
| 브라우저에 링크가 만료되었거나 이미 사용되었다고 표시됨 | `sh afar-server.sh pair-link`로 새 링크를 요청하세요. 본인이 사용하지 않았다면 모르는 브라우저를 삭제하세요. |
| 브라우저에 키가 일치하지 않는다고 표시됨 | 링크가 바뀌었거나 다른 서버의 링크입니다. 페어링을 멈추고 관리자에게 새 링크를 요청하세요. |
| 브라우저에서 서버가 오프라인으로 표시됨 | 서버가 꺼졌는지 확인하세요. 백그라운드 Claude Code가 중지됐다면 `systemctl --user restart afar-host`로 다시 시작하세요. |
| 새 세션이 시작되지 않음 | 브라우저에 이유가 표시됩니다. 로그인이 필요하면 `claude`를 실행한 뒤 `/login`으로 로그인하세요. 초기 질문이 남았으면 `claude`를 실행해 답하세요. 버전이 너무 오래됐으면 `claude update`를 실행하세요. |
| 재부팅한 뒤 누군가 로그인할 때까지 응답이 없음 | linger가 꺼져 있습니다. `sudo loginctl enable-linger <user>` 명령을 실행하세요. |
| 30분 동안 사용하지 않으면 세션이 종료됨 | tmux가 없어 세션이 터미널 없이 실행되고 있습니다. `sudo apt-get install tmux`를 실행해 설치하세요. |
| `sudo -iu`에서 `could not start afar-host.service`가 표시됨 | 해당 로그인에는 사용자 서비스 관리자가 아직 없습니다. `sudo loginctl enable-linger <user>` 명령을 실행한 뒤 스크립트를 다시 실행하세요. |

끄려면 서버의 Claude Code 세션에서 `/afar keep-off`를 실행하세요. 백그라운드 Claude Code를 중지하고 해당 서비스를 제거합니다. 서비스는 자체 프로세스만 중지하므로(`KillMode=process`) 호스트를 재시작해도 브라우저에서 이미 연 세션과 진행 중인 작업은 유지됩니다. 그 세션 안에서 keep-off를 입력하는 경우도 많습니다. 세션은 tmux 안에서 계속 실행됩니다. `tmux ls`로 목록에서 `afar-...` 형태의 이름을 확인하고 `tmux kill-session -t afar-...`로 하나씩 종료할 수 있습니다. 창이 없는 세션은 30분간 유휴 상태가 되면 끝납니다. 호스트가 꺼진 뒤에는 휴대폰과 브라우저에서 이 세션들에 접속할 수 없습니다.

다른 운영체제에서는 절차가 조금 다릅니다. macOS 서버에서는 스크립트 대신 Claude Code 세션에서 `/afar keep-on`을 사용합니다. LaunchAgent로 동작하므로 부팅 시점이 아니라 로그인할 때 시작됩니다. 다른 Linux 배포판은 `curl`과 `tmux`가 이미 설치되어 있으면 사용할 수 있습니다. 스크립트의 패키지 설치는 apt만 지원합니다. systemd가 없으면 cron이 호스트를 시작하며 `/afar keep-off`로는 해당 항목이 삭제되지 않습니다. `crontab -e`로 직접 지우세요.
