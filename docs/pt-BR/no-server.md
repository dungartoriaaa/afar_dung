# Sem servidor: o relay no seu computador

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · [简体中文](../zh-CN/no-server.md) · [日本語](../ja/no-server.md) · [한국어](../ko/no-server.md) · [Español](../es/no-server.md) · **Português (Brasil)** · [Deutsch](../de/no-server.md) · [Français](../fr/no-server.md)</sub>

A forma mais duradoura de usar o Afar é deixar que o próprio computador funcione como relay. Você não precisa de um servidor do Afar, de uma conta da Cloudflare nem de um servidor próprio, e não instala nada no celular. Basta ter uma conta gratuita do Tailscale, instalar o Tailscale no computador e reservar alguns minutos para configurar tudo uma vez. Depois, o relay inicia automaticamente sempre que você faz login.

O comando `afar-core relay serve` roda em segundo plano em `127.0.0.1:8788` e oferece a mesma API do relay compartilhado do Afar ([core/README.md](../../core/README.md#home-relay)). O [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) fornece um endereço público fixo, `https://<machine>.<tailnet>.ts.net`, com certificado válido. Assim, o app do celular consegue acessá-lo de qualquer lugar, como acessaria qualquer site https. O Afar transfere seus celulares pareados para esse endereço sem precisar escanear o código de novo. Assim como nos demais relays, as mensagens continuam criptografadas de ponta a ponta. Esta também é a opção mais rápida sem o socket do programa auxiliar: o Afar consulta o relay local em `127.0.0.1` e envia mensagens por esse mesmo endereço. O relay mantém a consulta aberta até chegar uma mensagem do celular. Não há espera por um temporizador nem ida e volta pelo Funnel.

O que você precisa ter:

- Uma [conta gratuita do Tailscale](https://login.tailscale.com/start) e o Tailscale só neste computador. O celular dispensa tanto o app do Tailscale quanto a VPN.
- O computador ligado e fora do modo de suspensão, como em qualquer opção: é nele que as sessões rodam.
- O Claude Code com o Afar ([primeiros passos](getting-started.md#1-instale-o-afar)).

Não tem o app do Tailscale? O Afar pode publicar o relay com seu próprio nó Tailscale integrado. Você faz login uma vez no navegador e não precisa instalar nada. Na ausência do app, a opção **On this computer, no server** usa esse nó. Consulte [no-server-embedded.md](../dev/no-server-embedded.md).

## Configuração manual

### 1. Instale o Tailscale com um comando

| Sistema | Comando | Como fazer login |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e` ([Tailscale no Windows](https://tailscale.com/kb/1022/install-windows)) | Clique no ícone do Tailscale na barra de tarefas, escolha **Log in** e faça login no navegador. |
| macOS | `brew install tailscale && sudo brew services start tailscale` ([instalação do Tailscale pelo Homebrew](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | Execute `sudo tailscale up --operator=$USER` e faça login no navegador que abrir. |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh` ([Tailscale no Linux](https://tailscale.com/kb/1031/install-linux)) | Execute `sudo tailscale up --operator=$USER` e faça login no navegador que abrir. |

No Mac, a [tabela de variantes do Tailscale](https://tailscale.com/kb/1065/macos-variants) só indica suporte ao Funnel no `tailscaled` de código aberto instalado pelo Homebrew. O app da App Store e a versão distribuída separadamente não constam como compatíveis. O Tailscale informa que a variante do Homebrew passou por menos testes. Se o Funnel já funciona no seu app do Tailscale, o Afar o usa como está. A opção `--operator=$USER` permite que seu usuário publique uma porta sem `sudo` ([referência da CLI](https://tailscale.com/kb/1080/cli)).

### 2. Deixe o Afar concluir a configuração

No Claude Code, digite `/afar relay` e escolha **On this computer, no server (Tailscale Funnel)**. Você também pode clicar em **Make it unlimited** na linha **Relay** do painel `/afar` (**Change** se já usa um relay próprio) ou pedir ao Claude para executar o relay nesse computador. Ainda não pareou um celular? Na primeira vez que você digita `/afar`, antes do código QR, o Afar pergunta como o celular deve acessar o computador. Escolha a mesma opção. Ela aparece como recomendada quando está disponível, e a escolha já serve de confirmação. Se usar `/afar relay`, confirme uma vez. A partir daí, o Afar:

1. Verifica se o Tailscale está conectado e lê o endereço do computador. Se o Tailscale não estiver instalado, estiver desconectado ou parado, o Afar indica o que falta: instalar, fazer login ou conectar pelo ícone do Tailscale. Assim que a conexão estiver ativa, o Afar continua sozinho.
2. Copia o programa auxiliar para uma pasta privada, inicia o relay ali e configura a inicialização automática a cada login. No Windows, usa uma tarefa agendada que roda fora do Claude Desktop e continua ativa mesmo depois que você fecha o Claude Code. No macOS, usa um LaunchAgent. No Linux, cria um serviço de usuário do systemd com *lingering* para iniciar também no boot, antes de alguém fazer login.
3. Executa `tailscale funnel --bg 8788`. A configuração continua ativa mesmo após uma reinicialização.
4. Espera o endereço público responder e transfere seus celulares. Cada um muda de relay na próxima vez que você abrir o Afar nele.

### 3. Autorize o Funnel uma vez

Na primeira configuração, o Tailscale pode fornecer um link para ativar o Funnel na sua tailnet. O Afar mostra esse link. Abra-o e confirme. É a única ação necessária no console de administração do Tailscale e também ativa os certificados HTTPS da tailnet. O Afar consulta o Funnel a cada poucos segundos e continua sozinho assim que ele estiver ativo. A emissão de um certificado novo pode levar um minuto.

Escolheu essa opção na primeira vez que abriu `/afar`? O código QR aparece assim que o relay responder. Se você configurou o relay com `/afar relay` antes do pareamento, digite `/afar` e escaneie o código QR. Nos dois casos, o celular é pareado diretamente no seu relay.

## Configuração com um agente de IA

Cole as instruções abaixo no Claude Code ou em outro agente com acesso a um shell, como o Codex ou o Cursor. Elas indicam os passos que só você pode fazer.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

Você precisa fazer login no Tailscale, autorizar o Funnel uma vez, confirmar a pergunta do Afar e escanear o código QR caso ainda não tenha pareado nenhum celular.

## Atualizações

O serviço executa, na própria pasta do relay, uma cópia do `afar-core` e, com o nó integrado, também do `afar-net`. Assim, baixar uma versão nova não interfere no programa em execução. Depois que o Afar é atualizado, a primeira sessão do Claude Code a iniciar compara cada cópia com o programa que o Afar usa agora: a versão fixada ou a indicada em `AFAR_CORE_BIN` ou `AFAR_NET_BIN`. Se houver diferença, substitui a cópia, reinicia o serviço, mantém as salas em `data` e registra na conversa **Updated the relay on this computer to afar-core &lt;version&gt;.** A linha **Relay update** de `/afar doctor` mostra a última atualização. O processo roda em segundo plano sem bloquear o turno da sessão. Recarregar o Afar a quente não dispara uma atualização.

- **Uma sessão por vez.** Se várias sessões iniciarem juntas, apenas uma assume a atualização. Ela reserva a operação no armazenamento do Afar e renova a reserva enquanto espera. Se encerrar durante a atualização, outra sessão assume depois de cinco minutos.
- **Uma tentativa por programa.** Se não for possível substituir uma cópia, a anterior volta a rodar. O Afar só tenta de novo quando o programa muda, por exemplo na próxima atualização ou ao recompilar no caminho de `AFAR_CORE_BIN`. Para refazer a configuração imediatamente, use `/afar relay`.
- **Quando houver uma pausa.** A reinicialização não interrompe nada no computador e leva poucos segundos para os celulares com o app aberto se reconectarem. O Afar espera até que nenhuma sessão esteja no turno principal (transmitindo para os celulares) e não haja decisões ou perguntas pendentes. Agentes e comandos em segundo plano não atrasam a atualização. Passados 30 minutos, basta não haver decisões nem perguntas pendentes. Os celulares com o app aberto mostram “O Afar está atualizando o relay do seu computador; volta em alguns segundos”. O Afar para o relay, copia o novo programa e o inicia. No Windows, pode ser necessário repetir a cópia por alguns segundos até que o programa antigo libere o arquivo. Se a sessão encerrar antes, outra fará a atualização mais tarde.
- **Atualização imediata pelo computador.** A linha **Relay update** de `/afar doctor` avisa quando há uma atualização pendente. Digite `/afar relay update` neste computador para instalar agora, ainda com uma sessão por vez. Um programa cuja instalação falhou será tentado novamente. O comando não pode ser executado pelo celular, por um plugin nem pelo Claude. Execute-o uma vez depois da atualização que aumentou a prioridade do relay (acima do normal no Windows, um agente de inicialização padrão no macOS), para que ele reinicie com a nova prioridade ([atualizações](updating.md#depois-desta-atualização-reinicie-o-relay-local)).
- **Verificação após uma breve pausa.** O Afar testa a porta local e o endereço público do relay. Se ele voltar em cerca de um minuto, o Afar confirma em uma linha. Caso demore mais, avisa que os celulares estão tentando se reconectar e mostra outra mensagem quando conseguem. Se o relay continuar fora do ar após quatro minutos, informa o problema e como resolvê-lo, inclusive em `/afar doctor`.
- **Programas que o Afar não verifica.** O Afar só executa sem perguntar um programa indicado em `AFAR_CORE_BIN` ou `AFAR_NET_BIN` quando ele está no caminho aceito na configuração. Recompilar nesse caminho dispensa outra confirmação, pois alterar o arquivo já exige acesso à conta. O SHA-256 de cada cópia fica registrado para consulta. Para um novo caminho, o Afar pede confirmação uma vez no computador. O celular exibe a pergunta, mas só é possível responder pelo computador. Em caso de recusa, ou no host keep-on em segundo plano onde ninguém pode responder, o relay mantém a cópia atual e `/afar doctor` explica o motivo.
- **Apenas o serviço do Afar.** A atualização só acontece se o Afar configurou o relay nesse computador e os arquivos do serviço continuam onde ele os gravou. Relays em Docker não são alterados.

## Seu próprio domínio: carregue o app pelo computador

Com o relay neste computador, o app do celular também carrega pelo seu endereço. O código QR abre `https://<machine>.<tailnet>.ts.net/`, servido pelo mesmo programa auxiliar que executa o relay. Você não depende do app hospedado pelo Afar e não precisa ativar nada.

1. Configure o relay como indicado acima, caso ainda não esteja rodando.
2. Digite `/afar` e escolha **New code** se já houver um código QR na tela. Abaixo dele, o painel mostra **The app now loads from your own address:** `<machine>.<tailnet>.ts.net`.
3. Escaneie o código com a câmera do celular e faça o pareamento normalmente. Para receber notificações no iPhone, adicione o Afar à Tela de Início a partir desse endereço: toque em **Compartilhar** e em **Adicionar à Tela de Início**.

Os celulares já pareados pelo app hospedado do Afar mudaram de relay automaticamente e continuam funcionando. Adicionar o Afar pelo seu endereço é opcional: abra o endereço no celular, adicione o app à Tela de Início e faça o pareamento com um código novo. Depois, remova a entrada antiga em **Devices** no painel `/afar`.

Solução de problemas:

- **O código QR ainda abre `afar-app.afarhq.workers.dev`.** O programa auxiliar que executa o relay é anterior a essa mudança. Abra uma nova sessão do Claude Code para o Afar atualizar o relay automaticamente (veja “Atualizações”) ou configure o relay de novo com `/afar relay`. Se você definiu `AFAR_APP_ORIGIN`, essa variável tem prioridade.
- **A página abre, mas informa que não conseguiu acessar o relay.** Verifique se o endereço responde de fora da rede: `curl https://<machine>.<tailnet>.ts.net/v1/info` deve mostrar `"app"`. Se o Funnel estiver desativado, `/afar relay` mostra o link para ativá-lo.
- **Página em branco ou aviso de certificado logo após a configuração.** Um certificado novo do Funnel pode levar um minuto. Recarregue a página.
- **Você muda de relay mais tarde.** Os celulares que instalaram o app por esse endereço continuam funcionando enquanto o computador servir a página. Quando o relay local for desativado, usarão a cópia que guardaram, sem atualizações, até o próximo pareamento pelo novo endereço.

## Limites

- **O computador precisa ficar ligado e fora do modo de suspensão.** Como em qualquer opção, um computador suspenso não executa sessões nem responde ao celular. As decisões ficam pendentes no computador até ele sair da suspensão.
- **Condições do Funnel.** O Funnel está disponível em todos os planos do Tailscale, inclusive no plano Personal gratuito, destinado a uso não comercial ([preços](https://tailscale.com/pricing)). Há limites de largura de banda que não podem ser configurados ([Funnel](https://tailscale.com/kb/1223/funnel)). O Tailscale não publica valores. O tráfego do Afar é pequeno: alguns MB de texto criptografado por hora de acompanhamento. O Funnel só funciona com TLS e nas portas 443, 8443 ou 10000.
- **Equipes.** O plano gratuito do Tailscale é para uso pessoal. Equipes e empresas precisam de um plano pago ou de outro relay, na própria conta da Cloudflare ou em um servidor ([deploy.md](deploy.md#seu-próprio-relay)).
- **O endereço é público.** O certificado do Funnel faz com que `<machine>.<tailnet>.ts.net` apareça nos registros públicos de transparência de certificados ([HTTPS no Tailscale](https://tailscale.com/kb/1153/enabling-https)). O relay só armazena texto criptografado e hashes de tokens. Apenas programas neste computador podem ler o segredo da pasta de dados e criar salas. Solicitações enviadas pelo Funnel ou outro ponto de entrada não conseguem lê-lo. Mesmo que alguém descubra o endereço, não poderá armazenar nada nele.
- **Um relay por computador.** Ele atende aos celulares desse computador. Cada outro computador seu executa o próprio relay.
- **Sem TURN.** O relay não distribui credenciais TURN. Todo o tráfego passa pelo relay, como acontece no compartilhado.

## Como desativar

Digite `/afar relay off` ou peça ao Claude para desativar o relay do Afar neste computador (a ferramenta `net_setup` com `way: "off"` pede sua confirmação). O Afar recusa a operação enquanto seus celulares usarem o relay. Caso contrário, interrompe o relay e o nó Tailscale integrado, remove a inicialização automática de ambos e desfaz apenas o mapeamento do Funnel que criou. Depois pergunta se você quer desconectar o nó integrado do Tailscale. As salas ficam em `~/.claude/afar-relay/data` até você excluir a pasta.

Mudar os celulares para outro relay (com `/afar relay` e **Go back to the shared relay**, com `/afar relay reset` ou escolhendo outro relay) desativa o antigo automaticamente. Se nenhum celular precisar receber o aviso de mudança, o desligamento é imediato. Caso contrário, o relay espera que todos abram o Afar e façam a troca, por até 7 dias. Depois desse prazo, celulares que não abriram o app precisam ser pareados de novo. `/afar relay off` não espera.

Se preferir fazer isso manualmente, primeiro mude os celulares para outro relay. Nos passos abaixo, `dir` representa a subpasta `afar-relay` na pasta de configuração do Claude Code, que é `~/.claude` a menos que você tenha definido `CLAUDE_CONFIG_DIR`.

**Windows (PowerShell).** Parar uma tarefa deixa em execução o programa que ela iniciou. Por isso, também é preciso encerrar os processos:

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** Executar apenas `launchctl bootout` deixa o arquivo do LaunchAgent no lugar e o relay volta a iniciar no próximo login:

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux (unidades de usuário do systemd):**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

A configuração do relay ativou o *lingering* (`loginctl enable-linger`), caso ainda não estivesse ativo, para que seus serviços continuassem em execução após o logout. Desative-o com `loginctl disable-linger "$USER"`, a menos que já o usasse ou outro serviço precise dele, como o keep-on do Afar (`afar-host.service`).

**Funnel com o app do Tailscale.** `tailscale serve status` mostra o mapeamento do Afar, que encaminha `https://<machine>.<tailnet>.ts.net` para `http://127.0.0.1:8788`. Remova apenas esse mapeamento, criado pelo Afar ao executar `tailscale funnel --bg 8788`:

```sh
tailscale funnel --https=443 off
```

Evite `tailscale funnel reset`: o comando também apaga todas as demais configurações do Serve e do Funnel neste computador ([CLI](https://tailscale.com/kb/1311/tailscale-funnel)). Com o nó integrado não há nada para remover: parar o nó encerra seu Funnel.

**Desconectar o nó integrado.** Este passo é opcional. Se desconectar, será preciso fazer login novamente na próxima configuração. Depois dos passos acima, execute `afar-net logout --state <dir>/net` na pasta do relay, conforme [no-server-embedded.md](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell). O comando não prossegue se o nó ainda estiver em execução.
