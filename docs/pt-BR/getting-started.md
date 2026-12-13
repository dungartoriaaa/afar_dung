# Primeiros passos

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · [日本語](../ja/getting-started.md) · [한국어](../ko/getting-started.md) · [Español](../es/getting-started.md) · **Português (Brasil)** · [Deutsch](../de/getting-started.md) · [Français](../fr/getting-started.md)</sub>

Com o Afar, você acompanha e controla as sessões do Claude Code no seu computador usando um celular, tablet ou navegador de desktop. Em poucos minutos, você instala o plugin e pareia o primeiro celular.

## O que você precisa

- Claude Code 2.1.287 ou mais recente, no terminal ou no Claude Desktop. Confira com `claude --version`. O Claude Desktop já inclui uma versão mais recente.
- Windows, macOS ou Linux.
- Um celular ou navegador que possa escanear um código QR ou abrir um link.

## 1. Instale o Afar

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Nas sessões que já estavam abertas, digite `/reload-plugins` para carregar o Afar ou abra uma nova sessão.

Você também pode pedir ao Claude: “Instale o plugin Afar de nk-batman21/afar”. Para usar Codex, Cursor ou apenas o shell, veja [Configuração com um agente de IA](agents.md).

## 2. Escolha como o celular se conecta a este computador

Digite `/afar`. Na primeira vez, o painel pergunta como o celular deve se conectar ao computador. A primeira opção é a recomendada. Pressione **Enter** para aceitá-la.

| Opção no painel | O que acontece |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | É a opção recomendada quando disponível. Se o Tailscale pedir, faça login uma vez. O Afar cuida do restante. Veja o [guia](no-server.md). |
| **Your own free Cloudflare relay (about 2 minutes)** | Faça login na Cloudflare pelo navegador. O Afar implanta um relay na sua conta com uma chave de acesso para que só os seus computadores possam usá-lo. É a opção recomendada se o Tailscale ainda não estiver configurado neste computador. |
| **Your own server (an https address)** | Digite o endereço e a chave de acesso do seu relay. Veja [Relay em servidor próprio](self-hosted-relay.md). |
| **Afar's shared relay (experimental)** | Para fazer um teste rápido. Funciona na hora e dispensa configuração. Como todo mundo usa o mesmo relay, ele pode ficar lento ou indisponível. |

Para mudar de opção depois, use `/afar relay`. Os celulares pareados acompanham a mudança automaticamente. Veja [Relays](relays.md).

## 3. Pareie o celular

1. Escaneie o código QR do painel com a câmera do celular. Se o Afar já estiver aberto no celular, toque em **Escanear código**.
2. Digite no painel do computador o código de 6 dígitos que aparece no celular.
3. No celular, escolha se quer ativar o bloqueio do app e as notificações. Em seguida, o app mostra as sessões do computador.

O pareamento continua valendo mesmo depois de reiniciar os dispositivos ou atualizar o Afar.

### No iPhone

No Safari, toque em **Compartilhar** e em **Adicionar à Tela de Início**. Abra o Afar pela Tela de Início e faça o pareamento mais uma vez, pois esse app guarda seu próprio pareamento. No iPhone, as notificações exigem o app da Tela de Início e o iOS 16.4 ou mais recente.

### No navegador do computador

Digite `/afar pair link`. O Afar gera um link de uso único. O primeiro navegador que abrir o link em até 10 minutos será pareado, sem precisar digitar código. Em telas largas, as sessões ficam na barra lateral e os arquivos têm um painel próprio. Veja [como o app aparece no computador](phone-app.md#no-navegador-do-computador).

## 4. Experimente

- Inicie uma tarefa no Claude Code e acompanhe pelo celular.
- Peça ao Claude para executar um comando e aprove a execução pelo celular.
- Inicie uma sessão pela tela inicial do app.
- Bloqueie a tela do computador e continue pelo celular.

Se você usa o Claude Desktop, deixe o app aberto. Para reativar uma sessão em repouso, envie uma mensagem pelo celular.

## Mantenha o computador acessível

O celular consegue acessar o computador enquanto o Claude Code estiver aberto nele. Para manter o acesso mesmo com todas as janelas do Claude Code fechadas, escolha **Turn on** quando o Afar perguntar depois do pareamento ou digite `/afar keep-on` mais tarde. O comando adiciona um item de início de sessão para o seu usuário, sem exigir privilégios de administrador. Quando você faz login, ele abre o Claude Code em segundo plano, sem iniciar turnos nem chamar modelos. Para remover esse item, use `/afar keep-off`. Se o computador entrar em repouso, o Claude Code também pausa.

## Se algo não funcionar

Digite `/afar doctor`. Ele verifica o plugin, o programa auxiliar e o relay e indica como corrigir os problemas que encontrar. Veja também [Solução de problemas](troubleshooting.md).

## Desinstalação

1. Se você ativou `/afar keep-on`, digite `/afar keep-off` primeiro.
2. Execute `claude plugin uninstall afar@afar` e depois `claude plugin marketplace remove afar`.
3. Para apagar os pareamentos e as configurações, exclua a pasta de dados do Afar, `~/.claude/plugins/data/afar-afar`.
