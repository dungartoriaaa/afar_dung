# Relays

<sub>[English](../relays.md) · [Tiếng Việt](../vi/relays.md) · [简体中文](../zh-CN/relays.md) · [日本語](../ja/relays.md) · [한국어](../ko/relays.md) · [Español](../es/relays.md) · **Português (Brasil)** · [Deutsch](../de/relays.md) · [Français](../fr/relays.md)</sub>

O celular e o computador não precisam expor uma porta para se conectar um ao outro. Ambos iniciam conexões de saída com um **relay**, um pequeno servidor que encaminha mensagens criptografadas e as guarda por pouco tempo em uma caixa postal criptografada se o celular estiver offline. O relay não consegue ler o conteúdo: prompts, saídas, nomes de arquivos e títulos de sessões têm criptografia de ponta a ponta. Veja [Privacidade e segurança](privacy-security.md).

## Qual relay usar

| Relay | Para quem | Custo | Guia |
| --- | --- | --- | --- |
| **Neste computador com Tailscale Funnel** (recomendado) | Uma pessoa, no dia a dia, sem servidor | Conta gratuita do Tailscale | [Sem servidor](no-server.md) |
| **Na sua conta da Cloudflare** | Quem não quer manter um servidor ou deixar algo rodando em casa | Plano gratuito da Cloudflare | [Relay na Cloudflare](deploy.md#sua-conta-da-cloudflare-configurada-pelo-afar) |
| **No seu servidor**, privado ou público (`afar-core relay serve --team`) | Uma equipe, um escritório ou uma máquina sempre ligada | Seu servidor | [Relay em servidor próprio](self-hosted-relay.md) |
| **No Docker**, em um computador ou servidor | Quem já roda serviços no Docker | Sua máquina | [Relay no Docker](deploy.md#seu-servidor-ou-computador-sempre-ligado) |
| **Relay compartilhado do Afar** (experimental) | Um teste rápido | Gratuito e compartilhado | Nenhuma configuração |

Para uso pessoal, recomendamos rodar o relay no seu computador com o Tailscale Funnel. É gratuito, só você usa os recursos e ele inicia automaticamente quando você faz login. Se você não tem servidor em casa, o Afar pode configurar um relay na sua conta gratuita da Cloudflare. Para uma equipe, rode um relay em um servidor ao qual todos tenham acesso.

**Só os seus computadores podem criar salas.** O relay deste computador só aceita pedidos de programas que rodem nele e tenham o segredo local. O relay que o Afar configura na Cloudflare tem sua própria chave de acesso, guardada no seu computador. Um relay em um servidor com `--team` também exige uma [chave de acesso](deploy.md#reserve-o-relay-da-equipe-com-uma-chave-de-acesso). Os celulares não precisam da chave. Ela só serve para o computador criar sua sala.

## O relay compartilhado

O relay compartilhado do Afar é uma opção experimental para um teste rápido. O pareamento leva um minuto e você não precisa configurar nada. Todos usam o mesmo plano gratuito, então o relay pode ficar lento, atingir o limite de capacidade ou parar de responder por um tempo. Cada computador recebe uma cota diária. Quando ela acaba, a transmissão de texto ao vivo pausa nos celulares com o app aberto. Os estados das sessões, os pedidos de decisão e suas mensagens continuam chegando. Para uso diário, mude para um relay próprio. Os celulares acompanham a mudança sem precisar escanear outro código.

## Como escolher ou trocar o relay

- Na primeira vez que você digita `/afar`, o Afar pergunta qual relay usar antes de gerar o código QR.
- Para trocar depois, digite `/afar relay` ou escolha **Relay** no painel `/afar`. Selecione outra opção e confirme a mudança.
- Para usar um relay que já está rodando, digite `/afar relay use <url>`. O Afar verifica se há um relay do Afar respondendo naquele endereço. Se for preciso, pede a chave de acesso. A chave fica guardada neste computador e só é enviada para aquele relay.
- Para voltar à configuração padrão, use `/afar relay reset`.

Os celulares que você já pareou passam a usar o novo relay automaticamente, sem precisar escanear outro código.

## Vários relays ao mesmo tempo

Um computador pode ficar acessível por mais de um relay. Você pode usar o relay do escritório dentro da rede e o Tailscale Funnel fora dela, por exemplo. Use `/afar relay add` para adicionar uma rota e `/afar relay remove` para removê-la. Se a rota em uso parar de responder, o celular troca para a próxima que responder.

O celular também mede o tempo das respostas que já recebe em cada rota. Para trocar de rota por velocidade, a nova precisa responder em até metade do tempo da atual, com uma diferença de pelo menos 300 ms, em pelo menos duas respostas recentes. O celular volta a uma rota anterior quando a diferença para a atual cai para até 100 ms. Após sair de uma rota lenta, ele espera 10 minutos antes de testá-la novamente. Esse intervalo aumenta a cada tentativa para evitar trocas repetidas. A troca preserva o que está na tela, as mensagens na fila e as perguntas pendentes. Enquanto o tráfego passa pelo link direto, o celular não muda de rota por velocidade. Veja os [detalhes técnicos das rotas do relay](../dev/relay-paths.md).

## Quando o computador está ocupado

A conexão do celular deve continuar funcionando mesmo que falte CPU ou memória no computador ou que o Claude Code fique ocupado por um minuto ou mais.

- O próprio programa auxiliar do Afar responde aos pings do relay e mantém a conexão aberta se o Claude Code parar de responder. O que o celular envia fica à espera até que o Claude Code volte a rodar. Os testes de ponta a ponta com pausas de 30 e 60 segundos confirmaram que nenhuma mensagem se perde nem é enviada duas vezes.
- Quando o celular aguarda uma resposta e o relay fica em silêncio, ele mantém a conexão aberta e inicia outra em paralelo. Usa a que responder primeiro. Só indica uma queda se a segunda conexão também não alcançar o relay.
- O relay local roda com prioridade acima da normal no Windows e como serviço padrão no macOS, sem a prioridade reduzida de um serviço de segundo plano. Assim, outras tarefas no computador não impedem que ele atenda os celulares. Se você configurou o relay antes dessa mudança, digite `/afar relay update` uma vez no computador. Veja [Atualização](updating.md).

## Seu relay também hospeda o app

Um relay próprio também serve o app do celular. O código QR de pareamento abre o Afar no seu endereço: seu nome `*.ts.net`, seu endereço da Cloudflare ou seu domínio. Assim, o acesso independe do app hospedado pelo projeto Afar. Os celulares que já estavam pareados continuam funcionando.

## O link direto

Quando a rede permite, o celular e o computador abrem um link direto via WebRTC, também com criptografia de ponta a ponta. Enquanto o usam, os dados deixam de passar pelo relay e a tela inicial mostra **Direto**. Se a conexão direta cair, os dispositivos voltam ao relay automaticamente. Veja como desativá-la em [Link direto](direct-link.md).

## HTTP ou HTTPS

Use HTTPS no dia a dia. As notificações, a instalação na Tela de Início, a leitura de códigos QR pelo app e o bloqueio por Face ID ou impressão digital dependem dele. Em uma rede privada, dá para fazer um piloto com HTTP simples sem esses recursos. Veja [Na rede da empresa](private-network.md).
