<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Ícone do Afar">

# Afar

### Claude Code no celular. Claude no Chrome que você já usa.

Acompanhe suas sessões ao vivo, aprove chamadas de ferramentas e envie prompts de onde estiver.<br>
Deixe o Claude trabalhar nos perfis do Chrome em que você já fez login.<br>
Sem login no celular e sem novo login no Chrome. Gratuito e de código aberto, com criptografia de ponta a ponta.

[![Licença MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#perguntas-frequentes)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#primeiros-passos)
[![9 idiomas](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../pt-BR/phone-app.md)

<sub>[English](../../README.md) · [Tiếng Việt](README.vi.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Português (Brasil)** · [Deutsch](README.de.md) · [Français](README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="O Afar no navegador do computador e no celular, ambos na mesma sessão do Claude Code em DEV-LAPTOP. Na tela, dois de quatro itens da lista de tarefas estão concluídos, o arquivo src/cart.ts foi alterado e a pergunta Executar este comando? aparece para npm run migrate:dev, com as opções Sim, Sim e não perguntar de novo e Não.">
</picture>

**[Primeiros passos](#primeiros-passos)** · [Controle remoto](#controle-remoto-pelo-celular) · [Chrome](#claude-no-chrome-que-você-já-usa) · [Privacidade](#privacidade-e-segurança) · [Documentação](../pt-BR/README.md) · [Perguntas frequentes](#perguntas-frequentes) · [Site](https://nk-batman21.github.io/afar/pt-br/)

</div>

<br>

## Por que usar o Afar

- **Nas suas sessões de sempre.** O Afar é um plugin do Claude Code. Você não precisa abrir outro app. Ele funciona nas sessões que você já abre no terminal, no Claude Desktop ou em um servidor via SSH.
- **Sem login no celular e sem novo login no Chrome.** Você não precisa de uma conta do Afar. No celular, basta fazer o pareamento com o computador. O Claude Code continua conectado como antes. O Claude usa seu perfil do Chrome, então você não precisa entrar de novo nos sites em que já fez login. A extensão também não tem conta própria.
- **Pareado com seu computador.** Escaneie o código QR e digite os seis dígitos no computador. Só os celulares e navegadores que você aprovar podem ver as sessões desse computador.
- **Criptografia de ponta a ponta.** O computador criptografa prompts, saídas, nomes de arquivos e títulos. O relay apenas encaminha os dados criptografados.
- **Sem abrir portas nem usar VPN.** O computador só faz conexões de saída, então você consegue acessar um notebook em casa ou um servidor atrás de NAT.
- **Seu navegador, no seu computador.** O Claude usa seus perfis do Chrome nesse computador, em um grupo de guias próprio e sem depender de um serviço na nuvem para controlar o navegador.

## Controle remoto pelo celular

Comece uma tarefa longa no computador e continue acompanhando pelo celular quando sair. O celular mostra em tempo real o que aparece no terminal e oferece as mesmas opções para responder às perguntas do Claude Code.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="Animação curta em que o Claude continua trabalhando no computador enquanto o celular mostra a mesma sessão ao vivo. Um comando fica esperando aprovação e é aprovado no celular.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="A tela inicial de DEV-LAPTOP mostra duas sessões em Precisa de você e cinco em Recentes. O projeto site está expandido, com um campo na parte inferior para iniciar uma sessão."><br><b>Todas as sessões ao vivo.</b> Em cada computador pareado, as sessões que precisam de você aparecem primeiro, seguidas pelas recentes, agrupadas por projeto.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="Uma sessão em andamento mostra um plano, um bloco de código, um arquivo editado com +6 -4, uma migração executada, dois de quatro itens concluídos e a resposta do Claude chegando em tempo real."><br><b>Acompanhe o trabalho.</b> As respostas aparecem enquanto o Claude escreve. Você vê o que ele fez em cada etapa e pode conferir o diff das edições.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="Uma solicitação para executar npm run migrate:dev. Toque em Sim para permitir uma vez, mantenha a segunda opção pressionada para salvar a regra no projeto ou escolha Não."><br><b>Aprove de qualquer lugar.</b> Você recebe as mesmas opções do Claude Code, com o texto original. Vale a primeira resposta, seja no celular ou no computador.</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="O menu do botão de mais no campo de mensagem mostra Adicionar foto, Adicionar arquivo (salvo em uploads/ na pasta do projeto) e Comandos /."><br><b>Envie mais do que texto.</b> Anexos de até 25 MB ficam em <code>uploads/</code> no projeto. Digite <code>/</code> para ver os comandos.</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="O menu de modelos mostra Padrão (recomendado) Opus 5.5, Opus 5.5 selecionado, Fable 5.2, Sonnet 5.5 e Haiku 5.5. Em Mais modelos aparecem Opus 5.5 1M e Opus ao planejar."><br><b>Os mesmos controles.</b> Modelo, esforço e modo de permissão, uso do contexto e limites do plano com a data em que cada um é renovado.</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="A tela Onde começar em DEV-LAPTOP mostra Escolher uma pasta em DEV-LAPTOP, Nova pasta e uma lista de projetos com seus caminhos."><br><b>Inicie novas sessões.</b> Escolha um projeto ou pasta, selecione um modo e anexe arquivos à primeira mensagem. Sessões do Claude Desktop em repouso são retomadas quando você digita.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="O Afar no navegador do computador. As sessões ficam agrupadas por projeto na barra lateral. No centro, a sessão aberta mostra um comando aguardando aprovação. À direita, o painel Ambiente mostra contexto e limites, a lista de tarefas, os arquivos alterados e as ações da sessão.">
</picture>

<p align="center"><sub>Em uma tela grande, o Afar funciona como um app de desktop. As sessões ficam na barra lateral, a conversa no centro, e o ambiente e os arquivos à direita.</sub></p>

### O que você pode fazer

| | |
| --- | --- |
| **Acompanhar** | Veja as sessões de cada computador ao vivo, as respostas chegando, as etapas das ferramentas, os diffs, as listas de tarefas, os agentes e comandos em segundo plano e os arquivos alterados. Role para cima para carregar mensagens antigas. |
| **Decidir** | Permita ou negue ações com as opções do Claude Code, inclusive a de não perguntar de novo. Responda às perguntas do Claude e aprove planos. Se ocorrer um erro ou o prazo expirar, a solicitação fica sem aprovação. |
| **Enviar prompts** | Envie mensagens, fotos, arquivos e comandos com barra. **Parar o turno atual** encerra o turno como a tecla Esc no terminal. Se você enviar uma mensagem enquanto o Claude trabalha, ela entra na fila como se tivesse sido digitada no terminal. Você também pode falar a mensagem, que o seu próprio computador transforma em texto, e ouvir uma resposta em voz alta. |
| **Iniciar e gerenciar** | Abra novas sessões em qualquer projeto, no terminal ou no Claude Desktop. Fixe, renomeie, arquive, restaure e exclua sessões. |
| **Receber avisos** | Receba notificações push quando o Claude precisar de você ou terminar. Bloqueie o app com Face ID, impressão digital ou código de acesso. |

Veja cada tela em [O app no celular](../pt-BR/phone-app.md).

### O que fica no computador

O Afar só usa o que o Claude Code e o Claude Desktop disponibilizam a um plugin.

- **Modo de uma sessão em andamento no terminal.** Pelo celular, só dá para mudar para Planejar. Uma sessão do Claude Desktop aceita qualquer modo que o Desktop ofereça (Claude Code 2.1.335 ou mais recente). Antes de passar para um modo que pede menos confirmações, o Desktop solicita confirmação no computador.
- **Modos para uma nova sessão.** No terminal, Automático e Ignorar permissões só aparecem depois que você aceitar esses modos uma vez no Claude Code. Pelo celular, o Claude Desktop só inicia sessões em modos que exigem pelo menos tantas confirmações quanto o da sessão em que o Afar roda. O modo Não perguntar fica indisponível.
- **Configurações, plugins, servidores MCP e login.** Os comandos que os alteram e o comando `/login` só funcionam no computador. O mesmo vale para limpar o contexto e usar o Ultraplan ao aprovar um plano.
- **Comandos que abrem um painel no terminal**, como `/usage`, `/cost` e `/stats`, ficam indisponíveis. O celular tem sua própria tela de uso, e digitar apenas `/plan` muda para o modo Planejar.
- **Retirar uma mensagem da fila.** No Claude Code 2.1.335 ou mais recente, mensagens enviadas durante um turno chegam imediatamente ao Claude Code. As opções Editar e Remover só aparecem enquanto a mensagem ainda está na fila do computador.
- **Arquivar no terminal.** O arquivamento é um recurso do Claude Desktop. Para excluir uma sessão em andamento pelo celular, primeiro encerre-a no computador.
- **O Modo cuidadoso do Chrome** só pode ser ativado ou desativado no computador.

## Claude no Chrome que você já usa

Peça ao Claude para verificar uma página, seguir um fluxo ou preencher um formulário. Ele usa o Chrome no seu computador, no perfil que você escolheu e em que já fez login, dentro de um grupo de guias próprio. Você vê cada etapa e captura de tela na sessão, pelo computador ou pelo celular.

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="À esquerda, o Chrome mostra a página de preços aberta, duas guias do Claude em um grupo azul chamado Verificar preços e o painel da extensão Afar Browser Link com o status Conectado. À direita, na mesma sessão do Claude Code no Afar, aparecem o perfil escolhido, a página aberta, o clique em Anual e duas capturas de tela.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="Em uma sessão no celular, o Claude escolheu o perfil Trabalho no Chrome, abriu example.com/pricing, fez uma captura de tela, clicou em Anual e fez outra captura."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="O painel do Afar Browser Link mostra Conectado, No grupo de guias do Claude e os grupos de guias do Claude por sessão, com opções para Acesso total ao DevTools, Modo cuidadoso e Parar o Claude neste navegador."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="No painel da extensão em uma guia que você abriu, escolha a sessão Corrigir fluxo de checkout e clique em Deixar o Claude usar esta guia."></td>
</tr>
<tr>
<td valign="top"><b>Cada etapa aparece na sessão.</b> Veja o perfil escolhido pelo Claude, as páginas, os cliques, os formulários e as capturas de tela.</td>
<td valign="top"><b>Um painel no navegador.</b> Veja o grupo de guias de cada sessão e controle o Acesso total ao DevTools e o Modo cuidadoso. Você também pode parar o Claude nesse navegador.</td>
<td valign="top"><b>Passe uma guia para o Claude.</b> Em uma guia que já está aberta, escolha a sessão e clique uma vez. A guia passa a fazer parte do grupo dessa sessão.</td>
</tr>
</table>

- **Sem precisar fazer login de novo.** Os sites em que você já fez login nesse perfil continuam conectados. A extensão não tem conta própria nem pede login.
- **O Claude escolhe o perfil e avisa qual usou.** Se você indicar um perfil ("use meu perfil Trabalho"), ele vira o padrão nesse computador.
- **Suas guias continuam suas.** O Claude usa um grupo de guias próprio e nunca move suas guias. Se você digitar em uma guia que ele está usando, ele espera até você devolver o controle.
- **Você mantém o controle.** Senhas, códigos e números de cartão ficam por sua conta. O Modo cuidadoso vem desativado e, quando ativado, pede confirmação antes de usar um site novo ou clicar em algo que envia dados, exclui conteúdo ou faz um pagamento.
- **Tudo local.** A extensão se comunica apenas com o Afar no mesmo computador. A conexão não passa por nenhum servidor ou serviço na nuvem.

Veja a configuração e todas as regras no [guia do Chrome](../pt-BR/chrome.md).

## Primeiros passos

### Instalar

Você precisa do Claude Code 2.1.287 ou mais recente (`claude --version`). O Claude Desktop já vem com uma versão mais nova.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Abra uma nova sessão do Claude Code ou digite `/reload-plugins` em uma sessão aberta. Você também pode pedir ao Claude para "instalar o plugin Afar de nk-batman21/afar". Para outros agentes e shells, veja [Configuração com um agente de IA](../pt-BR/agents.md) ou peça ao agente para ler o arquivo [llms.txt](../../llms.txt).

### Parear o celular

Digite `/afar`. Na primeira vez, o Afar pergunta como o celular deve se conectar ao computador. Pressione **Enter** para usar a [opção recomendada](#como-o-celular-se-conecta-ao-computador). Escaneie o código QR com o celular e digite no computador o código de 6 dígitos que aparece no celular.

No iPhone, abra o menu Compartilhar, toque em **Adicionar à Tela de Início** e faça o pareamento pelo app que você adicionou. As notificações do iPhone só funcionam no app da Tela de Início. Para parear um navegador no computador, use `/afar pair link` para gerar um link de uso único.

### Conectar o Chrome

Se quiser usar o Chrome, peça ao Claude para "conectar meu Chrome". Ele configura o programa auxiliar e mostra a pasta que você precisa carregar em `chrome://extensions` uma vez por perfil. Veja o [passo a passo](../pt-BR/chrome.md#configure-uma-vez-em-cada-perfil-do-chrome).

Se algo der errado, digite `/afar doctor`. O comando verifica a instalação, o programa auxiliar e o relay, e indica o que corrigir. Veja mais em [Primeiros passos](../pt-BR/getting-started.md).

## Como o celular se conecta ao computador

O celular e o computador se conectam por um relay que só vê mensagens criptografadas. Quando a rede permite, os dois estabelecem um [link direto](../pt-BR/direct-link.md) criptografado e dispensam o relay.

| Relay | Ideal para | Configuração |
| --- | --- | --- |
| **Neste computador com Tailscale Funnel** (recomendado) | Uso diário, sem servidor | Use `/afar relay` e faça login gratuito no Tailscale uma vez. O Afar faz o resto ([guia](../pt-BR/no-server.md)). |
| **Seu próprio relay na Cloudflare** | Uso sem servidor, no plano gratuito | Use `/afar relay`, escolha Cloudflare e faça login uma vez ([guia](../pt-BR/deploy.md#sua-conta-da-cloudflare-configurada-pelo-afar)). |
| **Seu próprio servidor**, privado ou público | Uma equipe ou uma máquina sempre ligada | Use `afar-core relay serve --team` com uma chave de acesso, HTTP em uma rede local ou HTTPS por trás do Caddy ([passo a passo](../pt-BR/self-hosted-relay.md)). |
| **Relay compartilhado do Afar** (experimental) | Um teste rápido | Dispensa configuração. Como todo mundo usa o mesmo relay, ele pode ficar lento ou indisponível. |

Em um relay próprio, só os seus computadores podem criar salas. O relay deste computador usa um segredo local. Na Cloudflare e no seu servidor, o acesso depende de uma chave.

Saiba mais em [Relays](../pt-BR/relays.md).

## Privacidade e segurança

- **O relay não consegue ler suas sessões.** Ele só vê endereços IP, horários, tamanhos das mensagens e qual celular se comunica com qual computador.
- **Pouca coisa fica armazenada.** Uma caixa postal criptografada guarda as mensagens enquanto o celular está offline. A maioria fica por um dia. Uma decisão pendente fica por uma semana.
- **Você aprova cada dispositivo.** Para parear, escaneie o código QR e digite o código de 6 dígitos no computador. Você pode remover o celular a qualquer momento, por qualquer um dos dois dispositivos.
- **Sem acesso às credenciais do Claude.** O Afar nunca lê, envia ou repassa seus tokens OAuth ou chaves de API. Também nunca chama um modelo por conta própria.
- **O celular só oferece o que o computador oferece.** Para aprovar uma opção que grava uma regra permanente de não perguntar de novo, mantenha a opção pressionada por um instante. Para mudar para um modo que pede menos confirmações, confirme no computador.

Leia [Privacidade e segurança](../pt-BR/privacy-security.md). Para relatar uma vulnerabilidade, siga as orientações em [SECURITY.md](../../SECURITY.md).

## Atualização

Uma vez por dia, o Afar verifica se há uma nova versão. Quando há, você recebe um aviso no computador e no app do celular. Digite `/afar update`, toque em **Atualizar** no celular ou peça ao Claude: “Atualize o Afar”. O Afar atualiza o plugin e recarrega cada sessão aberta assim que ela fica ociosa. Também atualiza o programa auxiliar, o relay que roda neste computador e a extensão do Chrome. Seus pareamentos, sessões e configurações são preservados. Saiba mais em [Atualização](../pt-BR/updating.md).

## Comandos

| Comando | O que faz |
| --- | --- |
| `/afar` | Abre o painel do Afar, com código QR e código de pareamento, dispositivos, configuração e contas |
| `/afar pair link` | Gera um link de pareamento de uso único para um navegador |
| `/afar doctor` | Verifica tudo e indica o que corrigir |
| `/afar relay` | Escolhe ou troca o relay. Use `/afar relay update` para atualizar imediatamente o relay neste computador |
| `/afar keep-on` / `keep-off` | Controla se este computador continua acessível com todas as janelas do Claude Code fechadas |
| `/afar chrome connect` | Permite que o Claude use seus perfis do Chrome |
| `/afar account` | Lista, adiciona e troca contas do Claude Code |
| `/afar hide` / `show` | Oculta uma sessão nos seus celulares ou volta a exibi-la |
| `/afar update` | Atualiza o Afar imediatamente |
| `/afar voice on` | Digitação por voz no app do celular, convertida em texto neste computador; `/afar voice off` remove |

Você raramente precisa digitar esses comandos. Pedidos como "pareie meu celular", "conecte meu Chrome" ou "deixe isso rodando enquanto estou fora" também funcionam.

## Perguntas frequentes

### Quanto custa?

É gratuito. O Afar tem licença MIT e não faz chamadas a modelos por conta própria. Um prompt enviado do celular usa o Claude do mesmo jeito que um prompt digitado no computador.

### Preciso de uma conta?

Você não precisa de uma conta do Afar nem de fazer login no celular ou na extensão do Chrome. O Claude Code continua conectado como antes, e o Claude usa seu perfil do Chrome, com as sessões já abertas nos sites que você usa. Você só precisa de uma conta no Tailscale ou na Cloudflare se escolher o relay do serviço correspondente.

### Quais versões do Claude Code são compatíveis?

O Afar funciona com a versão 2.1.287 ou mais recente, no terminal e no Claude Desktop. O controle do Chrome exige a versão 2.1.328 ou mais recente. Para mudar o modo de uma sessão do Claude Desktop pelo celular ou usar **Enviar agora**, você precisa da versão 2.1.335 ou mais recente.

### Qual é a diferença para o Remote Control?

O Remote Control do Claude Code usa a sua conta Claude e exibe as sessões em todos os dispositivos conectados a ela. O Afar pareia cada computador com os dispositivos que você aprova, dispensa login no celular e também permite controlar o Chrome nesse computador.

### E se o computador entrar em repouso?

O Claude Code também pausa. As mensagens que você enviar nesse intervalo ficam na fila, criptografadas, e chegam quando o computador sair do repouso.

### Posso deixar o computador ligado por dias e usar só o celular?

Sim. Digite `/afar keep-on` para manter o computador acessível com todas as janelas do Claude Code fechadas, mantenha o computador fora do repouso e controle as sessões pelo celular. Em um servidor, rode o Claude Code no `tmux`. Veja [Servidores via SSH](../pt-BR/server.md).

### Preciso aprender os comandos do Afar?

O Afar já vem com skills e entende pedidos como "pareie meu celular", "conecte meu Chrome" ou "estou indo para casa, deixe isso rodando". O Claude pede confirmação no computador antes de alterar uma configuração como o relay. Você só precisa fazer as etapas manuais, como escanear o código QR ou adicionar a extensão do Chrome.

### O celular recebe meu código?

O celular exibe o que a sessão mostra, incluindo respostas, etapas das ferramentas e suas saídas, diffs, imagens e os arquivos do projeto no painel de arquivos. Tudo passa por criptografia de ponta a ponta.

### O que é testado e em quais ambientes?

Os testes do plugin rodam no Claude Code 2.1.287 e 2.1.335, junto com as suítes do app no celular, do protocolo, do relay, do programa auxiliar e da extensão. O app também é testado em Chromium e WebKit sem interface gráfica, nas larguras de celular e desktop, nos nove idiomas. Sessões reais foram verificadas no Claude Code 2.1.341 no Linux, por um relay em servidor próprio. Os testes das ferramentas de sessão do Claude Desktop usam substitutos. As alterações mais recentes ainda aguardam verificação em um iPhone físico e no macOS.

Veja mais respostas em [Perguntas frequentes](../pt-BR/faq.md). Se tiver problemas, consulte [Solução de problemas](../pt-BR/troubleshooting.md) ou rode `/afar doctor`.

## Documentação

- **Guias** · [Primeiros passos](../pt-BR/getting-started.md) · [App no celular](../pt-BR/phone-app.md) · [Chrome](../pt-BR/chrome.md) · [Relays](../pt-BR/relays.md) · [Contas](../pt-BR/accounts.md) · [Servidores via SSH](../pt-BR/server.md) · [Atualização](../pt-BR/updating.md) · [Perguntas frequentes](../pt-BR/faq.md) · [Solução de problemas](../pt-BR/troubleshooting.md) · [Privacidade e segurança](../pt-BR/privacy-security.md)
- **Para desenvolvedores** · [Arquitetura](../dev/architecture.md) · [Protocolo](../dev/architecture.md#protocol) · [Testes](../dev/testing.md) · [Publicação de versões](../dev/releasing.md)
- **Documentação completa em 9 idiomas** · [docs/README.md](../pt-BR/README.md)

## Como contribuir

Relatos de bugs, correções e testes são as contribuições que mais ajudam. Para propor um recurso novo, abra uma issue primeiro. O Afar mantém um escopo enxuto de propósito. Para relatar problemas de segurança, siga o processo descrito em [SECURITY.md](../../SECURITY.md).

```sh
pnpm install
pnpm typecheck
pnpm test
```

Leia [CONTRIBUTING.md](../../CONTRIBUTING.md) e [Testes](../dev/testing.md) antes de abrir um pull request.

## Licença

[MIT](../../LICENSE). O Afar é um projeto independente, sem participação ou respaldo da Anthropic.

O autor faz dois pedidos que ficam fora das condições da licença. Consulte-o antes de usar o Afar em seu próprio produto ou serviço. Evite descompilar ou fazer engenharia reversa das versões compiladas do Afar com ferramentas de IA. O código-fonte completo está neste repositório.
