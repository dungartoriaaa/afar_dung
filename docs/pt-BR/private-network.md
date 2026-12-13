# Na rede da empresa, sem domínio

<sub>[English](../private-network.md) · [Tiếng Việt](../vi/private-network.md) · [简体中文](../zh-CN/private-network.md) · [日本語](../ja/private-network.md) · [한국어](../ko/private-network.md) · [Español](../es/private-network.md) · **Português (Brasil)** · [Deutsch](../de/private-network.md) · [Français](../fr/private-network.md)</sub>

A equipe pode rodar um único relay do Afar em um servidor interno e acessá-lo por `http://<private-ip>:<port>`, sem domínio nem certificado. Os servidores de trabalho que rodam o Claude Code usam esse relay. Nos notebooks e celulares conectados à rede do escritório ou à VPN, basta abrir o app que o próprio relay hospeda. Toda a comunicação entre os computadores e os celulares continua criptografada de ponta a ponta. Use essa opção para um piloto ou em uma rede fechada. Para o dia a dia, veja abaixo como migrar para HTTPS.

## Passo a passo

1. **Inicie o relay com o app no servidor interno.** O `afar-core relay serve --team` já inclui o app do celular e o disponibiliza no próprio endereço. O relay da equipe exige uma chave de acesso para que apenas os seus servidores de trabalho possam criar salas. Gere a chave uma vez e inicie o relay com ela. Ele escuta em `127.0.0.1` no servidor:

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   Substitua `10.0.0.5:8080` pelo endereço que as pessoas vão digitar. Dê permissão de leitura na pasta de dados apenas ao usuário que executa o relay.

2. **Publique o relay no endereço privado por HTTP simples.** Funciona com qualquer proxy reverso que encaminhe o cabeçalho `Host` e conexões WebSocket. No Caddy, um endereço que começa com `http://` desativa o HTTPS automático:

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   Teste em um notebook na mesma rede. A resposta de `curl http://10.0.0.5:8080/v1/info` deve conter `"afar":1` e o campo `"app"`. Sem `"app"`, o relay não tem um app para servir e o acesso por HTTP simples não funciona (veja a tabela abaixo).

