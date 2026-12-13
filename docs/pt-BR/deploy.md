# Como publicar o relay e o app do celular

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · [简体中文](../zh-CN/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · **Português (Brasil)** · [Deutsch](../de/deploy.md) · [Français](../fr/deploy.md)</sub>

Dois componentes ficam na internet, ambos nos planos gratuitos da Cloudflare: o relay (um Worker com Durable Objects) e o app do celular (arquivos estáticos servidos por um segundo Worker, com origem própria). Nenhum outro componente roda em outro lugar.

A primeira parte explica como configurar seu próprio relay, manualmente ou com um agente de IA. O restante é o procedimento de manutenção do relay compartilhado e do app do celular.

## Seu próprio relay

O relay compartilhado do Afar é uma opção experimental para um teste rápido. O pareamento leva um minuto e dispensa instalação. Como todo mundo usa o mesmo relay, ele pode ficar lento ou indisponível. O relay usa o plano gratuito da Cloudflare e divide a cota diária entre os computadores. Quando um computador esgota sua parte, as atualizações ao vivo pausam nos celulares com o app aberto. Estados das sessões, decisões, respostas e mensagens enviadas pelos celulares continuam chegando. **Para usar o Afar além de um teste, use seu próprio relay.** Ele também é gratuito, só os seus computadores podem usá-lo e a configuração leva uma etapa.

Duas opções recomendadas precisam apenas deste computador e de uma conta gratuita. **Neste computador, sem servidor:** o computador funciona como relay e o Tailscale Funnel o publica. É a opção mais duradoura e não consome a cota da Cloudflare. Basta ter uma conta gratuita do Tailscale e o Tailscale no computador, sem instalar nada no celular. Como nas outras opções, o computador precisa ficar fora do modo de suspensão. Veja os passos por sistema, os limites do Funnel e as instruções para pedir a um agente que configure tudo em [no-server.md](no-server.md). **Relay gratuito na sua conta da Cloudflare:** o Afar faz o deploy em cerca de dois minutos, como descrito abaixo. Para uma equipe ou uma máquina que fica sempre ligada, um servidor com Docker também é uma opção.

### Opção recomendada: uma etapa pelo Afar

Em um computador sem celulares pareados, na primeira vez que você digita `/afar`, o Afar pergunta **How should your phone reach this computer?** antes de mostrar o código QR. A primeira opção é um relay neste computador com o Tailscale Funnel, se for possível usá-lo aqui. Caso contrário, a primeira opção é um relay na sua conta da Cloudflare. O relay compartilhado experimental do Afar aparece por último. Cada opção segue a etapa correspondente abaixo. O código QR é gerado no relay escolhido. Depois do pareamento, clique em **Make it unlimited** na linha **Relay** do painel `/afar` (visível após o pareamento e na aba **Setup**), digite `/afar relay` ou peça ao Claude: “Configure meu próprio relay do Afar”. O Claude usa a ferramenta `relay_setup` do mod. O Afar mostra qual relay está em uso e o consumo do dia. Em seguida faz uma pergunta. Nada é executado antes de você confirmar:

| Opção | O que acontece |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** (sempre a primeira) | Se o Tailscale estiver conectado, depois da sua confirmação o Afar inicia `afar-core relay serve` neste computador, configura a inicialização a cada login, publica o relay com `tailscale funnel --bg 8788` e transfere os celulares para `https://<machine>.<tailnet>.ts.net`. Se faltar o Tailscale, mostra o comando de instalação para o sistema. Se estiver desconectado, informa como entrar. Se o Funnel estiver desativado, mostra o link de ativação ([no-server.md](no-server.md)). |
| **Run my own relay here, reachable through my Tailscale** (se encontrar o Docker e o Tailscale em execução) | Para usar um relay com chave de acesso no Docker, siga os [passos para o servidor](#seu-servidor-ou-computador-sempre-ligado) com o arquivo privado de variáveis de ambiente e escolha o Tailscale Funnel para obter um endereço HTTPS. |
| **Run my own relay here** (se encontrar o Docker, mas não o Tailscale) | Siga os [passos para o servidor](#seu-servidor-ou-computador-sempre-ligado) para iniciar o contêiner com o arquivo da chave. Depois digite o endereço HTTPS em **Other**. |
| **My own Cloudflare relay (free, about 2 minutes)** | Após a confirmação, a Cloudflare abre no navegador para você fazer login. O Afar publica o relay na sua conta, configura a chave de acesso, verifica se funciona e transfere os celulares (detalhes abaixo). |
| **My own server or always-on computer** (quando não há Docker neste computador) | O Afar mostra os passos para o servidor e depois pede o endereço (veja abaixo). |
| Você já tem um endereço | Digite-o em **Other**. |
| **Keep the shared relay** | Você continua usando o relay compartilhado. |

O Afar verifica com `GET /v1/info` se o endereço responde como um relay do Afar que permite acesso ao app do celular. Depois transfere os celulares: eles mudam de relay na próxima vez que você abrir o Afar, sem escanear o código novamente ([como funciona](../dev/architecture.md#self-hosting)). Se você não abrir o app em até 7 dias, terá de parear esse celular de novo. `/afar relay use <https address>` e `/afar relay reset` (para voltar ao compartilhado) fazem o mesmo sem a pergunta. Assim que os celulares passam a usar o relay indicado em `AFAR_RELAY_URL`, essa variável tem prioridade sobre esses ajustes (veja abaixo).

### O app do celular no seu domínio

Seu próprio relay também serve o app do celular, por isso o código QR abre o app no endereço do relay (`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, o domínio do seu servidor ou `https://<machine>.<tailnet>.ts.net`). Você não depende do app hospedado pelo Afar. É a mesma versão, publicada junto com o relay, sem ajustes adicionais. Veja [como funciona](../dev/architecture.md#the-app-on-a-relay-of-your-own).

1. Configure o relay por qualquer um dos métodos anteriores: em uma etapa pelo Afar, com `pnpm deploy:own-relay --access-key` ou pela imagem do Docker com o arquivo da chave.
2. Digite `/afar` ou clique em **New code**. Abaixo do código QR, o painel mostra **The app now loads from your own address: &lt;host&gt;**.
3. Escaneie o código e faça o pareamento. No iPhone, adicione o Afar à Tela de Início a partir desse endereço.

Nos celulares já pareados, o app mantém o endereço de instalação e acompanha as mudanças de relay como antes. Adicionar o Afar a partir do novo endereço é opcional: abra-o no celular, adicione o app à Tela de Início e faça o pareamento com um código novo. Qualquer relay que o Afar configurar depois também aceitará esses celulares.

Solução de problemas:

- **O código QR ainda abre o app hospedado pelo Afar.** Verifique se `curl <relay>/v1/info` mostra `"app"`. Se não aparecer, o Afar pode ter publicado o relay da Cloudflare sem o app por falta do programa auxiliar (nesse caso exibe um aviso, e você pode refazer a configuração). Também pode ser que a imagem do Docker seja antiga (baixe-a de novo) ou que o relay esteja em um subcaminho atrás de um proxy (o app precisa da raiz do endereço). Se `AFAR_APP_ORIGIN` estiver definida, ela tem prioridade.
- **O app mostra `origin-refused` em um servidor atrás de um proxy.** O proxy deve repassar o cabeçalho `Host` original ou definir `X-Forwarded-Host`. O Caddy faz as duas coisas. No nginx, adicione `proxy_set_header Host $host;`.
- **A transferência para um relay manual falha com “does not let the phone app in”.** Nesse relay, defina `ALLOWED_APP_ORIGINS` com a lista indicada pelo Afar: o app hospedado e todos os endereços pelos quais algum celular foi pareado, separados por vírgulas. Tente novamente.

### Sua conta da Cloudflare, configurada pelo Afar

O Afar copia o relay que traz consigo para a pasta de dados do plugin. É o mesmo Worker do relay compartilhado, distribuído na pasta `relay-bundle/` do plugin com seu `wrangler.toml`, os dois Durable Objects e a migração, sem cota por computador. Na pasta de dados, o Afar executa o Wrangler, a ferramenta da Cloudflare, com `npx --yes --ignore-scripts wrangler@4.164.0`. Essa é a versão exata fixada em `relay/package.json`. O download não executa scripts de instalação dos pacotes, desnecessários para o deploy:

1. O Afar executa `wrangler deploy` com um nome próprio: `afar-relay-` seguido de seis letras ou dígitos. Ao lado do Worker, publica os arquivos estáticos do app gravados pelo programa auxiliar do Afar, portanto a versão é a que vem com o programa auxiliar. Se você não estiver conectado ao Wrangler, `wrangler login` abre a Cloudflare no navegador. Entre ou crie uma conta gratuita, e o deploy será repetido. O Wrangler mantém suas próprias credenciais. O Afar nunca as lê, exibe ou armazena.
2. Se houver várias contas da Cloudflare, o Afar pergunta qual usar. Uma conta que nunca publicou um Worker precisa primeiro escolher seu nome gratuito em `workers.dev`. O Afar indica a página da Cloudflare onde fazer isso e repete o deploy.
3. O Afar lê o endereço exibido pelo Wrangler, `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, aguarda a resposta (um nome novo em `workers.dev` pode levar alguns minutos para responder) e verifica a chave de acesso. Na primeira configuração, o Afar gera a chave, define o segredo `RELAY_ACCESS_KEY` do Worker e espera até que `/v1/info` retorne `"keyRequired": true`. Depois guarda a chave neste computador e transfere os celulares. Nas atualizações, mantém a chave se o relay a exigir e o Afar já a tiver guardada. As salas existentes mantêm seus próprios tokens.
4. A sessão do Wrangler permite gerenciar toda a sua conta da Cloudflare e fica neste computador. O Afar só volta a precisar dela para atualizar o relay. No fim, indica como sair do Wrangler: `npx --yes --ignore-scripts wrangler@4.164.0 logout`.

Você precisa do Node 22 ou posterior. Se ele não estiver disponível, o Afar informa e oferece o botão [**Deploy to Cloudflare**](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) (funciona assim que o repositório estiver público) e a opção com Docker. Repetir a configuração atualiza o mesmo Worker para a versão do relay incluída no Afar.

Os limites diários do plano gratuito da Cloudflare são renovados às 00:00 UTC. Para Workers, são 100 mil solicitações ([limites do Workers](https://developers.cloudflare.com/workers/platform/limits/)). Para Durable Objects, são 100 mil solicitações, 13 mil GB-s de duração, 5 milhões de linhas lidas, 100 mil linhas gravadas e 5 GB de armazenamento ([preços de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Se um limite for atingido, as solicitações falham até a renovação, sem cobrança. Toda a cota diária fica à sua disposição, cerca de três vezes a parte de um computador no relay compartilhado. O plano Workers Paid dispensa os tetos diários e inclui cotas mensais maiores (veja as mesmas páginas). Em um servidor próprio, não se aplicam os limites da Cloudflare. O relay acompanha a cota diária com `DAILY_REQUEST_BUDGET` e avisa a partir de 80%.

### Seu servidor ou computador sempre ligado

A configuração é feita em dois lugares.

**No servidor** (qualquer máquina sempre ligada com Docker):

1. Crie uma única vez o arquivo privado da chave em um diretório que você controla. Guarde o arquivo para as atualizações.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   Inicie o relay com esse arquivo. Ele escuta na porta 8787 apenas nessa máquina, mantém os dados em um volume e volta a funcionar após uma reinicialização:

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   A imagem é publicada a cada versão do relay (veja abaixo). Antes da primeira publicação, compile-a a partir de uma cópia do repositório com `docker build -f relay/Dockerfile -t afar-relay .`.

2. Forneça um endereço https fixo com uma destas opções:

   - **Caddy**, com um domínio cujo DNS aponte para o servidor e as portas 80 e 443 abertas. O próprio Caddy obtém o certificado: `caddy reverse-proxy --from relay.example.com --to localhost:8787`. Qualquer outro proxy reverso que encaminhe WebSockets também funciona.
   - **Um Cloudflare Tunnel com nome** no seu domínio (que precisa estar na Cloudflare). No painel, crie um túnel com um nome de host público que aponte para `http://localhost:8787` e execute o comando `cloudflared tunnel run --token <token>` exibido ([criar um túnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)).
   - **Tailscale Funnel**, com um nome `*.ts.net` fixo e sem domínio próprio: `tailscale funnel --bg 8787`. O HTTPS e o atributo `funnel` precisam estar ativados na tailnet ([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).

   Evite um túnel rápido (`cloudflared tunnel --url`, com endereço `trycloudflare.com`): o endereço muda a cada inicialização e os celulares perdem o relay depois de um reinício ([túneis rápidos](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)).

3. Confira se `/v1/info` no endereço HTTPS retorna `"keyRequired": true`. Copie o endereço, por exemplo `https://relay.example.com` ou `https://<machine>.<tailnet>.ts.net`.

**No computador com o Afar**, abra `/afar relay` e digite o endereço em **Other**. Quando o Afar pedir a chave, informe o valor que vem depois de `RELAY_ACCESS_KEY=` no arquivo `relay.env` do servidor. Os celulares mudam de relay automaticamente.

Os limites da Cloudflare não se aplicam a um servidor próprio. A imagem desativa as cotas diárias do relay e de cada computador (`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`), então as solicitações não precisam esperar por causa da cota. Para uma equipe em um servidor, [afar-core](#relay-de-equipe-no-seu-servidor) consome menos recursos.

### Em uma rede corporativa sem domínio

Para um piloto, o relay pode rodar em um servidor interno em `http://<private-ip>:<port>`, sem domínio nem certificado. Os servidores de trabalho usam esse relay e os celulares e notebooks da rede abrem o app que ele serve. As mensagens continuam criptografadas de ponta a ponta, mas a página em si não é protegida. Notificações, instalação, leitura de código QR pela câmera no app, bloqueio por chave de acesso e uso offline exigem https. Veja o passo a passo, a lista de endereços privados aceitos pelo Afar com http simples e como migrar para https em [private-network.md](private-network.md).

### Reserve o relay da equipe com uma chave de acesso

Todo relay próprio exige uma chave para criar salas. Os celulares usam seus tíquetes de pareamento e seus tokens de sala. As salas criadas antes da configuração da chave continuam funcionando.

- **Neste computador com o Tailscale Funnel**, o Afar cria um segredo local. Só pode criar uma sala um programa que apresente esse segredo diretamente na porta da interface de loopback. O relay recusa pedidos de criação de sala encaminhados pelo Funnel.
- **Na sua conta da Cloudflare**, o Afar configura e guarda o segredo do Worker durante a instalação. Se você fizer o primeiro deploy a partir de um clone do repositório, use `pnpm deploy:own-relay --access-key`. O comando exibe a chave uma única vez no seu terminal. Se publicou o Worker manualmente, defina `RELAY_ACCESS_KEY` com `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` na conta à qual ele pertence.
- **No seu servidor**, o Docker lê a chave do arquivo privado de variáveis de ambiente que você criou acima. `afar-core relay serve --team` exige `RELAY_ACCESS_KEY` para iniciar. O instalador para equipes gera a chave para você.

Se você usa um servidor ou um Worker publicado manualmente, abra `/afar relay` em cada computador e digite o endereço em **Other**. O relay retorna `"keyRequired": true` em `GET /v1/info` e o Afar pede a chave no computador. Se usar `relay_setup`, digite a chave na caixa de diálogo do Afar. Para configurar sem interação, defina `AFAR_RELAY_URL` e `AFAR_RELAY_KEY` no ambiente privado do computador.

**`AFAR_RELAY_KEY`** é a chave de acesso do relay indicado por `AFAR_RELAY_URL` e só é enviada a ele. Ao configurar um servidor com `--relay <url> --relay-key <key>`, esses valores chegam ao Claude Code como as duas variáveis. O Afar guarda a chave digitada em `/afar relay` no próprio armazenamento, junto ao token da sala, por endereço de relay. Só a envia quando este computador cria uma sala nesse relay, no primeiro pareamento ali, em uma transferência ou em uma recuperação. Ela nunca vai para um código QR ou link de pareamento, para o celular, para a conversa ou para um log.

Se o relay recusar a chave, a criação da sala para. O Afar descarta a chave guardada e indica como informá-la novamente. O relay compara as chaves em tempo constante e responde `401` com `relay-key-required` se faltar a chave ou com `relay-key-wrong` se ela estiver errada. Ao exceder o limite de criações por endereço por hora, responde `429 rate-limited` até o fim da hora. Em um relay com chave, o limite padrão é de 600 criações por hora para que a equipe possa usar o mesmo endereço da empresa. `RELAY_ROOMS_PER_HOUR` define o número e 0 remove o limite. O Worker inclui tentativas com chaves erradas na contagem. `afar-core relay serve` também bloqueia um endereço após 12 chaves erradas em uma hora. Para trocar a chave, configure a nova no relay e informe-a a cada computador. Salas existentes continuam funcionando com seus próprios tokens.

### Relay de equipe no seu servidor

Para uma equipe em um único servidor interno, use `afar-core relay serve --team`. É um programa de 5 MB que dispensa Docker e ambiente de execução adicional. As salas ficam em uma pasta e o programa inclui o app do celular, servido no endereço do relay. Em um piloto, acesse `http://<private IP>:<port>` dentro da rede da empresa. Depois, você pode colocar o mesmo relay atrás do Caddy com https em um domínio. Os celulares acompanham a mudança automaticamente.

1. **Dimensione a máquina.** Em um teste com notebook ([arquitetura](../dev/architecture.md#many-computers-on-one-relay)), 200 computadores transmitindo ao mesmo tempo para 3 celulares cada consumiram 0,34 núcleo de CPU e 21 MB de memória (pico de 29 MB). Com 50 computadores, o consumo foi de 0,09 núcleo e 12 MB. Cada socket aberto usa cerca de 15 KB e um descritor de arquivo. Cada sala ativa usa mais um descritor. Para 30 a 40 usuários intensivos, uma VM pequena é suficiente: 1 vCPU, 512 MB de memória e 2 GB de disco. A caixa de mensagens de cada sala tem um limite de 20 MB e quase nada é armazenado enquanto os celulares acompanham as sessões. Use Linux com systemd em x86-64 ou ARM64.
2. **Obtenha o afar-core para Linux.** O script abaixo baixa a versão fixada nele e verifica o SHA-256. Até que a primeira versão `core-v*` esteja fixada, compile uma com o app incluído e passe o caminho ao script: execute `pnpm -C packages/protocol build && pnpm -C web build` e depois `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl` (ou use `aarch64-unknown-linux-musl`). Copie `target/<target>/release/afar-core` para o servidor.
3. **Execute o script** como root em uma cópia do repositório no servidor. Para o piloto, use o endereço privado do servidor:

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   Sem `--bind`, o script usa o endereço privado de saída do servidor. Com `--bind 0.0.0.0`, ele escuta em todos os endereços, mas continua anunciando esse endereço privado. Instala o programa em `/usr/local/bin`, cria um usuário de sistema `afar-relay` sem login e grava a chave de acesso uma vez em `/etc/afar-relay/relay.env` (criado com `umask 077`, modo 0600, somente root). Em seguida inicia `afar-relay.service` com `--team`, salas em `/var/lib/afar-relay` (`StateDirectory`), `LimitNOFILE=65536`, sem capabilities, com sistema de arquivos somente leitura, `/tmp` próprio e filtro de chamadas de sistema (`systemd-analyze security` atribui nota 1,4, OK). Ele espera `GET /v1/health` responder e exibe, com a chave, as duas configurações prontas para uso: http simples ou Caddy com https. Executar o script de novo altera só o que estiver diferente, mantém a chave e as salas e só reinicia o relay se houver mudança.
4. **A chave** permite que um computador crie uma sala. Os celulares nunca precisam dela. Para consultá-la novamente, use `sudo cat /etc/afar-relay/relay.env`. Para trocá-la, apague essa linha, execute o script de novo e informe a nova chave a cada computador. Salas existentes continuam funcionando.
5. **Configure cada computador uma vez.** No bloco `env` de `~/.claude/settings.json`, adicione `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`. Você também pode usar `/afar relay`, escolher **Other**, digitar o endereço e informar a chave quando o Afar pedir. Para um servidor, também há `--relay http://10.0.0.5:8787 --relay-key <key>`. Os celulares na rede da empresa abrem o app no mesmo endereço. Veja o que o http simples em endereço privado permite e exige no celular e no mod em [private-network.md](private-network.md).
6. **Depois, use https em um domínio.** Aponte `relay.example.com` para o servidor, instale o Caddy e execute `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`. O relay passa a escutar apenas em 127.0.0.1 e confia no `X-Forwarded-For` do Caddy (`--trusted-proxy 127.0.0.1`). Assim, os limites por endereço contam cada cliente individualmente. Adicione a `/etc/caddy/Caddyfile`:

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   Depois execute `sudo systemctl reload caddy`. Transfira os computadores com `/afar relay use https://relay.example.com` (ou com o novo valor de `AFAR_RELAY_URL`). Os celulares acompanham a mudança sem precisar escanear um código novo.
7. **Verifique o serviço.** `curl http://10.0.0.5:8787/v1/health` responde `ok` e mostra o número de salas e conexões em relação aos limites. `journalctl -u afar-relay` exibe as poucas linhas de log. Ao reiniciar com `systemctl restart afar-relay` (por exemplo, em uma atualização ou reinicialização do sistema), o relay salva o conteúdo da memória, pede a todos os sockets que se reconectem (código de fechamento 1012) e volta com todas as salas. Celulares e computadores se reconectam em segundos.

| Opção | Variável de ambiente | Padrão | Efeito |
| --- | --- | --- | --- |
| `--team` | | Desativada | Computadores remotos precisam da chave de acesso para criar salas. |
| `--bind <IP>` | | `127.0.0.1` | Com `0.0.0.0` ou `::`, escuta em todos os endereços. |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, ou 2.000 em equipe | Responde `409 room-cap` acima desse limite. |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, ou 10.000 em equipe | Ao iniciar, eleva o limite de arquivos abertos ao máximo permitido (10.240 quando o macOS impede isso). Se não houver espaço para as salas e conexões, reduz as salas primeiro para manter 256 conexões e avisa em uma mensagem. Se o limite ficar abaixo de 16 conexões, o relay para com um erro que menciona `ulimit -n` e `LimitNOFILE`. |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, ou 600 com chave | Por endereço de origem. 0 remove o limite. |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | Nenhum | Só aceita o `X-Forwarded-For` desses pares para identificar o cliente. |
| | `RELAY_ACCESS_KEY` | Nenhuma | Obrigatória na inicialização com `--team`. |

**afar-core ou relay TypeScript.** Para um servidor próprio, escolha `afar-core relay serve --team`. A latência entre o Claude Code produzir texto e o celular recebê-lo foi de 145/267 ms (p50/p95) com 50 computadores e três celulares por computador, e 148/271 ms com 200 e três. O consumo ficou entre 0,1 e 0,34 núcleo de CPU e entre 12 e 29 MB de memória. O relay TypeScript em `workerd` (a imagem do Docker) usa o mesmo código que o compartilhado. Com 50 computadores e três celulares por computador, registrou 221/1.082 ms, usou 0,64 núcleo e 211 MB e requer Docker ([arquitetura](../dev/architecture.md#many-computers-on-one-relay)). Escolha o relay TypeScript para a Cloudflare (plano gratuito, sem servidor) ou quando a equipe já roda seus serviços no Docker.

### Configuração com um agente de IA

Você pode pedir a um agente em linguagem natural que faça tudo o que foi descrito acima.

**Claude Code com o Afar instalado.** O mod fornece três ferramentas ao Claude: `relay_status` mostra o relay em uso, o consumo do dia e a cota deste computador. `relay_setup` faz a mesma configuração que o botão do painel. `relay_setup_here` configura o relay neste computador sem servidor ([no-server.md](no-server.md#configuração-com-um-agente-de-ia)). Cada ferramenta de configuração pede a sua confirmação no computador antes de fazer mudanças. Cole uma das instruções:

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

**A partir de um clone do repositório sem as ferramentas do mod.** Execute `pnpm install` e depois `pnpm deploy:own-relay --access-key` no seu próprio terminal. O Wrangler pode abrir o navegador para você fazer login. O comando exibe o endereço do relay e a chave uma única vez. Cole os dois na caixa de diálogo do relay no Afar ou defina `AFAR_RELAY_URL` e `AFAR_RELAY_KEY` no ambiente privado do computador e reinicie o Claude Code. Mantenha a chave fora do chat. Para atualizar o Worker e preservar o segredo, use `pnpm deploy:own-relay --name=afar-relay-xxxxxx` com o mesmo nome do Worker.

Na próxima inicialização, o Afar percebe que `AFAR_RELAY_URL` indica um relay que os celulares ainda não usam. Mostra o endereço no computador e pergunta se deve transferi-los. O arquivo `.claude/settings.json` incluído no repositório de um projeto também pode definir a variável. Por isso, a transferência só ocorre com confirmação. Até lá, ou onde ninguém puder responder (`claude -p`, um programa com o SDK ou o host em segundo plano), o computador permanece no relay dos celulares, e `/afar status` mostra separadamente o relay da variável. Ao receber a confirmação, o Afar verifica com `GET /v1/info` se o endereço responde como um relay do Afar que permite acesso ao app. Transfere os celulares pareados pelo mesmo mecanismo criptografado, registra uma linha na conversa e guarda a escolha para não perguntar de novo. Se você recusar, o Afar se lembra disso para esse endereço. Mais tarde, você pode usar `/afar relay use <address>` para mudar. Esse mecanismo não se aplica ao relay compartilhado nem a um endereço `http://` local. Se o relay ainda não responder, o Afar mantém o relay atual dos celulares, avisa e pergunta de novo na próxima inicialização.

## O relay compartilhado e o app do celular (manutenção)

### 1. Faça login na Cloudflare

```sh
pnpm --filter @afar/relay exec wrangler login
```

Uma janela do navegador pede permissão para o Wrangler acessar a conta da Cloudflare. Não é necessário cadastrar um meio de pagamento.

### 2. Publique o relay

```sh
pnpm deploy:shared-relay
```

Equivale a `pnpm deploy:relay` com uma cota diária por computador (`ROOM_DAILY_BUDGET=30000`, com a estimativa em [relay/README.md](../../relay/README.md#budget-and-storage)). Em um relay próprio a cota por computador fica desativada. O Wrangler mostra o endereço, por exemplo `https://afar-relay.<account>.workers.dev`. Ao abri-lo no navegador, uma página curta confirma que é um relay do Afar e que está funcionando.

### 3. Publique o app do celular

Compile e publique o app após cada alteração em `web/`. Isso publica `web/dist` como arquivos estáticos com `web/wrangler.toml`. Agora a Cloudflare serve sites estáticos novos com Workers no lugar de Pages. Evite executar `wrangler pages project create` a partir de `relay/`, pois isso publicaria o relay uma segunda vez com o nome do app. Use:

```sh
pnpm deploy:web
```

O Wrangler mostra o endereço do app, `https://afar-app.<account>.workers.dev`. A navegação para qualquer caminho recebe `index.html` (`not_found_handling`), por isso `/settings` e os links de sessões funcionam mesmo após recarregar a página. A compilação inclui `_headers` com a política de segurança de conteúdo, então o endereço está pronto para uso nos celulares.

**A origem do app é permanente.** As chaves de cada celular ficam vinculadas a essa origem. Mover o app para outro endereço exige um novo pareamento em todos os celulares. Se você pretende usar um domínio, associe-o ao Worker `afar-app` antes do primeiro pareamento.

### 4. Permita que o app acesse o relay

O relay só aceita solicitações de navegadores vindas das origens de app permitidas. Publique-o novamente com o endereço do app:

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

Para manter o valor, adicione-o a `[vars]` em `relay/wrangler.toml` e faça o commit.

### 5. Configure os endereços no plugin

Para testar os componentes publicados antes de incorporar seus endereços ao plugin, inicie o Claude Code com os dois endereços:

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

No Windows PowerShell, primeiro defina-os com `$env:AFAR_RELAY_URL = "..."` e `$env:AFAR_APP_ORIGIN = "..."`. Em seguida, `/afar` mostra um código QR que abre o app publicado.

Depois de verificar que funcionam, grave os dois endereços em `PUBLIC` no arquivo `plugin/src/config.ts`. O plugin instalado passa a usá-los sem configuração adicional.

## Publicação da imagem do relay

O workflow **Release the relay image** ([release-relay.yml](../../.github/workflows/release-relay.yml)) publica, a partir de uma tag, a imagem usada por `/afar relay` e pelos passos acima:

1. Defina `version` em `relay/package.json` (o relay informa a versão em `/v1/info`), faça o commit e envie `main`.
2. Execute `git tag relay-v0.1.0` e `git push origin relay-v0.1.0`. O workflow rejeita uma tag diferente da versão em `relay/package.json`.
3. O workflow compila a imagem em runners x86-64 e ARM, verifica se ambas respondem em `/v1/info` e publica `ghcr.io/nk-batman21/afar-relay:0.1.0` e `:latest` para as duas arquiteturas.
4. Apenas na primeira publicação, abra as configurações do pacote no GitHub e torne-o público. Caso contrário, `docker run` não conseguirá baixá-lo sem login.

## Publicação do afar-core

O programa auxiliar do Chrome é distribuído em uma release do GitHub que o mod baixa e verifica ([chrome-link.md](../dev/chrome-link.md#distribution)).

1. Defina a nova versão em `version` no arquivo `core/Cargo.toml`, faça o commit e envie `main`.
2. Crie uma tag nesse commit e envie-a. O workflow rejeita tags que não coincidam com a versão de `core/Cargo.toml`:

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. Aguarde a conclusão de **Release afar-core** na aba **Actions** do repositório. Ele publica a release `core-v0.2.0` com seis arquivos `afar-core-<target>` e o arquivo `SHA256SUMS`.
4. Fixe a versão no mod e recompile:

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. Inclua `plugin/src/browser/core-release.ts` e `plugin/hooks/register.js` no mesmo commit. A partir daí, `/afar chrome connect` baixa essa versão.
6. Fixe a mesma release em `scripts/afar-team-relay.sh`: defina `PIN_VERSION` e `PIN_BASE_URL` (endereço de download da release, com `/` no fim) e informe o SHA-256 de `afar-core-x86_64-unknown-linux-musl` e `afar-core-aarch64-unknown-linux-musl` que consta em `SHA256SUMS`. Depois disso, o script instala a versão sem `--binary`.

Para testar os arquivos compilados sem uma release, execute o workflow manualmente em **Run workflow**. Ele disponibiliza os mesmos arquivos como artefatos do workflow.

A instalação de uma compilação de teste é igual em todos os sistemas e inclui os programas auxiliares no plugin ([chrome-link.md](../dev/chrome-link.md#distribution)). Coloque os arquivos `afar-core-<target>[.exe]` e `afar-net-<target>[.exe]` em uma pasta. A partir de `plugin/`, execute `node scripts/pin-bundle.mjs <that folder>` e `node scripts/build.mjs` e copie os mesmos arquivos para `bin/` no plugin empacotado. Quem for testar deve executar `claude plugin marketplace add <folder>/afar` e `claude plugin install afar@afar`. Não faça commit dessa versão de teste fixada: `pin-core.mjs` a substitui pela versão publicada.

## Opcional: TURN para celulares sem rota direta

Só será necessário quando o link direto estiver disponível. O README do relay lista as variáveis e os segredos de TURN ([relay/README.md](../../relay/README.md#cloudflare-setup)). A Cloudflare pode pedir um meio de pagamento antes de ativá-lo. O relay monitora o consumo e deixa de emitir credenciais bem antes dos 1.000 GB mensais gratuitos.
