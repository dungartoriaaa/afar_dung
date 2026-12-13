# Várias contas do Claude Code

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · **Português (Brasil)** · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

Você pode manter mais de uma conta do Claude Code no mesmo computador, por exemplo, uma de trabalho e outra pessoal, e abrir sessões em qualquer uma delas. Cada conta tem sua própria pasta de perfil, com login e configurações separados.

## Comandos

| Digite no Claude Code | O que acontece |
| --- | --- |
| `/afar account` | Lista as contas com nome, e-mail e organização e indica qual está em uso |
| `/afar account add Personal` | Adiciona uma conta e abre um terminal no novo perfil para você fazer login com `/login` |
| `/afar account Personal` | Abre outro terminal neste projeto com a conta escolhida. A sessão atual continua rodando |
| `/afar sessions` | Lista as conversas das outras contas que você pode retomar na conta atual |

O painel `/afar` tem uma aba de contas. Você também pode pedir ao Claude: “Abra este projeto com a minha conta pessoal”.

## Passe uma sessão para outra conta

Digite `/afar sessions` para ver as conversas das suas outras contas. Escolha uma conversa e uma das opções:

- **Copy** cria uma cópia e mantém a conversa original onde está.
- **Move** remove a conversa original depois de verificar a cópia e guarda um backup.

Se você tentar mover uma conversa para fora da conta de uma organização, o Afar pede confirmação. Depois, a conversa continua na conta em uso.

No celular, toque em **Continuar em outra conta** nas opções da sessão. O computador abre um novo terminal na pasta do projeto e retoma a conversa ali.

## Como o Afar lida com suas credenciais

O Afar nunca lê, copia nem envia suas credenciais do Claude. Você entra em cada conta pelo `/login` do próprio Claude Code, na pasta de perfil daquela conta. Veja [Privacidade e segurança](privacy-security.md).

Para desenvolvedores: [Ambientes e contas](../dev/environments.md).
