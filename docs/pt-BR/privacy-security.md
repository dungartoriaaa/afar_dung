# Privacidade e segurança

<sub>[English](../privacy-security.md) · [Tiếng Việt](../vi/privacy-security.md) · [简体中文](../zh-CN/privacy-security.md) · [日本語](../ja/privacy-security.md) · [한국어](../ko/privacy-security.md) · [Español](../es/privacy-security.md) · **Português (Brasil)** · [Deutsch](../de/privacy-security.md) · [Français](../fr/privacy-security.md)</sub>

No Afar, o relay não consegue ler as sessões que passam por ele. No celular, você tem as mesmas restrições que teria no teclado do computador. Suas credenciais do Claude ficam no Claude Code.

## Criptografia de ponta a ponta

Cada mensagem entre o computador e um dispositivo pareado é criptografada antes de sair de uma ponta e só é descriptografada na outra. O relay nunca vê prompts, respostas do Claude, nomes de arquivos, títulos de sessões nem imagens. Quando você usa o relay compartilhado do Afar, os arquivos estáticos do app do celular vêm de outro endereço. Assim, o relay compartilhado não pode enviar código para o seu celular. Se você usa um relay próprio, ele também serve o app incluído na versão do Afar usada na configuração.

## O que o relay vê

- Endereços IP, horários e tamanhos das mensagens.
- Qual dispositivo fala com qual computador.
- Mensagens criptografadas que aguardam um dispositivo offline. Elas ficam guardadas até a leitura, por no máximo um dia na maioria dos casos ou uma semana para uma decisão pendente. Há um limite de armazenamento por computador.

O relay nunca vê as chaves nem o texto em claro. Se quiser ter controle também sobre o relay, você pode [usar um relay próprio](relays.md).

## Você confirma o pareamento

Escanear o código QR inicia uma troca de chaves. O celular mostra um código de 6 dígitos calculado a partir dessa troca. Ao digitar o código no computador, você confirma o pareamento: um dispositivo que interceptasse a troca mostraria um código diferente. A tentativa termina depois de três códigos incorretos, de uma segunda leitura do código QR ou de 3 minutos. O link de pareamento gerado por `/afar pair link` só funciona uma vez, em até 10 minutos.

## O que um dispositivo pareado pode fazer

- Você pode fazer o que faria pelo teclado naquela sessão, dentro das permissões atuais: ler a conversa, enviar prompts e arquivos, responder a pedidos de aprovação e perguntas e mudar o modelo ou o nível de esforço.
- **Aprovações.** O celular mostra as mesmas opções que o Claude Code oferece para aquele pedido. Quando o Claude Code sugere que não pergunte de novo, o celular mostra o texto original da opção e aplica exatamente a regra sugerida. Se a regra ficar gravada nas configurações do Claude Code, você precisa manter a opção pressionada por um instante para confirmá-la.
- **Modos de permissão.** O celular oferece apenas os modos disponíveis no computador. No Claude Desktop, a mudança para um modo que pede menos confirmações precisa de aprovação no computador. Em uma sessão de terminal, o celular só consegue ativar o modo **Planejar**. Ao criar uma sessão, os modos que o computador não consegue iniciar pelo celular aparecem desativados, com o motivo.
- Fora dessas opções, o dispositivo não pode alterar as configurações, regras de permissão, plugins ou servidores MCP do Claude Code.

## Uma falha nunca aprova um pedido

Se houver erro, se o tempo de espera acabar ou se a conexão cair, a pergunta do Claude Code permanece no computador. A decisão pode demorar, mas a falha nunca concede permissão.

## Suas credenciais do Claude

O Afar nunca lê, envia nem repassa seus tokens OAuth ou chaves de API. Também nunca chama um modelo por conta própria. O Claude Code executa o prompt que você envia pelo celular como se você o tivesse digitado no computador.

## Notificações

O computador envia notificações diretamente ao serviço de push do navegador, sem passar pelo relay. A tela de bloqueio mostra texto genérico, a menos que você ative os detalhes.

## Se perder o celular

Ative o bloqueio do app para que o Afar peça Face ID, impressão digital ou código de acesso depois de 5 minutos sem uso. Você pode remover o celular a qualquer momento pelo painel `/afar` no computador. O Afar remove automaticamente qualquer dispositivo que passe 30 dias sem uso.

## O que o Afar baixa

Ao instalar o plugin, o Claude Code baixa este repositório do GitHub, como qualquer plugin, e nada de outro lugar. O `hooks/register.js` é gerado a partir de `plugin/src`, e a CI falha quando os dois diferem. Depois disso, o Afar só baixa o que está abaixo, cada item numa versão fixa:

| O quê | Quando | Como é verificado |
| --- | --- | --- |
| afar-core, o programa auxiliar do Chrome e do relay neste computador | Na primeira vez que o Afar precisa dele | Do release `core-v0.1.0` deste repositório. O SHA-256 de cada build fica fixado no plugin (`plugin/src/browser/core-release.ts`) e é verificado antes da primeira execução e a cada início; um arquivo que não confere nunca é executado |
| afar-net, o nó do Tailscale embutido no Afar | Só quando você o escolhe para um relay sem servidor | O mesmo release, com SHA-256 fixado próprio |
| Wrangler 4.164.0 | Só quando você publica seu próprio relay na Cloudflare | Exatamente essa versão, via `npx --ignore-scripts`, então nenhum script de instalação de pacote roda |

Uma vez por dia, e quando você abre `/afar`, ele também lê no GitHub o número da versão mais recente neste repositório, para avisar quando houver atualização. O pedido não leva nada sobre você nem sobre suas sessões.

O Afar nunca instala Tailscale, Node ou Claude Code por conta própria. Quando falta algum, ele mostra o comando de instalação oficial do fornecedor, como o script do Tailscale no Linux, para você decidir se roda.

## Saiba mais

- [SECURITY.md](../../SECURITY.md): o que cada componente vê e como relatar uma vulnerabilidade em particular.
- [PRIVACY.md](../../PRIVACY.md): política de privacidade, incluindo a extensão do Chrome e o programa auxiliar.
- [Arquitetura: modelo de ameaças](../dev/architecture.md#threat-model).
