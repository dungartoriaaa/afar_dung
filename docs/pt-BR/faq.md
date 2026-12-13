# Perguntas frequentes sobre o Claude Code no celular e no Chrome

<sub>[English](../faq.md) · [Tiếng Việt](../vi/faq.md) · [简体中文](../zh-CN/faq.md) · [日本語](../ja/faq.md) · [한국어](../ko/faq.md) · [Español](../es/faq.md) · **Português (Brasil)** · [Deutsch](../de/faq.md) · [Français](../fr/faq.md)</sub>

Quer usar o Claude Code longe do computador ou deixar o Claude trabalhar no navegador que você já usa? Veja como fazer isso com o Afar. Os guias trazem os detalhes.

## Pelo celular

### Como aprovar pedidos de permissão do Claude Code pelo celular?

Instale o Afar e pareie o celular uma vez seguindo o guia [Primeiros passos](getting-started.md). A cada pedido, o celular mostra as opções que o próprio Claude Code oferece, inclusive “Yes, and don't ask again for ...” quando o Claude Code sugere uma regra para o pedido. Você pode responder no celular ou no computador. Vale a primeira resposta. Uma falha ou o fim do prazo de resposta nunca aprova um pedido. Também dá para responder às perguntas do Claude e aprovar planos pelo celular. Veja [Aprovações](phone-app.md#aprovações).

### Como receber uma notificação quando o Claude Code precisa de mim ou termina uma tarefa?

