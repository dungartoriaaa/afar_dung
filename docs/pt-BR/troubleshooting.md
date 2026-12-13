# Solução de problemas

<sub>[English](../troubleshooting.md) · [Tiếng Việt](../vi/troubleshooting.md) · [简体中文](../zh-CN/troubleshooting.md) · [日本語](../ja/troubleshooting.md) · [한국어](../ko/troubleshooting.md) · [Español](../es/troubleshooting.md) · **Português (Brasil)** · [Deutsch](../de/troubleshooting.md) · [Français](../fr/troubleshooting.md)</sub>

Comece digitando `/afar doctor` no Claude Code. Ele verifica o plugin, o programa auxiliar e o relay e indica como corrigir os problemas que encontrar.

## Instalação e pareamento

| Problema | Como resolver |
| --- | --- |
| `Unknown command: /afar` | A sessão já estava aberta quando o Afar foi instalado. Digite `/reload-plugins` ou abra uma nova sessão. Se o comando ainda não aparecer, execute `claude plugin list` e procure `afar@afar` na lista. |
| O Afar diz que a versão do Claude Code é antiga demais | Atualize o Claude Code (`claude update`) para a versão 2.1.287 ou mais recente. O controle do Chrome exige a versão 2.1.328 ou mais recente. |
| A câmera do celular não abre o código QR | Abra o Afar no celular e toque em **Escanear código** ou use `/afar pair link` e abra o link. |
| O código de 6 dígitos foi recusado | Três códigos incorretos, uma segunda leitura do código QR ou 3 minutos encerram a tentativa. Digite `/afar` para gerar outro código QR. |
| O app do iPhone pede outro pareamento depois de ser adicionado à Tela de Início | O app da Tela de Início guarda um pareamento próprio. Abra-o pela Tela de Início e faça o pareamento mais uma vez. |

## Conexão

| Problema | Como resolver |
| --- | --- |
| O celular diz que o computador está offline | O Claude Code precisa estar aberto no computador, em um terminal ou no Claude Desktop. Para manter o acesso com todas as janelas fechadas, use `/afar keep-on`. |
| O computador entrou em repouso | O Claude Code também pausa. As mensagens que você envia ficam guardadas com criptografia e chegam quando o computador volta. |
| O texto ao vivo para de chegar, mas os pedidos de decisão continuam aparecendo | A cota de hoje do seu computador acabou no relay compartilhado do Afar, uma opção experimental para testes rápidos. Use `/afar relay` para mudar para [um relay próprio](relays.md). |
| **Não está mais pareado** | O dispositivo foi removido no computador ou o pareamento foi redefinido. Toque em **Parear de novo** e escaneie outro código. |
| Uma sessão do Claude Desktop não responde | Deixe o Claude Desktop aberto. Uma sessão em repouso deve voltar quando você envia uma mensagem. Se isso não acontecer, atualize o Claude Desktop. |
| O celular continua usando o relay e nunca mostra **Direto** | A rede não permite conexão direta. Tudo continua funcionando pelo relay. Veja [Link direto](direct-link.md). |
| O status mostra **Conexão lenta** | O computador demora mais de 3 segundos para responder. Se houver [vários relays](relays.md#vários-relays-ao-mesmo-tempo), o celular troca de rota automaticamente para usar uma mais rápida. Se o relay roda neste computador, execute `/afar relay update` uma vez após atualizar para aplicar a prioridade mais alta. |

## Notificações

| Problema | Como resolver |
| --- | --- |
| Nenhuma notificação chega | O app precisa estar em HTTPS. Um relay com HTTP simples não pode enviar notificações. |
| As notificações não chegam ao iPhone | Use o app da Tela de Início no iOS 16.4 ou mais recente e permita as notificações nas configurações do Afar. As guias do Safari não recebem notificações. |
| As notificações não chegam enquanto uso o computador | Esse é o comportamento esperado. O Afar não notifica o celular enquanto você está usando o computador. |

## Relays

| Problema | Como resolver |
| --- | --- |
| `No Afar relay answers at ...` | O computador não consegue acessar esse endereço. Teste com `curl <address>/v1/info`. |
| O relay pede a chave de novo | Ele recusou a chave que o Afar guardou. Digite a chave atual quando o Afar pedir ou execute `/afar relay use <url>` novamente. |
| O Tailscale Funnel não inicia | Faça login no Tailscale e permita HTTPS e Funnel na sua tailnet quando o site pedir. Veja [Relay sem servidor](no-server.md). |
| Meu relay não funciona | Veja a seção [Solução de problemas do relay em servidor próprio](self-hosted-relay.md#solução-de-problemas). |

## Chrome

| Problema | Como resolver |
| --- | --- |
| O painel da extensão mostra **Desconectado** | Execute `/afar chrome connect` outra vez e confira se você carregou a extensão da pasta indicada pelo comando. |
| O Claude usa o perfil errado | Diga qual perfil quer usar, por exemplo, “Use meu perfil Trabalho”. O Claude muda de perfil e passa a usá-lo como padrão nesse computador. |

## Se o problema persistir

Abra uma [issue](https://github.com/nk-batman21/afar/issues) com a saída de `/afar doctor`, seu sistema operacional, a saída de `claude --version` e onde você usa o Claude Code (terminal ou Claude Desktop). Antes de enviar, remova as informações privadas. Para problemas de segurança, siga o procedimento de [SECURITY.md](../../SECURITY.md) em vez de abrir uma issue.
