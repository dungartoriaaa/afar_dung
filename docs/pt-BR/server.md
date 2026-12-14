# Use o Claude Code em um servidor pelo navegador

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · [简体中文](../zh-CN/server.md) · [日本語](../ja/server.md) · [한국어](../ko/server.md) · [Español](../es/server.md) · **Português (Brasil)** · [Deutsch](../de/server.md) · [Français](../fr/server.md)</sub>

Cada pessoa tem seu próprio servidor Linux e entra nele com sua conta do Claude pelo login do próprio Claude Code. Com o Afar, você usa o Claude Code nesse servidor pelo navegador ou pelo celular, com uma interface parecida com a do Claude Desktop. O terminal só é necessário na configuração inicial. As sessões continuam rodando no servidor mesmo com o notebook fechado.

Use a sua conta do Claude no seu servidor. Não compartilhe credenciais. O Afar nunca vê, armazena nem repassa códigos de login, tokens ou senhas do Claude e não modifica o Claude Code.

O Claude Desktop também permite acessar servidores pelos ambientes SSH. Com o Afar, basta um navegador. Isso funciona em qualquer sistema, inclusive em um Chromebook, em um notebook com restrições de instalação ou no celular. As sessões continuam ativas enquanto o notebook está suspenso.

## Início rápido com SSH e tmux

Se você já usa o Claude Code em um servidor por SSH, só precisa instalar o plugin. Abra o Claude Code dentro do `tmux` para que a sessão continue ativa quando você fechar a janela SSH:

```sh
tmux new -s afar
claude
```

Instale o Afar ali ([primeiros passos](getting-started.md)), digite `/afar` e escaneie o código QR exibido no terminal. Você também pode usar `/afar pair link` e abrir o link em um navegador. Depois de fechar a janela SSH, você continua no controle da sessão pelo celular. Para voltar ao terminal, execute `tmux attach -t afar`.

Se a pessoa vai usar o servidor apenas pelo navegador e precisa do Claude Code disponível mesmo depois de sair da conta ou reiniciar o servidor, siga a configuração abaixo.

## Para quem administra o servidor