O Afar avisa no celular pareado quando o Claude precisa de uma decisão ou conclui um turno. Enquanto você está usando o computador, ele não envia notificações. Para receber os avisos, você precisa usar o app do celular via HTTPS. No iPhone, é preciso usar o iOS 16.4 ou posterior e adicionar o app à Tela de Início. Abra o app por lá e faça o pareamento uma vez. Veja [Notificações](phone-app.md#notificações).

### Dá para controlar pelo celular as sessões do Claude Code que estão no Claude Desktop?

Sim. O Afar roda nas sessões do Claude Code tanto no terminal quanto no Claude Desktop. A lista no celular reúne as sessões dos dois ambientes. Se o Claude Desktop estiver aberto, basta enviar uma mensagem para reativar uma sessão suspensa.

### Preciso de um plano específico do Claude para usar o Afar? Funciona com chave de API?

O Afar é gratuito e não tem plano próprio. Ele não acessa os dados de login, os tokens nem as chaves de API do Claude Code. Como roda dentro do Claude Code, um prompt enviado pelo celular usa as mesmas credenciais que seriam usadas se você o digitasse no computador.

### Existe alternativa ao Remote Control do Claude Code?

O Afar é uma. O Remote Control exige uma assinatura do Claude, não aceita chaves de API e funciona pela sua conta do Claude, então a sessão aparece em todos os aparelhos conectados a essa conta ([documentação do Claude Code](https://code.claude.com/docs/en/remote-control)). O Afar pareia o celular com um único computador usando um QR code e um código de 6 dígitos, sem login do Claude no celular. As mensagens têm criptografia de ponta a ponta e passam por um relay que você mesmo pode hospedar. Dá para usar os dois.

### Posso abrir uma sessão, enviar fotos ou usar comandos de barra pelo celular?

Sim. Em **Nova sessão**, você escolhe a pasta, o modelo e o modo de permissão. O botão de mais permite anexar uma foto ou um arquivo. Digite `/` para ver os comandos nativos que funcionam no celular, além dos comandos e das skills que você ou o projeto definiram. Veja [O app no celular](phone-app.md).

### Dá para aprovar um plano ou ativar o modo de planejamento pelo celular?

Sim. Você pode aprovar o plano do Claude pelo celular. Se quiser limpar o contexto ou usar o Ultraplan ao aprovar, faça isso no computador. Em uma sessão de terminal, dá para ativar o modo **Planejar** pelo celular. Se você usa o Claude Code 2.1.335 ou posterior no Claude Desktop, pode escolher qualquer modo que o Desktop ofereça para aquela sessão. Se o novo modo pedir menos confirmações, confirme a mudança no celular e depois aprove no computador para que ela entre em vigor.

### Como parar o Claude pelo celular se ele travar?

Toque no botão de parar para encerrar o turno atual, como faria com Esc no terminal. Os comandos que o Claude iniciou em segundo plano continuam rodando. No painel [Agentes](phone-app.md#agentes), você pode ver a saída de cada comando e interrompê-lo.

### Como continuar acessando o Claude Code pelo celular depois de fechar todas as janelas?

Digite `/afar keep-on` ou peça ao Claude “deixe isso rodando enquanto eu estiver fora”. Assim, você pode iniciar ou retomar sessões pelo celular mesmo com todas as janelas do Claude Code fechadas. Mantenha o computador fora do modo de suspensão. Se ele entrar em suspensão, o Claude Code pausa e as mensagens aguardam, criptografadas, até o computador sair da suspensão. Veja [como manter o computador acessível](getting-started.md#mantenha-o-computador-acessível).

### O que acontece com a sessão do Claude Code se o celular ficar sem conexão?

O celular se reconecta sozinho e atualiza a conversa. As mensagens enviadas ao celular enquanto ele está offline ficam em uma caixa de entrada criptografada. A maioria fica guardada por até um dia, e os pedidos que aguardam sua decisão, por até uma semana. A conversa fica no computador, então as mensagens anteriores são carregadas à medida que você rola para cima. Vários celulares e navegadores podem acompanhar o mesmo computador ao mesmo tempo. Veja [Privacidade e segurança](privacy-security.md).

### Posso usar pelo celular o Claude Code que roda em um servidor sem interface gráfica via SSH?

Sim. Instale o Afar no servidor e rode o Claude Code dentro do `tmux`. Digite `/afar` e escaneie o QR code exibido no terminal ou pareie um navegador por link. Mesmo que você feche a janela do SSH, a sessão continua rodando e você mantém o controle pelo celular. Veja [Servidores via SSH](server.md).

### Preciso de VPN, portas abertas ou um servidor próprio?

Não. O computador só faz conexões de saída para um relay que encaminha as mensagens criptografadas sem conseguir lê-las. Você pode ter um relay só seu no computador com o Tailscale Funnel, na sua conta da Cloudflare ou no seu servidor. Para um teste rápido, o Afar também oferece um relay compartilhado experimental. Veja [Relays](relays.md).

## No seu Chrome

### Como fazer o Claude Code usar o Chrome em que já estou logado?

Peça ao Claude “conecte meu Chrome” ou digite `/afar chrome connect`. Ative o **Modo do desenvolvedor** e carregue a extensão Afar Browser Link uma vez em cada perfil que pretende usar. O Claude passa a trabalhar nos sites em que você já fez login naquele perfil. Você não precisa entrar de novo nem criar uma conta na extensão. Veja [Chrome](chrome.md).

### Existe alternativa ao Claude in Chrome que não peça outro login?

Sim, o controle do Chrome pelo Afar. O Claude in Chrome exige um plano do Claude, e a extensão entra com a mesma conta do claude.ai usada no Claude Code ([documentação do Claude Code](https://code.claude.com/docs/en/chrome)). A extensão do Afar não tem conta: ela só se comunica com o Claude Code no mesmo computador e usa o perfil do Chrome que você indicar. Requer o Claude Code 2.1.328 ou mais recente.

### Como escolher o perfil do Chrome que o Claude vai usar?

Diga o nome do perfil, por exemplo, “use meu perfil de trabalho”. Ele vira o padrão naquele computador. O Claude informa na sessão qual perfil escolheu.

### Várias sessões podem usar o Chrome ao mesmo tempo sem misturar as abas?

Sim. Cada sessão tem seu próprio grupo de abas. O Claude não move as suas abas e só as fecha quando você pede. Se você começar a digitar em uma aba que ele está usando, o Claude espera até você devolver o controle.

### O Afar funciona no Microsoft Edge ou no Brave?

O Afar foi testado no Google Chrome. O programa auxiliar também se registra no Microsoft Edge e no Brave, e a extensão pode ser carregada nos dois seguindo os mesmos passos do modo do desenvolvedor. Esses dois navegadores ainda não foram testados.

### Como impedir que o Claude faça algo arriscado no navegador?

O Claude é instruído a deixar senhas, códigos de uso único e números de cartão por sua conta. Ative o **Modo cuidadoso** no perfil para que o Afar peça confirmação antes de o Claude abrir um site novo ou clicar para pagar, enviar ou excluir algo e se recuse a digitar nesses campos. A janela da extensão também tem um botão para interromper o Claude naquele navegador na hora.

## Contas

### Como usar várias contas do Claude Code no mesmo computador e alternar entre elas?

Digite `/afar account add Personal` para adicionar uma conta. Cada conta mantém seu próprio login e suas configurações. Digite `/afar account Personal` para abrir um terminal no mesmo projeto com essa conta, ou peça ao Claude “abra este projeto na minha conta pessoal”. Veja [Contas](accounts.md).

### Dá para transferir uma conversa para outra conta do Claude Code?

Sim. Digite `/afar sessions` para listar as conversas das outras contas e escolha uma para copiar ou mover para a conta atual. No celular, abra as opções da sessão e toque em **Continuar em outra conta**.

## Ainda precisa de ajuda?

Rode `/afar doctor` ou consulte [Solução de problemas](troubleshooting.md).
