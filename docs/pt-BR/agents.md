# Configure o Afar com um agente de IA

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · [简体中文](../zh-CN/agents.md) · [日本語](../ja/agents.md) · [한국어](../ko/agents.md) · [Español](../es/agents.md) · **Português (Brasil)** · [Deutsch](../de/agents.md) · [Français](../fr/agents.md)</sub>

Você pode pedir a configuração do Afar em linguagem natural. O Claude Code instala o plugin e, depois de carregá-lo, usa as próprias ferramentas do Afar para configurá-lo. Codex, Cursor ou qualquer agente que execute comandos de shell também pode fazer a instalação. O agente avisa quando precisar de você para reiniciar o Claude Code, escanear o código QR com o celular, responder a uma pergunta no computador, entrar na Cloudflare ou carregar a extensão no Chrome usando o modo do desenvolvedor.

Você precisa do Claude Code 2.1.287 ou mais recente. A partir da versão 2.1.328, as ferramentas de configuração do Afar (`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect` e `afar_dashboard`) ficam disponíveis no terminal e no Claude Desktop. Nas versões anteriores, você pode fazer cada etapa digitando o comando `/afar` correspondente.

## 1. Instale o plugin

Cole este texto no Claude Code, no Codex, no Cursor ou em outro agente que possa executar comandos neste computador:

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

Se preferir executar os comandos manualmente:

