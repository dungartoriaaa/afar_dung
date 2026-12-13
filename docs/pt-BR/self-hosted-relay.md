# Relay em servidor próprio

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · [简体中文](../zh-CN/self-hosted-relay.md) · [日本語](../ja/self-hosted-relay.md) · [한국어](../ko/self-hosted-relay.md) · [Español](../es/self-hosted-relay.md) · **Português (Brasil)** · [Deutsch](../de/self-hosted-relay.md) · [Français](../fr/self-hosted-relay.md)</sub>

Para rodar o relay do Afar no seu servidor Linux, use `afar-core relay serve`. É um programa pequeno que dispensa Docker e um ambiente de execução separado. Ele guarda as salas em uma pasta e serve o app do celular no próprio endereço. Um único relay pode atender a equipe inteira.

Há duas formas de executá-lo:

- **Manualmente**, como descrito abaixo. Não exige acesso root e funciona bem para um piloto ou para uso individual.
- **Como serviço do systemd**, com `scripts/afar-team-relay.sh`. O script instala um serviço com permissões restritas que inicia junto com o sistema. Veja [Relay da equipe em servidor próprio](deploy.md#relay-de-equipe-no-seu-servidor).

O relay e o Claude Code podem rodar em máquinas diferentes. Nos exemplos, substitua `10.0.0.5` pelo IP privado do seu servidor e `relay.example.com` pelo seu domínio.

## 1. Baixe o afar-core

No servidor, baixe o binário para Linux da versão `core-v*` mais recente no GitHub e confira o SHA-256:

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

## 2. Crie uma chave de acesso

O modo de equipe exige `RELAY_ACCESS_KEY` para iniciar. Gere a chave uma vez e guarde-a para reinicializações e atualizações. Cada computador apresenta a chave ao criar uma sala. Os celulares usam seus próprios tokens de sala.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. Inicie o relay

Escolha uma das opções abaixo.

### A. Na rede privada, por HTTP

Os celulares precisam estar na mesma rede. Com HTTP simples, não há notificações nem instalação na Tela de Início. Veja [o que funciona com HTTP](private-network.md).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. Em um domínio, por HTTPS com Caddy

Você precisa de um domínio apontado para o servidor e das portas 80 e 443 abertas. O relay aceita conexões apenas no próprio servidor, e o Caddy cuida do HTTPS.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

Acrescente este trecho ao arquivo `/etc/caddy/Caddyfile` e execute `sudo systemctl reload caddy`:

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

A segunda opção `--allow-origin` permite que os celulares que abriram o app hospedado pelo Afar também usem seu relay.

## 4. Teste a conexão

No servidor, execute:

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

A resposta deve incluir `"afar":1` e `"keyRequired":true`. O log deve indicar que o relay está pronto, com capacidade para pelo menos algumas centenas de conexões. No computador em que o Claude Code roda, execute o mesmo `curl` com o endereço do relay. Ele também deve responder.

## 5. Conecte o computador

No Claude Code do computador, digite:

```text
/afar relay use http://10.0.0.5:8788
```

Se for usar HTTPS, informe `https://relay.example.com`. O Afar verifica se o relay responde e pede a chave de acesso. Cole o conteúdo de `relay.key`. A chave só fica armazenada nesse computador.

## 6. Faça o pareamento

Digite `/afar` e escaneie o código QR ou digite `/afar pair link` e abra o link no navegador. Confira com `/afar doctor` se o relay está em uso.

## Solução de problemas

| Sintoma | Como resolver |
| --- | --- |
| `No Afar relay answers at ...` e nenhum pedido de chave | O computador não consegue acessar o relay. Repita o passo 4 nesse computador. |
| `Connection refused` | O relay não está rodando (`ss -ltn` não mostra a porta) ou está escutando em outro endereço. Confira o arquivo `relay.log` e repita o passo 3. |
| `Connection timed out` | Um firewall bloqueia a porta. Exemplo de liberação: `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| A página de pareamento não termina de carregar e `relay.log` mostra `connections capped at 0` | O limite de arquivos abertos está muito baixo. Pare o relay, execute `ulimit -n $(ulimit -Hn)` e repita o passo 3. |
| O relay não voltou depois de reiniciar o servidor | Um relay iniciado manualmente não volta sozinho. Inicie-o novamente ou use o [script do systemd](deploy.md#relay-de-equipe-no-seu-servidor). |

## Como parar e remover o relay

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

Em seguida, configure outro relay nos computadores com `/afar relay`.

## Opções de linha de comando

O [guia de implantação](deploy.md#relay-de-equipe-no-seu-servidor) lista todas as opções de `relay serve`, como `--max-rooms`, `--max-connections`, `--rooms-per-hour` e `--trusted-proxy`, e as variáveis de ambiente correspondentes.
