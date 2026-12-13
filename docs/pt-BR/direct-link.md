# O link direto

<sub>[English](../direct-link.md) · [Tiếng Việt](../vi/direct-link.md) · [简体中文](../zh-CN/direct-link.md) · [日本語](../ja/direct-link.md) · [한국어](../ko/direct-link.md) · [Español](../es/direct-link.md) · **Português (Brasil)** · [Deutsch](../de/direct-link.md) · [Français](../fr/direct-link.md)</sub>

Quando a rede permite, o celular e o computador conversam diretamente por um canal de dados WebRTC. O link direto vem ativado, é gratuito e dispensa conta, servidor e abertura de portas no roteador. Se a conexão direta falhar, o Afar volta a usar o relay automaticamente. Este guia serve tanto para quem usa o Afar quanto para agentes que trabalham no projeto.

## Como funciona

- **As mesmas mensagens por um caminho mais curto.** O canal transporta os mesmos envelopes com criptografia de ponta a ponta que passariam pelo relay. O relay coloca os dois dispositivos em contato e mantém a caixa de entrada para quando o app do celular estiver fechado.
- **Sem outro servidor.** O celular propõe a conexão pelo canal criptografado de pareamento, com os novos tipos de mensagem `rtc.offer`, `rtc.answer`, `rtc.ice` e `rtc.bye`. O relay não precisa de alterações. Funciona com o relay compartilhado, com um relay próprio ou com o que roda neste computador (`afar-core relay serve`). Cada dispositivo identifica seus endereços locais (candidatos de host) e consulta um servidor STUN público e gratuito para descobrir seu endereço público. O servidor principal é `stun.cloudflare.com:3478` e a alternativa é o `stun.l.google.com:19302`, do Google.
- **Os dois lados iniciam a comunicação.** Nenhum deles precisa abrir porta no roteador ou usar VPN. O ICE faz cada lado enviar pacotes de verificação ao outro, o que abre caminho pela maioria dos roteadores domésticos e de escritório.
- **No computador**, a sessão responsável pela conexão com o relay inicia `afar-core direct` ao receber a primeira oferta. Esse é um modo de execução do mesmo binário do programa auxiliar. Como o mod não tem sockets próprios, encaminha as ofertas ao programa auxiliar e lê os envelopes do celular na saída dele. O programa auxiliar para assim que termina a sessão que lê sua saída (a saída padrão é fechada). Ele também para se passar dois minutos sem contato com nenhuma sessão. Assim, uma sessão cujo motor passa um minuto ocupado mantém seus links.

## Alternância entre o link direto e o relay

A comunicação começa pelo relay. O Afar usa o link assim que ele abre e deixa de usá-lo assim que ele falha. Nenhuma mensagem se perde ou chega duas vezes na troca.