1. Crie um servidor com Ubuntu 22.04, Ubuntu 24.04 ou Debian 12 e uma conta de usuário diferente de root para quem vai usá-lo. Com 2 GB de memória, dá para manter algumas sessões ao mesmo tempo.
2. Acesse o servidor por SSH com essa conta ou execute `sudo -iu <their user>` a partir da sua. Em seguida, execute o comando:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   Esse endereço acompanha a branch `main`. Use-o apenas para testes. Quando o Afar publicar versões, baixe o script da tag da versão e confira a soma de verificação publicada antes de executá-lo. Assim, você garante que está executando exatamente o que foi publicado. Use os valores de `<tag>` e `<sha256>` da página da versão:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   Se a equipe usa um relay próprio, acrescente `--relay https://relay.example.com` ([vários servidores com um relay](#vários-servidores-com-um-relay)).

   Você pode executar o script de novo. Ele verifica cada etapa e corrige apenas o que estiver faltando:
   1. Instala `curl` e `tmux` com apt quando faltam. Se necessário, pede sua senha do sudo.
   2. Instala o Claude Code com o instalador da Anthropic (`https://claude.ai/install.sh`).
   3. Instala o plugin do Afar pelo marketplace dele (`nk-batman21/afar`). Na primeira conexão de um navegador, o programa auxiliar do Afar é instalado e sua versão é conferida com a que o plugin especifica.
   4. Mantém o Claude Code em segundo plano para o Afar com o serviço de usuário do systemd `afar-host.service`, o mesmo criado por `/afar keep-on`. Ativa a persistência do serviço para que ele suba na inicialização do servidor e continue ativo após o logout. Sem systemd, o script inicia o processo na hora e adiciona uma linha `@reboot` ao crontab do usuário.
   5. Verifica se a pessoa está conectada ao Claude Code. Se não estiver, inicia `claude` para que ela entre uma vez com sua própria conta, como descrito adiante.
   6. Exibe um link de pareamento de uso único.
3. Envie o link em uma mensagem privada para a pessoa. Ele funciona uma vez, dentro de 10 minutos. Se expirar, execute `sh afar-server.sh pair-link` em um terminal para gerar outro. Em uma conexão SSH sem terminal (`ssh` sem `-t`), o instalador avisa que precisa de um terminal e não gera o link. Nessas condições, `pair-link` também recusa a solicitação.

Para configurar vários servidores, execute o mesmo comando em cada um com a conta do respectivo usuário. A pessoa só precisa participar da etapa de login.

## Vários servidores com um relay

A equipe pode conectar todos os servidores ao mesmo relay do Afar em seu próprio domínio ([como hospedar um relay](deploy.md#seu-próprio-relay)), por exemplo, `https://relay.example.com`. Informe o endereço na instalação:

```sh
sh afar-server.sh --relay https://relay.example.com
```

Também é possível definir `AFAR_RELAY_URL` em vez de passar a opção na linha de comando. Na rede interna, o relay pode usar HTTP sem TLS, por exemplo, `--relay http://10.0.0.5:8787`. As sessões e o pareamento continuam com criptografia de ponta a ponta, mas a chave de acesso do relay trafega sem criptografia nessa rede. Só use essa opção em uma rede confiável.

Se o relay tiver chave de acesso (`RELAY_ACCESS_KEY`, [como configurar a chave](deploy.md#reserve-o-relay-da-equipe-com-uma-chave-de-acesso)), informe a chave também. Tanto o Worker quanto o `afar-core relay serve` só a verificam na criação de uma sala (`POST /v1/rooms` com `Authorization: Bearer <key>`). Nesse caso, `/v1/info` informa `"keyRequired": true`. Se a chave estiver ausente, o erro é `relay-key-required`. Se estiver incorreta, é `relay-key-wrong`. O relay limita por hora as tentativas de um endereço que envia chaves incorretas repetidamente. O pareamento, a entrada de celulares e todas as chamadas seguintes usam os tokens da própria sala. As salas criadas antes da configuração da chave continuam funcionando. A chave impede que desconhecidos comecem a usar o relay. Computadores que já têm uma sala continuam com acesso.

Guarde a chave em um arquivo que só você possa ler e passe `--relay-key-file <file>`, ou defina `AFAR_RELAY_KEY=<key>` no shell antes de executar o instalador. A opção `--relay-key <key>` também funciona, mas outros usuários do servidor podem ver a linha de comando na lista de processos. O instalador rejeita chaves com quebra de linha ou outro caractere de controle. Ele configura a chave apenas no ambiente do serviço em segundo plano, em um arquivo de unidade que só esse usuário pode ler. Sem systemd, a chave fica em `~/.claude/afar-host/host.env`, com as mesmas permissões, nunca no crontab. O instalador não exibe a chave nem a passa em uma linha de comando. Ela também não entra no link de pareamento. As sessões que o Claude Code em segundo plano abre a pedido do navegador começam sem a chave no ambiente. A ferramenta Bash do Claude não tem acesso a ela. O Afar a mantém em seu próprio armazenamento junto com o token da sala.

O instalador verifica se o endereço usa HTTPS. Também aceita `http://` sem criptografia para um destino acessível apenas por rede privada: um endereço de loopback, um IPv4 nas faixas 10/8, 172.16/12, 192.168/16, 100.64/10 ou 169.254/16, um IPv6 nas faixas fc00::/7 ou fe80::/10, um nome sem pontos ou um nome terminado em .local, .lan, .internal, .intranet, .corp, .home.arpa ou .localhost. Ele também verifica se `<relay>/v1/info` responde como um relay do Afar. Se alguma verificação falhar, informa o motivo em uma linha e para antes de instalar o Claude Code ou configurar o serviço.

O servidor usa esse relay desde o início, sem pedir confirmação nem migrar do relay compartilhado. Se o relay hospeda o app, o link de pareamento abre o app nesse domínio. Uma nova execução sem `--relay` mantém o relay e a chave configurados. Como `/afar keep-on` regrava o mesmo serviço a partir do ambiente da sessão, só o execute se a sessão tiver os mesmos valores de `AFAR_RELAY_URL` e `AFAR_RELAY_KEY`. Caso contrário, execute este script novamente depois.

No seu computador, você pode configurar uma lista de servidores com seus respectivos usuários:

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

A chave segue pela entrada criptografada do SSH até um arquivo que só o respectivo usuário pode ler. Ela não aparece na linha de comando de nenhum dos computadores.

Ao final de cada execução, envie o link de pareamento do servidor à pessoa que vai usá-lo. Se não houver um terminal (`ssh` sem `-t`), o instalador mostra como fazer login, sem iniciar o processo nem gerar um link. A pessoa pode entrar mais tarde com `claude` e executar `sh afar-server.sh pair-link` em um terminal para obter um link novo.

## Relay no escritório e Tailscale fora dele

O mesmo servidor pode ficar disponível por dois caminhos ao mesmo tempo. No escritório, os dispositivos usam o endereço privado do relay da empresa. De fora, as pessoas acessam o servidor pelo Tailscale Funnel em `https://<name>.<tailnet>.ts.net`, sem VPN. Você pode publicar com uma ou várias contas do Tailscale. Cada conta corresponde a uma identidade com endereço próprio. Todos os caminhos levam às mesmas sessões. Se um dispositivo conhece vários caminhos e um deles para de responder, passa para o próximo em poucos segundos ([caminhos do relay](../dev/relay-paths.md)).

1. Salve a chave de acesso do relay da empresa em um arquivo que só você possa ler. Em um terminal (`ssh -t`), execute o instalador com o relay e uma opção `--tailscale` por conta:

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. O instalador exibe uma página de login do Tailscale por identidade. Abra cada página e entre na conta correspondente. Pode ser uma conta gratuita. Quem abrir a página primeiro fica com o nó, então não envie essas páginas a ninguém. Se o Tailscale pedir, ative o HTTPS e o Funnel pelo botão que ele oferece. O Afar continua sozinho, e todos os dispositivos pareados passam a ter acesso por cada um dos endereços.
3. Consulte o estado de cada identidade e volte a exibir uma página de login:

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. Gere um link de pareamento para cada dispositivo:

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   O dispositivo pareado por qualquer caminho recebe os demais. Assim, um notebook do escritório continua funcionando em casa.
5. Para adicionar outro relay depois, sem uma sessão aberta, use `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`. Para remover um caminho ou listar os existentes, use `path remove <address>` ou `path list`. Em uma sessão, execute `/afar relay add <address>` ou escolha **Add a path** na linha **Relay** do painel.

Uma nova execução preserva o que já funciona. Os nomes aceitam letras minúsculas, dígitos e hífens. São públicos, pois aparecem no endereço e nos registros públicos de certificados. Evite nomes de pessoas e o nome do próprio servidor. Cada identidade usa um serviço de usuário próprio do systemd: `afar-net.service` para a primeira, `afar-net-<name>.service` para as demais. Todas publicam o mesmo relay na porta de loopback do servidor. O comando `/afar doctor` mostra os endereços e a validade de cada chave.

## Instalação a partir do código-fonte

Se o servidor não consegue acessar o GitHub ou se você prefere usar sua própria compilação, prepare os componentes uma vez e copie-os para os servidores:

- `afar-src.tar.gz`: gere o arquivo de código-fonte com `git archive --format=tar.gz -o afar-src.tar.gz HEAD`. Ele inclui `plugin/hooks/register.js` já compilado.
- `afar-core` para Linux, com o app de celular e a extensão: execute `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build` e depois `cargo build --release -p afar-core --target x86_64-unknown-linux-musl`, ou use `cargo zigbuild`, como na compilação da versão publicada.
- `afar-net` para Linux: em `net/`, execute `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`.

Em cada servidor, use a conta da pessoa que vai utilizá-lo. Guarde os arquivos em uma pasta dessa conta na qual ninguém mais possa gravar e execute o instalador a partir do código-fonte extraído:

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>` (ou `AFAR_SERVER_MARKETPLACE`) instala o plugin de uma pasta que contém `.claude-plugin/marketplace.json`. O Claude Code lê o plugin diretamente dessa pasta. Deixe-a no lugar. Para atualizar, extraia um pacote mais recente por cima do anterior ou em outra pasta e execute o instalador novamente com a nova pasta. Também é possível indicar `owner/repo` se o servidor tiver acesso ao repositório.
- `--core-bin <path>` e `--net-bin <path>` (ou `AFAR_CORE_BIN` e `AFAR_NET_BIN`) informam ao Claude Code em segundo plano os caminhos absolutos do programa auxiliar do Afar e do nó do Tailscale. O instalador rejeita programas que esse usuário não possa executar ou que outros possam modificar ou substituir. Nenhum dos dois tem uma versão fixada para conferência. Em um computador com tela, o Afar só executa o programa auxiliar indicado por `AFAR_CORE_BIN` depois que a pessoa seleciona **Use it** no painel. Em um servidor sem painel, passar `--core-bin` na linha de comando do instalador dá essa confirmação. O instalador pede ao Claude Code em segundo plano que registre a confirmação por meio da pasta privada dele (`~/.claude/afar-host/links`, como faz `pair-link`). O processo só a registra para o caminho indicado no próprio serviço. Depois, o instalador reinicia o processo uma vez para que ele use o programa auxiliar imediatamente. Um caminho recebido apenas pelo ambiente é incluído no serviço, mas isso não autoriza a execução. As identidades criadas com `--tailscale` e o relay que elas publicam no servidor usam os programas indicados por esses caminhos.
- Sem essas opções, o instalador mantém os caminhos já configurados no serviço. O comando `/afar keep-on` regrava o serviço a partir do ambiente da sessão e descarta esses caminhos. Nesse tipo de servidor, execute o script novamente.

## Para quem usa o servidor

1. **Entre uma vez.** Se o instalador pedir, execute `claude` no servidor. Quem administra o servidor pode abrir a sessão SSH para você. Siga as instruções nas primeiras telas, entre com sua própria conta do Claude e digite `/exit`. O login é feito pelo próprio Claude Code, sem participação do Afar. Para entrar de novo mais tarde, use `claude auth login`.
2. **Abra o link** no navegador que você pretende usar (Chrome, Edge, Safari ou Firefox). Confira o nome do servidor e a chave exibida pelo instalador. Dê um nome ao navegador e selecione **Parear este navegador**.
3. **Comece uma sessão.** Selecione **Nova sessão**, escolha ou crie uma pasta de projeto e digite sua mensagem. Quando o Claude Code pede permissão para executar um comando ou editar um arquivo, a pergunta aparece no navegador. Pode fechar o notebook quando quiser. As sessões continuam rodando no servidor e você pode retomá-las em qualquer navegador ou celular pareado.

Para usar também o celular, peça outro link e abra-o no aparelho. Cada link pareia um único navegador ou celular.

## Como remover um navegador

No app do navegador, abra **Configurações**. Em **Dispositivos pareados com *nome do servidor***, remova o navegador que não usa mais. Se ele foi pareado com um link, aparece a indicação **Pareado por link**. Essa informação também aparece em `/afar` no servidor. Quem administra o servidor pode executar `claude`, digitar `/afar` e abrir **Devices**.

## Como o link é protegido

- **O link é secreto.** Quem abri-lo primeiro, dentro do prazo, pode parear um navegador e usar o Claude Code nesse servidor. Por isso, envie o link apenas em particular. Não é necessário digitar um código no servidor.
- **Uso único.** O relay aceita uma única mensagem inicial e o servidor encerra o pareamento após o primeiro navegador. Uma segunda tentativa indica que o link já foi usado. Se a pessoa que deveria recebê-lo vir essa mensagem, o link vazou. Remova o navegador desconhecido como explicado acima e peça outro link.
- **Validade curta.** Após 10 minutos, o link é removido do relay e do servidor. Em um relay anterior ao recurso de links, o prazo é de 5 minutos e o link informa 4.
- **Limites de uso.** O servidor aceita até dois links abertos ao mesmo tempo. O relay admite até três tíquetes de pareamento de qualquer tipo por servidor e limita as tentativas por endereço.
- **Abrir a página não pareia o navegador.** A prévia de um link em um app de mensagens ou um verificador de segurança que carrega a página não envia uma solicitação. Primeiro, o navegador mostra o nome do servidor, a chave e o relay. Ele só faz o pareamento quando a pessoa aperta o botão. O segredo fica na parte `#` do link, que o navegador nunca envia ao servidor.
- **Só a conta da pessoa pode solicitar um link, e apenas em um terminal.** O comando `pair-link` grava o pedido em uma pasta que apenas esse usuário pode abrir (`~/.claude/afar-host/links`, modo 700). O Claude Code em segundo plano verifica essa condição antes de responder. O comando exige um terminal tanto na entrada quanto na saída. Um processo executado com essa conta sem terminal, como a ferramenta Bash do próprio Claude, não pode simplesmente executar o comando.
- **Todo pareamento por link fica visível.** Um processo que esteja rodando com a conta do usuário ainda pode pedir um link ao Claude Code em segundo plano, por exemplo, após uma injeção de prompt em uma sessão. Por isso, cada pareamento por link acrescenta uma linha a `~/.claude/afar-host/paired-by-link.log` no servidor e deixa um aviso na sessão que criou o link (`/afar pair link`). Todos os navegadores e celulares já pareados mostram “Um novo dispositivo foi pareado por link: *nome do dispositivo*” até que a pessoa feche o aviso. Se não reconhecer o nome, remova o dispositivo.
- Depois do pareamento, tudo usa criptografia de ponta a ponta, como em um celular pareado por código QR ([arquitetura](../dev/architecture.md#crypto-and-pairing)).

## Solução de problemas

| O que aparece | O que fazer |
| --- | --- |
| `Afar's background Claude Code did not answer` | Consulte `systemctl --user status afar-host` e `journalctl --user -u afar-host -n 50`. Execute `sh afar-server.sh` novamente para reparar a instalação. |
| O navegador diz que o link expirou ou já foi usado | Peça outro link com `sh afar-server.sh pair-link`. Se não foi você que usou o anterior, remova o navegador desconhecido. |
| O navegador diz que a chave não confere | O link foi alterado ou pertence a outro servidor. Cancele o pareamento e peça um link novo a quem administra o servidor. |
| O servidor aparece como offline no navegador | O servidor está desligado ou o Claude Code em segundo plano parou. Reinicie o serviço com `systemctl --user restart afar-host`. |
| Uma sessão nova não inicia | O navegador informa o motivo. Talvez seja preciso entrar no Claude Code (execute `claude` e depois `/login`), responder às perguntas do primeiro acesso (execute `claude` e responda) ou atualizar uma versão antiga (`claude update`). |
| Depois de reiniciar, nada responde até alguém entrar | Ative a persistência dos serviços de usuário com `sudo loginctl enable-linger <user>`. |
| As sessões terminam após 30 minutos de inatividade | Falta o tmux e as sessões estão rodando sem terminal. Instale-o com `sudo apt-get install tmux`. |
| `could not start afar-host.service` ao usar `sudo -iu` | Essa conta ainda não tem um gerenciador de serviços de usuário. Execute `sudo loginctl enable-linger <user>` e, em seguida, rode o script novamente. |

Para desativar, execute `/afar keep-off` em uma sessão do Claude Code no servidor. O comando para o Claude Code em segundo plano e remove o serviço. As sessões já abertas pelo navegador continuam rodando. O serviço só encerra o próprio processo (`KillMode=process`), então reiniciá-lo não interrompe o trabalho de ninguém. Você pode executar keep-off de dentro de uma dessas sessões. Elas continuam no tmux: `tmux ls` lista seus nomes no formato `afar-...` e `tmux kill-session -t afar-...` encerra uma delas. As sessões sem janela terminam após 30 minutos de inatividade. Com o serviço desligado, os celulares e navegadores perdem o acesso.

Em servidores macOS, execute `/afar keep-on` em uma sessão do Claude Code no lugar do script. Esse comando instala um LaunchAgent que inicia quando a pessoa entra na conta, e não na inicialização do sistema. Outras distribuições Linux funcionam se `curl` e `tmux` já estiverem instalados. O script só instala pacotes com apt. Sem systemd, o serviço é iniciado pelo cron e `/afar keep-off` mantém essa entrada. Remova-a com `crontab -e`.
