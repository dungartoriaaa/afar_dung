# Várias contas do Claude Code

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · **Português (Brasil)** · [Deutsch](../de/accounts.md) · [Français](../fr/accounts.md)</sub>

Você pode manter mais de uma conta do Claude Code no mesmo computador, por exemplo, uma de trabalho e outra pessoal, e abrir sessões em qualquer uma delas. Cada conta tem sua própria pasta de perfil, com login e configurações separados.

## Comandos

| Digite no Claude Code | O que acontece |
| --- | --- |
| `/afar account` | Lista as contas com nome, e-mail e organização e indica qual está em uso |
| `/afar account add Personal` | Adiciona uma conta e abre um terminal no novo perfil para você fazer login com `/login` |
| `/afar account Personal` | Leva esta conversa para essa conta: ela continua em outro terminal deste projeto, e esta sessão termina quando a outra já está rodando. Uma conta ainda sem login abre antes um terminal para `/login` |
| `/afar sessions` | Lista as conversas das outras contas que você pode retomar na conta atual |

O painel `/afar` tem uma aba de contas. Você também pode pedir ao Claude: “Abra este projeto com a minha conta pessoal”.

## Passe uma sessão para outra conta

Digite `/afar sessions` para ver as conversas das suas outras contas. Escolha uma conversa e uma das opções:

- **Copy** cria uma cópia e mantém a conversa original onde está.
- **Move** remove a conversa original depois de verificar a cópia e guarda um backup.

Se você tentar mover uma conversa para fora da conta de uma organização, o Afar pede confirmação. Depois, a conversa continua na conta em uso.

No celular, toque em **Continuar em outra conta** nas opções da sessão. O computador abre um novo terminal na pasta do projeto e retoma a conversa ali.

## Claude Desktop

O Claude Desktop guarda um login por vez, na pasta de dados dele. Em uma sessão do Claude Desktop, a aba de contas lista as contas do próprio Claude Desktop:

- **Switch**: o Claude Desktop fecha e abre de novo na outra conta, e esta conversa reabre lá.
- **Add account**: o Claude Desktop abre de novo sem login, para você entrar na conta nova. A conta que você usava é mantida.

O Afar guarda a pasta de dados da conta atual com o nome dela e coloca a pasta da outra conta no lugar. Nada é apagado, e o Afar nunca abre o login que fica dentro dessas pastas. Pastas já guardadas ao lado da pasta do Claude Desktop, por um script seu por exemplo, também aparecem na lista.

Uma janela pequena mostra cada passo. Ela espera você sair do Claude Desktop (no Windows, clique com o botão direito no ícone do Claude ao lado do relógio e escolha Quit; no macOS, o Afar pede para ele sair), renomeia as duas pastas e abre o Claude Desktop de novo. Depois, pressione Enter nessa janela para voltar à conta anterior.

A conversa reabre sozinha quando o Claude Code em um terminal está com login em uma conta Claude. Se não estiver, inicie uma sessão no Claude Desktop, digite `/resume` e escolha a conversa. Se essa conta já usou o Code no Claude Desktop, a conversa também aparece na barra lateral dela.

No Linux, o Claude Desktop pode guardar o login no chaveiro do sistema (GNOME Keyring ou KDE Wallet) em vez da pasta. Nesse caso a troca pode deixar o Claude Desktop na mesma conta.

## Como o Afar lida com suas credenciais

O Afar nunca lê, copia nem envia suas credenciais do Claude. Você entra em cada conta pelo `/login` do próprio Claude Code, na pasta de perfil daquela conta. Veja [Privacidade e segurança](privacy-security.md).

Para desenvolvedores: [Ambientes e contas](../dev/environments.md).