- Cada mensagem leva um número de sequência atribuído pelo remetente. Quem recebe guarda o maior número de cada bloco. Se uma mensagem chega depois de outra mais recente do mesmo bloco, ela é descartada. Por isso, a ordem importa mesmo quando há dois caminhos.
- **Passagem para o link direto.** Enquanto o link está sendo estabelecido ou já está aberto, o remetente guarda o que enviou pelo relay até que o destinatário confirme o recebimento pelo link. Quando o link abre, o remetente envia primeiro as mensagens pendentes, em ordem, e só depois as novas. As cópias que chegam mais tarde pelo relay são descartadas como duplicadas. O limite é de 512 mensagens e 256 KiB. Se as mais antigas ficarem fora desse limite, o remetente aguarda a confirmação ou o prazo de 60 segundos antes de mudar de caminho. Se o link direto estiver desativado ou não houver previsão de abrir um, nada fica guardado.
- **Volta ao relay.** O remetente também guarda os envios pelo link até receber a confirmação. Se o link fechar, ficar sem atividade por 8 segundos, aceitar mensagens sem confirmar nenhuma por 10 segundos ou apresentar falha de escrita, o remetente reenvia pelo relay exatamente as mensagens pendentes, na ordem original e antes das novas. Um link que falhou não é reaproveitado. O próximo recebe outro identificador.
- **O remetente age mesmo sem mensagens novas.** Enquanto há mensagens sem confirmação pelo link, o computador verifica a situação a cada 2 segundos. Assim, se o link fechar ou travar, o computador encaminha as mensagens ao relay de imediato. Antes de considerar o link travado, ele consulta no programa auxiliar as últimas confirmações do celular. Uma sessão pode fazer uma pausa entre mensagens e manter o link. Quando o celular recupera sua conexão com o relay, as mensagens ainda não confirmadas pelo link continuam a cargo dele.
- **Mudanças de rede.** Ao trocar o Wi-Fi pela rede móvel ou receber um novo endereço, o ICE reinicia no mesmo link. O canal permanece aberto se houver outro caminho. Os dois lados interpretam o reinício como sinal de atividade do outro. Depois de 4 segundos sem notícias do celular, o programa auxiliar informa que o link está sem atividade. O computador volta a consultar o relay com frequência para receber a tempo a nova oferta do celular. O programa auxiliar fecha o link após 15 segundos de silêncio, e o celular desiste após 8 segundos. **Quando a página deixa de estar visível** (bloqueio de tela, troca de app ou segundo plano no iOS), o celular envia imediatamente uma mensagem de encerramento, e as notificações push voltam a cuidar dos avisos. Ao retornar ao app, se teve contato com o computador nos últimos 15 minutos, o celular tenta abrir o link assim que recupera a conexão com o relay, sem aguardar a resposta ao ping.
- **Estabelecimento da conexão.** O celular envia a oferta quando obtém o primeiro candidato que o programa auxiliar consegue alcançar ou, no máximo, 1,5 segundo depois de iniciar a tentativa. Pode ser um candidato STUN ou TURN. O programa auxiliar ignora os candidatos de host do celular porque são nomes mDNS. Os demais candidatos seguem em mensagens `rtc.ice`. Os candidatos coletados para um reinício do ICE vão na própria oferta de reinício, nunca antes dela. O programa auxiliar responde quando recebe a resposta STUN para IPv4, quando todas as famílias de endereços já responderam ou ao fim de 1,2 segundo. Uma resposta IPv6 isolada não encerra a espera em um computador com as duas famílias. Assim, ele também pode oferecer seu endereço IPv4 público.
- **Novas tentativas.** Depois de uma falha, o celular espera 10 segundos. As esperas seguintes são de 1, 5 e 30 minutos. Se o computador informa que a conexão direta está desativada ou que não há programa auxiliar, o celular volta a consultar em 10 minutos. Se falta aprovar o programa auxiliar no computador (AFAR_CORE_BIN indica um programa que ninguém aceitou em `/afar`), o celular espera só um minuto. Assim, o link abre cerca de um minuto depois que você seleciona **Use it**. O celular só tenta abrir um link com computadores que deram sinal de atividade no último minuto.
- **A caixa de entrada continua no relay.** As mensagens para um celular com o app fechado, as decisões que podem aguardar uma semana e todas as ofertas e respostas passam pelo relay. As decisões sobre permissões sempre seguem pelo relay, mesmo com o link aberto. Assim, ficam na caixa de entrada e mantêm sua posição entre as atualizações da sessão.
- **O computador consulta menos o relay.** Enquanto todos os celulares com o app aberto tiverem um link ativo, o mod mantém o ritmo mais lento: uma consulta a cada 15 segundos enquanto uma sessão trabalha, em vez de uma a cada 3 segundos. Quando um link fica sem atividade ou fecha, o mod retoma o ritmo rápido. Quando um link abre, consulta o relay imediatamente. Se o programa auxiliar está conectado ao relay por socket (o mais comum), ou se o relay roda neste computador, não é preciso fazer consultas periódicas. A oferta do celular chega assim que é enviada.
- **Mensagens grandes.** O canal usa fragmentos de até 16 KiB. O texto do envelope é dividido em até 64 partes de 15.000 caracteres e remontado em ordem no destino. Esse tamanho funciona nos canais de dados de todos os navegadores.

A regra fica em um só lugar, `DirectPath` em `packages/protocol/src/direct.ts`. Os dois remetentes a usam: o link do celular (`web/src/remote/direct.ts`) e a caixa de saída de cada sessão no computador (`plugin/src/bridge/outbox.ts`).

## Privacidade

