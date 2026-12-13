# Documentação do Afar

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · [简体中文](../zh-CN/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · **Português (Brasil)** · [Deutsch](../de/README.md) · [Français](../fr/README.md)</sub>

Comece por [Primeiros passos](getting-started.md). Consulte os outros guias conforme precisar.

## Guias

| Guia | O que você encontra |
| --- | --- |
| [Primeiros passos](getting-started.md) | Como instalar o Afar, parear o primeiro celular ou navegador e desinstalar o plugin |
| [O app no celular](phone-app.md) | Um tour pelas telas de sessões, aprovações, mensagens e arquivos, como iniciar sessões e como usar o app no computador |
| [Relays](relays.md) | Como escolher a conexão entre o celular e o computador, trocar de relay e entender os limites |
| [Relay neste computador com Tailscale Funnel](no-server.md) | Como usar o relay recomendado sem precisar de um servidor |
| [Relay em servidor próprio](self-hosted-relay.md) | Como rodar `afar-core relay serve` no seu servidor Linux, passo a passo |
| [Seu relay na Cloudflare ou no Docker](deploy.md#seu-próprio-relay) | Como implantar um relay na sua conta da Cloudflare ou rodar a imagem Docker |
| [Na rede da empresa](private-network.md) | Como usar um relay em um endereço privado com HTTP simples |
| [Link direto](direct-link.md) | Quando o celular se conecta sem passar pelo relay e como desativar o link direto |
| [Chrome](chrome.md) | Como deixar o Claude usar seus perfis do Chrome |
| [Contas](accounts.md) | Como usar várias contas do Claude Code e passar uma sessão de uma para outra |
| [Servidores via SSH](server.md) | Como rodar o Claude Code em um servidor Linux sem interface gráfica e acessá-lo pelo celular ou navegador |
| [Configuração com um agente de IA](agents.md) | Como pedir ao Claude, ao Codex ou a outro agente para instalar e configurar o Afar |
| [Atualização](updating.md) | Como obter novas versões e o que é preservado |
| [Perguntas frequentes](faq.md) | Como aprovar pedidos e receber notificações no celular, manter sessões em execução, escolher perfis do Chrome e usar várias contas |
| [Solução de problemas](troubleshooting.md) | Como resolver os problemas mais comuns |
| [Privacidade e segurança](privacy-security.md) | O que é criptografado, o que o relay vê e o que um celular pareado pode fazer |

Políticas do projeto: [como relatar uma vulnerabilidade](../../SECURITY.md) e [política de privacidade](../../PRIVACY.md).

## Para desenvolvedores

As páginas de documentação técnica em `docs/dev/` estão em inglês.

| Página | Conteúdo |
| --- | --- |
| [Visão geral para desenvolvedores](../dev/README.md) | Como o repositório está organizado e por onde começar |
| [Arquitetura](../dev/architecture.md) | O mod, o programa auxiliar, o relay, o app no celular, a transmissão em tempo real e o modelo de ameaças |
| [Protocolo](../dev/architecture.md#protocol) | Salas, caixas postais, envelopes e tipos de mensagem. O código fica em [`packages/protocol`](../../packages/protocol/README.md) |
| [Conexão por vários relays](../dev/relay-paths.md) | Como acessar um mesmo computador por mais de um relay |
| [Conexão com o Chrome](../dev/chrome-link.md) | Protocolo de comunicação entre o programa auxiliar e a extensão do navegador |
| [Ambientes e contas](../dev/environments.md) | Vários ambientes e contas do Claude Code em um computador |
| [Testes](../dev/testing.md) | Suítes de testes e como executá-las |
| [Publicação de versões](../dev/releasing.md) | Versões, distribuição do programa auxiliar, extensão e implantação |
| [Implantação do relay compartilhado e do app](deploy.md#o-relay-compartilhado-e-o-app-do-celular-manutenção) | Passos para quem mantém o relay hospedado e o app do celular |