3. **Forneça a chave de acesso uma vez a cada servidor de trabalho**, junto com o endereço da próxima etapa. Os celulares não precisam da chave. Veja [Chave de acesso do relay da equipe](deploy.md#reserve-o-relay-da-equipe-com-uma-chave-de-acesso).

4. **Configure o endereço do relay em cada servidor de trabalho.** Escolha uma das opções:
   - No bloco `env` de `~/.claude/settings.json`, inclua `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`.
   - Digite `/afar relay`, escolha **Other** e informe `http://10.0.0.5:8080`.
   - Peça ao Claude para usar o relay nesse endereço. A ferramenta `relay_setup` pede confirmação antes de alterar a configuração.

   Os comandos `/afar status` e `/afar relay` passam a mostrar **Plain http on a private network**.

5. **Pareie cada celular ou notebook.** O comando `/afar` mostra um código QR e um link para `http://10.0.0.5:8080/#...`. Esse endereço abre o app no próprio relay. O app HTTPS hospedado pelo Afar não serve para esse pareamento, pois o navegador bloqueia conexões de uma página HTTPS com um relay HTTP. No celular, escaneie o código QR com o **app de câmera do celular**. O botão **Escanear código** do Afar precisa de HTTPS. No notebook, abra o link ou acesse `http://10.0.0.5:8080`, escolha **Parear com um link** e cole o link. Em seguida, digite no computador o código de 6 dígitos exibido no celular.

6. **Abra o app pela primeira vez.** O Afar avisa uma vez que está usando HTTP simples. A tela **Configurações** mantém um pequeno indicador com o endereço.

## Endereços permitidos

O Afar só aceita HTTP simples para os hosts abaixo. Os demais exigem HTTPS. O mod (`relayBase`), o link de pareamento (`packages/protocol/src/ticket.ts`), a mensagem `relay.move` e o app usam a mesma regra de `packages/protocol/src/private-http.ts`. O comando `scripts/afar-server.sh --relay` (`relay_address`) mantém a mesma lista, com a mesma grafia. Se for alterar a regra, atualize os dois arquivos.

| Tipo | Endereços aceitos |
|---|---|
| Loopback | `127.0.0.0/8`, `[::1]` e os nomes `localhost` e `*.localhost` (veja abaixo) |
| Faixas IPv4 privadas | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` |
| IPv6 | Endereços locais exclusivos (`fc00::/7`) e locais de link (`fe80::/10`) |
| Nomes | Um nome simples, sem ponto, como `relay`, ou um nome terminado em `.local`, `.lan`, `.internal`, `.intranet`, `.corp`, `.home.arpa` ou `.localhost` |

A validação considera o endereço como foi digitado, antes de qualquer normalização pelo navegador:

- **Esquema:** use exatamente `http://` em minúsculas. O Afar sempre aceita `https://`.
- **Endereços de relay:** com HTTP simples, não podem conter `?`, `#` nem `@` em nenhuma posição. No link de pareamento, o tíquete vem depois de `#` e só o host passa por essa verificação.
- **Porta:** pode ser omitida ou informada com `:` seguido de dígitos.
- **Host:** a comparação usa letras minúsculas.
- **IPv4:** use quatro números decimais separados por pontos, cada um entre `0` e `255`, sem zeros à esquerda. O Afar rejeita `010.0.0.1` (octal), `0x0a.1` e `0x0a000001` (hexadecimal), `10.1` (forma abreviada) e `167772161` (um único número), pois um navegador os interpreta como outros endereços.
- **IPv6:** use colchetes, apenas dígitos hexadecimais e dois-pontos, com o primeiro grupo por extenso, como em `[fd12:3456::1]`, `[fc00::1]` e `[fe80::1]`. O endereço `[::1]` é aceito exatamente assim. O Afar rejeita `[fc0::1]`, `[::ffff:10.0.0.1]` e qualquer forma com pontos.
- **Nomes:** use letras, dígitos, pontos e hifens. Não comece nem termine com ponto ou hífen, não deixe partes vazias (`a..corp`) nem acrescente ponto no fim (`relay.corp.`). O Afar rejeita nomes simples formados só por dígitos ou por `0x` seguido apenas de dígitos hexadecimais, pois navegadores os interpretam como endereços IPv4. Já `0xrelay` é um nome válido.

Qualquer outro nome, como `relay.example.com` ou `relay.corp.test`, e qualquer IP público exigem HTTPS.

## O que funciona com HTTP simples

| Funciona com HTTP simples | Exige HTTPS |
|---|---|
| Pareamento com leitura do código QR pelo app de câmera ou com um link colado e confirmação pelo código de 6 dígitos | Leitura do código QR dentro do app (os navegadores não liberam a câmera para uma página HTTP) |
| Sessões, atualizações ao vivo, prompts, decisões e imagens | Notificações (não há service worker nem push) |
| Configurações, idiomas e temas | Adicionar o Afar à Tela de Início como app |
| Bloqueio do app por PIN (o código do próprio protocolo calcula o hash, o que leva alguns segundos no celular) | Bloqueio por chave de acesso (Face ID ou impressão digital) |
| Link direto entre o celular e o computador, quando a rede permite | Abrir o app offline, pois a cada acesso por HTTP ele precisa ser carregado do relay |

## Segurança

Mensagens, títulos, prompts, saídas e imagens continuam criptografados de ponta a ponta. Assim como no HTTPS, o relay e quem estiver na rede só veem o conteúdo cifrado. Com HTTP simples, a página do app não tem essa proteção. Quem puder alterar o tráfego na rede, por exemplo, por meio de um roteador comprometido, um ponto de acesso Wi-Fi falso ou um trecho da VPN, pode entregar um app modificado que leia o que você digita. Use HTTP simples para um piloto em uma rede de confiança e HTTPS no dia a dia.

Um relay em HTTP simples só é acessível pelo app que ele hospeda. Os celulares que foram pareados pelo app HTTPS hospedado pelo Afar não conseguem acompanhar a mudança de endereço, pois o navegador bloqueia esse acesso. Faça o pareamento novamente no endereço do relay. Um celular que usa o app em HTTP simples pode migrar para um relay HTTPS depois.

## Migração para HTTPS

Nas duas opções abaixo, todos passam a abrir o endereço HTTPS. Cada celular precisa ser pareado mais uma vez nesse endereço, pois as chaves ficam associadas ao endereço usado no pareamento.

- **Caddy com autoridade certificadora própria** (`tls internal`). Não exige domínio. Exemplo de Caddyfile para o servidor interno:

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Reinicie o relay com `--allow-origin https://10.0.0.5:8443`. Em cada celular ou notebook, instale o certificado raiz do Caddy (`pki/authorities/local/root.crt`, na pasta de dados do Caddy). No iPhone, abra o certificado, instale o perfil e ative a confiança total em **Ajustes** > **Geral** > **Sobre** > **Ajustes de Confiança de Certificados**. No Android, use **Settings** > **Security** > **Install a certificate** > **CA certificate**. No notebook, adicione o certificado às autoridades raiz confiáveis do sistema.
- **Domínio interno com certificado válido**, como `afar.corp.example.com`, com certificado da autoridade certificadora da empresa ou de uma autoridade pública via validação por DNS. Aponte o Caddy ou seu proxy reverso para `127.0.0.1:8787` e reinicie o relay com `--allow-origin` definido para a origem HTTPS.

Por fim, configure o endereço HTTPS nos servidores de trabalho (`AFAR_RELAY_URL` ou `/afar relay` e **Other**) e refaça o pareamento de cada celular nesse endereço. Com esse pareamento, você pode receber notificações, instalar o app e usar o bloqueio por chave de acesso.