**Windows (PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Se o PowerShell não reconhecer `claude`, o Claude Code pode não estar instalado para o terminal ou a pasta dele pode estar fora do PATH. Algumas instalações do Claude Desktop não incluem o comando `claude`. Nesse caso, abra uma sessão do Claude Code e digite `/plugin install afar --marketplace nk-batman21/afar`.

**macOS e Linux (terminal)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Se estiver acessando um servidor via SSH, depois da instalação abra o Claude Code dentro do `tmux` ou do `screen`. Assim, a sessão continua rodando quando você fecha a janela do SSH.

## 2. Configure o Afar

Reinicie o Claude Code no terminal ou na aba **Code** do Claude Desktop. O Afar é carregado quando a sessão inicia. Em seguida, faça o pedido ao Claude ou digite o comando.

| Tarefa | O que pedir ao Claude | Comando equivalente | O que você precisa fazer |
| --- | --- | --- | --- |
| Parear o celular | “Pareie meu celular.” O Claude chama `afar_pair_phone`, que abre o painel do Afar com um código QR. Se for o primeiro celular neste computador, você escolhe no painel como ele deve se conectar. | `/afar` | Na primeira vez, escolha a conexão. Pressione Enter para aceitar a opção de início rápido recomendada. Escaneie o código QR com a câmera do celular ou toque em **Escanear código** no app do Afar. Depois digite no painel do computador o código de 6 dígitos que aparece no celular. O Claude nunca vê o código. |
| Conferir a configuração | “O Afar está funcionando?” O Claude chama `afar_status` para consultar os celulares, a opção de manter o computador acessível, o relay, o Chrome e o que falta configurar. | `/afar status` | Nada. |
| Diagnosticar um problema | “Meu celular não recebe notificações.” O Claude chama `afar_doctor`. Cada linha indica se um componente está funcionando ou como corrigir o problema, inclusive no caso de Remote Control ou de uma sessão SSH fora do tmux. O resultado não contém segredos e pode ser colado em uma issue. | `/afar doctor` | Nada. |
| Acessar o computador com todas as sessões fechadas | “Mantenha meu computador acessível enquanto eu estiver fora.” O Claude chama `afar_keep_on`. | `/afar keep-on` | Confirme a pergunta no computador. Deixe-o ligado à tomada e sem entrar em repouso, pois o Afar não impede a suspensão. Para remover a configuração, peça “Desative isso” (`afar_keep_off` ou `/afar keep-off`). |
| Gerenciar o Afar no navegador | “Abra o painel do Afar.” O Claude chama `afar_dashboard`. | `/afar dashboard` | O navegador padrão abre uma página local, disponível apenas em 127.0.0.1, com um link de uso único válido por um minuto. Você confirma cada alteração na página, inclusive o pareamento de celulares. Nela, pode configurar um relay com os mesmos passos do painel, incluindo o link e o código QR de login no Tailscale, mover uma sessão de outra conta, ver a opção de DevTools de cada perfil do Chrome e consultar as mensagens recentes do Afar nesta sessão. O painel encerra quando você digita `/afar dashboard stop`, fecha a página ou passa 15 minutos sem usá-lo. O Claude recebe apenas a indicação de que a página foi aberta (**opened**). As ferramentas de navegador dele recusam acesso ao painel. |
| Deixar o Claude usar seu Chrome | “Conecte meu Chrome.” O Claude chama `browser_connect`. | `/afar chrome connect` | Seu pedido já autoriza a conexão. Adicione a extensão Afar Browser Link ao perfil escolhido: abra `chrome://extensions`, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha a pasta indicada pelo Afar. |
| Configurar um relay próprio | “Configure meu próprio relay do Afar.” | `/afar relay` | Para um relay na Cloudflare, faça login pelo navegador. Para um relay em servidor próprio, execute o comando indicado nesse servidor. Veja [Relays](relays.md) e [Implantação do seu relay](deploy.md#seu-próprio-relay). |
| Usar o Afar sem servidor próprio | Siga o [guia sem servidor](no-server.md). O relay roda neste computador, publicado com o Tailscale Funnel. | | |
| Dispensar o servidor e o app do Tailscale | “Quero usar o Afar sem nenhum servidor.” O Claude chama `net_setup`. O relay roda no próprio computador, e o nó Tailscale integrado ao Afar o publica. A ferramenta `net_status` acompanha o progresso. | `/afar relay` e depois **On this computer, no server** | Confirme a pergunta e faça login uma vez no Tailscale pelo navegador. O painel mostra um link e um código QR para a página. Se o Tailscale pedir, autorize HTTPS e Funnel. Veja os [detalhes da integração](../dev/no-server-embedded.md). |

Exemplos de pedidos para colar no Claude Code depois de reiniciá-lo:

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## Quando as ferramentas pedem confirmação

- `afar_keep_on` e `afar_keep_off` pedem confirmação no próprio Claude Code, no computador, antes de adicionar ou remover qualquer item. O celular não pode responder a essas perguntas. Já `browser_connect` dispensa confirmação: o Claude chama a ferramenta quando o pedido precisa do Chrome. Antes da execução, a ferramenta confere o SHA-256 do programa auxiliar com o valor esperado. `afar_status` e `afar_doctor` apenas consultam informações.
- Depois de conectar o Chrome, o Claude usa `browser_act` para executar uma ação na página e `browser_fill` para preencher vários campos de texto de uma vez, sem enviar o formulário. As instruções orientam o Claude a nunca preencher campos de senha, código de uso único ou número de cartão. No Modo cuidadoso, o próprio Afar bloqueia esses campos. A ferramenta `browser_upload` anexa um arquivo do computador ao campo de upload de uma página e nunca envia arquivos secretos, como arquivos `.env` ou chaves. Com `browser_batch`, o Claude executa até 10 etapas de `browser_act` em sequência. A sequência para na primeira falha ou depois de uma etapa que exigiu sua decisão.
- Por padrão, o Afar não acrescenta perguntas. O Claude decide e confirma com você no chat antes de uma ação irreversível que você não pediu, como enviar, pagar ou excluir algo. Com o [Modo cuidadoso do Chrome](chrome.md) ativo no perfil, o Afar pede sua confirmação no computador ou no celular pareado antes de abrir um site novo ou de clicar em algo que pareça comprar, pagar, enviar, publicar, excluir, enviar um formulário ou alterar uma conta. Ele também identifica o arquivo e pede confirmação antes de um upload. Se a página tentar concluir o envio de um formulário ou iniciar um pagamento, upload ou download, o Afar pergunta novamente. O Claude não repete no chat a pergunta daquela etapa e, se você recusar, não tenta outro caminho.
- O pareamento sempre exige o seu celular. O resultado que o Claude vê diz apenas se o código QR está na tela, sem revelar o link contido nele nem o código.
- As permissões do Claude Code continuam valendo. Uma regra de negação para `mcp__afar__afar_keep_on`, por exemplo, bloqueia essa ferramenta.
- Se não houver ninguém para responder, como ao usar `claude -p` ou um app que controla o Claude Code pelo SDK, as ferramentas que exigem sua participação recusam a ação e indicam qual comando digitar. `afar_status` e `afar_doctor` continuam respondendo.

## Agentes que não carregam o Afar

Codex, Cursor e outros agentes com acesso ao shell podem fazer a instalação acima e conferi-la com `claude plugin list`. As ferramentas do Afar só ficam disponíveis dentro de uma sessão do Claude Code. Para continuar, abra o Claude Code no computador, em um terminal ou no Claude Desktop, e faça o pedido ali ou digite os comandos da tabela. Executar `claude -p "pair my phone"` não pareia nenhum dispositivo, pois não há ninguém nessa sessão para escanear o código.