- **O relay só vê a sinalização criptografada.** Ofertas, respostas e candidatos usam a chave de pareamento, como qualquer outra mensagem. O relay só vê o tamanho e o momento do envio e não consegue distinguir essas mensagens das demais.
- **Sem intermediários na conexão.** A impressão digital DTLS que protege o canal só é transmitida pelo canal autenticado de ponta a ponta. Assim, o relay não consegue se colocar entre as duas pontas.
- **Duas camadas de criptografia.** O canal de dados usa DTLS e cada envelope que passa por ele continua criptografado com a chave de pareamento, como no relay.
- **O que muda.** Pelos candidatos, o celular e o computador ficam sabendo os endereços IP locais e públicos um do outro. Antes, só o relay os via. Quando um dispositivo consulta seu endereço público no servidor STUN, o servidor vê apenas esse endereço. Com TURN ativado, o servidor TURN transporta o tráfego criptografado.
- Desativar o link direto em qualquer uma das pontas interrompe tudo isso.

## Firewall do Windows

Na primeira tentativa de conexão de um celular, o programa auxiliar abre uma porta UDP no endereço de rede do computador. O Windows poderá exibir o aviso **Windows Defender Firewall has blocked some features of this app** para `afar-core`, com as opções **Permitir** e **Cancelar**. O Afar funciona com qualquer uma delas:

- **Permitir** deixa os primeiros pacotes do celular entrarem diretamente.
- **Cancelar** (ou fechar a janela) mantém o bloqueio do tráfego de entrada não solicitado. Na maioria das redes, as verificações que saem do programa auxiliar abrem caminho para as respostas do celular e o link é estabelecido mesmo assim. Se isso não for possível, o relay continua transportando todo o tráfego.

O Windows guarda a resposta para esse arquivo e não exibe a janela de novo. O Afar nunca pede privilégios de administrador nem adiciona regras ao firewall por conta própria. Um Mac com o firewall de aplicativos ativado pode exibir uma pergunta parecida. As duas opções têm os mesmos efeitos, embora isso não tenha sido verificado em um Mac.

## Como desativar

- **No celular**, abra **Configurações** > **Conexão** e desative **Conexão direta**. O celular fecha o link e deixa de tentar abri-lo.
- **No computador**, execute `/afar direct off`. Os celulares recebem uma resposta negativa e voltam a consultar em 10 minutos. O programa auxiliar para em poucos segundos e envia uma mensagem de encerramento pelos links. Os celulares voltam ao relay imediatamente. Para reativar, execute `/afar direct on`.

## Como ver o caminho em uso

- **No celular**, o estado da conexão mostra “Online · Direto” ou “Online · Pelo relay”, de acordo com o idioma do app. Se falta aprovar o programa auxiliar, o celular também indica onde fazer isso: selecione **Use it** em `/afar` no computador.
- **No computador**, `/afar status` mostra a linha **Direct**. Por exemplo, **Direct: on. iPhone direct, Pixel via relay now.** A linha também informa se o link está desativado ou por que não está disponível (por exemplo, o computador ainda não tem programa auxiliar). Nesses casos, tudo passa pelo relay.

## TURN (opcional)

