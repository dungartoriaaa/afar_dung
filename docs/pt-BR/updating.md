# Atualização

<sub>[English](../updating.md) · [Tiếng Việt](../vi/updating.md) · [简体中文](../zh-CN/updating.md) · [日本語](../ja/updating.md) · [한국어](../ko/updating.md) · [Español](../es/updating.md) · **Português (Brasil)** · [Deutsch](../de/updating.md) · [Français](../fr/updating.md)</sub>

## Como saber se há uma versão nova

Uma vez por dia, o Afar verifica se há uma nova versão. Quando há, você recebe um aviso no computador e no app do celular.

## Como atualizar

Escolha uma das opções:

- Digite `/afar update` no Claude Code.
- Toque em **Atualizar** no app do celular.
- Peça ao Claude: “Atualize o Afar”.

O Afar faz o seguinte:

1. Atualiza o plugin.
2. Recarrega cada sessão aberta assim que ela fica ociosa, sem interromper um turno em andamento.
3. Atualiza o programa auxiliar (`afar-core`) e, se o relay estiver rodando neste computador, também o relay.

## A extensão do Chrome

Como o Afar Browser Link é carregado no modo do desenvolvedor, o Chrome não atualiza a extensão. Após a atualização do Afar, a próxima sessão do Claude Code grava a nova versão na pasta da extensão e pede que ela se recarregue. Se o Claude avisar que a versão da extensão é antiga demais para se recarregar sozinha, abra `chrome://extensions` nesse perfil e clique uma vez na seta para recarregar o **Afar Browser Link**.

## O que a atualização preserva

Você mantém seus pareamentos, sessões e configurações. Os celulares pareados se reconectam automaticamente, sem precisar escanear outro código.

## Depois desta atualização, reinicie o relay local

Se o relay roda neste computador com Tailscale Funnel ([sem servidor](no-server.md)), digite `/afar relay update` uma vez no computador após atualizar. O relay reinicia com a nova prioridade: acima da normal no Windows e com um agente de inicialização padrão no macOS, em vez de um agente de segundo plano. Assim, a conexão com os celulares continua funcionando mesmo quando o computador está ocupado. Os celulares com o app aberto se reconectam em poucos segundos. Se a resposta indicar que o relay já usa as versões atuais dos programas, configure-o novamente pelo `/afar relay` para aplicar as novas prioridades. Só você pode executar esse comando no computador. Ele não fica disponível para o celular, para plugins ou para o Claude.

## Relay em servidor próprio

A atualização só inclui o relay que roda no mesmo computador. Se o seu relay roda em um servidor, atualize-o lá. Baixe a nova versão do `afar-core` e reinicie o serviço ([passo a passo](self-hosted-relay.md#1-baixe-o-afar-core)). Outra opção é executar novamente o script do systemd ([relay da equipe](deploy.md#relay-de-equipe-no-seu-servidor)). Ele substitui apenas o que mudou e preserva a chave e as salas.

## Se a atualização não aparecer

- Execute `/afar doctor` para conferir a versão instalada e o que precisa de atualização.
- Uma sessão que estava aberta durante a atualização pode continuar na versão antiga até ser recarregada. Digite `/reload-plugins` nela ou abra uma nova sessão.