Em redes sem caminho direto, o TURN encaminha os pacotes criptografados do canal por um servidor. Ele vem desativado e não acrescenta nenhum servidor do Afar. Se você ativar **Usar um servidor TURN** em **Configurações** > **Conexão**, logo abaixo de **Conexão direta**, o celular pede ao relay credenciais TURN temporárias. O relay gera essas credenciais com sua própria chave do Cloudflare TURN, se ela estiver configurada. O celular espera por elas por até 5 segundos e faz uma única tentativa de conexão. O relay só fornece credenciais quando o computador está conectado a ele por WebSocket. Caso contrário, responde `computer-offline`. Enquanto está em execução, o programa auxiliar mantém esse WebSocket aberto ([arquitetura](../dev/architecture.md#connection-modes)), e o celular pode obter as credenciais. Se o computador só faz consultas periódicas (sem programa auxiliar), o celular segue sem TURN. O mesmo acontece com o relay neste computador, que não tem serviço TURN e responde `turn-unavailable`. O tráfego continua a passar pelo relay normalmente.

## Resultados dos testes

Teste em um computador com Windows: o Chromium sem interface gráfica executou o código real do celular (`web/src/remote/direct.ts`) com uma compilação de lançamento do `afar-core direct`. Todos os sockets usaram 127.0.0.1. Um substituto do relay no próprio processo cuidou da sinalização e nada foi implantado. O teste verificou que cada mensagem chegava exatamente uma vez e em ordem nos dois sentidos.

| | Tráfego constante (uma mensagem a cada 200 ms em cada sentido, durante 30 s) | Teste de carga (uma mensagem a cada 30 ms aproximadamente em cada sentido, 11 mensagens de 150 KB em cada sentido, fechamento do link e encerramento forçado do programa auxiliar durante a transmissão) |
| --- | --- | --- |
| Mensagens em cada sentido | 154, todas uma única vez e em ordem | 1.649, todas uma única vez e em ordem |
| Enviadas pelo link direto | 147 de 154 (as outras 7 foram enviadas antes da abertura do link) | 580 em um sentido e 579 no outro, todas as mensagens enviadas com o link aberto |
| Tempo até a abertura do link | 1,9 s | 2,0 s |
| Ida e volta pelo link (loopback) | Mediana de 2,0 ms, percentil 95 de 3,6 ms | Mediana de 1,6 ms, percentil 95 de 2,4 ms |
| Mensagens pelo relay | 18 em vez de 370 (95% a menos) | 2.478 em vez de 3.800 (35% a menos, com o link interrompido de propósito por cerca de 32 dos 50 segundos) |
| Computador fecha o link | | Volta ao relay em 31 ms e ao link direto após 10,7 s (espera até a primeira nova tentativa) |
| Encerramento forçado do programa auxiliar | | Volta ao relay após 10,1 s (o celular detectou a falha depois de aguardar os 8 segundos completos para o reinício do ICE) e ao link direto após 21 s |

Na revisão, também foi testado o tráfego intermitente: só o computador enviava, uma mensagem a cada 12 segundos durante 50 segundos, com uma decisão de permissão a cada duas mensagens. As 5 mensagens chegaram uma única vez e em ordem, 4 delas pelo link. As duas decisões passaram pelo relay. O link se manteve aberto em todas as pausas e não houve aviso de inatividade. Com os nomes mDNS do Chromium ativados (os dois candidatos oferecidos eram `.local`), o teste de tráfego constante deu os mesmos resultados. O link abriu após 1,9 s.

O que isso representa para a cota diária gratuita do relay? O relay já não armazena mensagens enviadas ao vivo a um celular com o app aberto. Sem o link direto, acompanhar a sessão ao vivo por uma hora consome cerca de 7.000 a 10.000 unidades. Quase tudo vem das requisições: o computador envia dados a cada segundo enquanto transmite a sessão e consulta o relay a cada 3 segundos enquanto o app está aberto. Com o link ativo, o mod passa as mensagens destinadas ao celular para o programa auxiliar no próprio computador e consulta o relay a cada 15 segundos. As consultas caem de 1.200 para 240 por hora, de 2.400 para 480 unidades. Além dessas consultas, restam uma oferta e uma resposta a cada abertura do link e o tráfego que ainda passa pelo relay quando não há link. O total estimado é de cerca de 500 unidades por hora de acompanhamento. A estimativa se baseia no código e nas proporções observadas no teste. Não foi feita uma medição em um relay real.

## Para agentes e desenvolvedores

**Código**

| Componente | Local |
| --- | --- |
| Regra compartilhada, quadros, confirmações e constantes | `packages/protocol/src/direct.ts` e os leitores de `rtc.*` em `packages/protocol/src/messages.ts` |
| Link e configurações do celular | `web/src/remote/direct.ts` e `web/src/remote/direct-prefs.ts`, integrados em `web/src/remote/live.ts`. Configurações em `web/src/screens/Settings.tsx` |
| Programa auxiliar | `core/src/direct/` (`mod.rs` para sockets, STUN e saída, `api.rs` para a API de loopback, `peer.rs` para o link de cada celular com str0m, `frames.rs` e `stun.rs`) |
| Mod | `plugin/src/bridge/direct.ts` (início do programa auxiliar, resposta às ofertas e API), `plugin/src/bridge/outbox.ts` (caminho de cada remetente), `plugin/src/mirror/transport.ts` (sinalização e quadros) e `plugin/src/route.ts` (`/afar status` e `/afar direct`) |

**Formato de transmissão.** As mensagens de sinalização são mensagens criptografadas comuns: `rtc.offer {linkId, sdp}`, `rtc.answer {linkId, sdp}`, `rtc.ice {linkId, candidates}` (de 1 a 32 linhas de candidatos) e `rtc.bye {linkId?, reason, detail?}`. Os motivos possíveis são `off`, `unavailable`, `failed` e `closed`. Enquanto o programa auxiliar aguarda aprovação, `unavailable` vem com `detail: unaccepted` (um celular que não reconhece esse detalhe continua esperando 10 minutos). Essas mensagens usam blocos de sequência próprios e sempre passam pelo relay. O canal tem o rótulo `afar` e garante a entrega em ordem. Cada mensagem do canal tem um destes formatos:

- O JSON de um envelope criptografado.
- `{"t":"ack","marks":[[block,seq],...]}`, com os 32 blocos mais recentes do destinatário.
- `{"t":"hb"}`, enviado pelo menos uma vez a cada 2 segundos.
- `{"t":"bye"}`.
- Um fragmento `{"t":"p","id","i","n","d"}`.

**Programa auxiliar.** `afar-core direct --room <id> --parent-pid <pid> [--bind <ip>]... [--stun none|host:port]`. Abre uma porta UDP no endereço da rota padrão (IPv4 e IPv6) ou apenas nos endereços especificados com `--bind`. A primeira linha é `{"type":"ready","port","token","helperVersion","direct":1}`. Em seguida, escreve `{"type":"link","peer","linkId","state":"open"|"quiet"|"closed","reason"}` e `{"type":"frame","peer","envelope"}`. A cada 5 segundos escreve também uma linha vazia que os leitores ignoram. Se essa escrita falhar, a sessão que lia a saída terminou e o programa auxiliar para imediatamente. O link fica inativo depois de 4 segundos sem contato com o celular, que envia sinais de atividade em intervalos de até 3 segundos. O link volta ao estado aberto quando o celular responde e fecha após 15 segundos de silêncio. A API de loopback (token de portador, somente em 127.0.0.1) oferece as seguintes operações:

- `POST /v1/rtc/offer`, `/v1/rtc/ice`, `/v1/rtc/close`. Recusar uma oferta não altera o link aberto. `ice` ignora os candidatos que não consegue usar, como os nomes `.local` do celular. Só retorna 400 quando nenhum candidato serve.
- `POST /v1/rtc/send` retorna as últimas marcas de sequência do celular ou 409 se o link não estiver aberto.
- `POST /v1/rtc/ack`.
- `GET /v1/rtc/peers`.
- `POST /v1/heartbeat` (a cada 5 segundos, o programa auxiliar para após dois minutos sem receber nenhum sinal, mas uma falha isolada não é motivo para pará-lo) e `/v1/shutdown`.

**Por que str0m.** O programa auxiliar usa [str0m](https://github.com/algesten/str0m) 0.26 (sem E/S própria, canais de dados sobre SCTP e ICE com reinícios). No Windows (CNG) e no macOS, usa a criptografia do sistema. No Linux, usa o backend do str0m escrito inteiramente em Rust. As compilações para musl podem ser geradas em outro sistema com cargo-zigbuild, sem ferramentas de compilação de C. A arquitetura sem E/S própria se adapta à execução do programa auxiliar em uma única thread, permite manter `#![forbid(unsafe_code)]` no nosso crate e testar o link em memória com outro nó str0m. O webrtc-rs traz sua própria infraestrutura assíncrona e recursos de mídia que não usaríamos. O str0m acrescenta cerca de 2,1 MB ao programa auxiliar no Windows (4,6 MB ao todo quando o str0m e seus crates de SCTP e DTLS são compilados para reduzir o tamanho). A criptografia inteiramente em Rust acrescenta mais 1,5 MB aproximadamente. Compilado assim, o programa auxiliar tem 6,1 MB no Windows. A expectativa para o Linux é ficar perto da meta de 6 MB, mas o tamanho não foi medido nesse sistema.

**Testes**

- `cargo test -p afar-core`: quadros, STUN, link com um celular simulado em memória (abertura, sinais de atividade e silêncio, encerramento, tempo limite e reinício do ICE) e teste do processo via loopback (`core/tests/direct.rs`).
- `packages/protocol/test/direct.test.ts`: quadros e regra de alternância entre os caminhos.
- `web/src/remote/direct.test.ts`: link do celular com um RTCPeerConnection simulado.
- `plugin/tests/direct-link.test.ts`: ofertas, desativação, quadros, volta ao relay pela caixa de saída, reenvio, nova verificação e pausa, decisões pelo relay, recebimento de um quadro pelo link durante uma troca de relay e detecção de link inativo.

O teste com Chromium descrito acima rodou fora do repositório. Um script de Node iniciou o programa auxiliar com `--bind 127.0.0.1 --stun none`, empacotou o código do celular em uma página servida por interceptação de requisições e controlou o Chromium sem interface gráfica com `--allow-loopback-in-peer-connection`.
