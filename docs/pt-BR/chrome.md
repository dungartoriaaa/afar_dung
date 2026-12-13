# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · [简体中文](../zh-CN/chrome.md) · [日本語](../ja/chrome.md) · [한국어](../ko/chrome.md) · [Español](../es/chrome.md) · **Português (Brasil)** · [Deutsch](../de/chrome.md) · [Français](../fr/chrome.md)</sub>

O Claude Code pode usar o Chrome no seu computador com o perfil que você escolher. Ele acessa os sites nos quais você já está conectado nesse perfil. Peça a ele para ler uma guia aberta, percorrer as etapas de um site, preencher um formulário, fazer capturas de tela ou verificar erros do console e requisições de rede. Você pode fazer o pedido pelo computador ou pelo celular. Cada etapa e suas capturas de tela aparecem na sessão.

Esse recurso exige o Claude Code 2.1.328 ou mais recente, no terminal ou no Claude Desktop.

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="À esquerda, o Chrome mostra as duas guias do Claude no grupo azul Verificar preços, com a página de preços aberta. O painel do Afar Browser Link indica Conectado. À direita, a mesma sessão no Afar mostra o perfil escolhido, a página aberta, o clique na opção de preço anual e duas capturas de tela.">
</picture>

## O que aparece na tela

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="No celular, a sessão mostra que o Claude escolheu o perfil Trabalho, abriu example.com/pricing, fez uma captura de tela, clicou na opção de preço anual e fez outra captura."></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="O painel do Afar Browser Link indica Conectado e mostra que a guia atual está no grupo de guias do Claude. Abaixo vêm os grupos por sessão, as opções Acesso total ao DevTools e Modo cuidadoso e o botão Parar o Claude neste navegador."></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="No painel de uma guia que você abriu, selecione a sessão Corrigir fluxo de checkout e clique em Deixar o Claude usar esta guia."></td>
</tr>
<tr>
<td valign="top"><b>Cada etapa da sessão.</b> Tanto no computador quanto no celular, você vê o perfil escolhido pelo Claude, as páginas, os cliques, os formulários e as capturas de tela.</td>
<td valign="top"><b>Painel da extensão.</b> Consulte o grupo de guias de cada sessão, ajuste o acesso ao DevTools e o Modo cuidadoso ou interrompa o Claude neste navegador com um clique.</td>
<td valign="top"><b>Compartilhe uma guia.</b> Na guia que você já está usando, escolha a sessão e clique para compartilhar. A guia passa a fazer parte do grupo daquela sessão.</td>
</tr>
</table>

## Configure uma vez em cada perfil do Chrome

1. Peça ao Claude “Conecte meu Chrome” ou digite `/afar chrome connect`. O pedido já autoriza a conexão e dispensa uma confirmação adicional. O Afar baixa o programa auxiliar, confere o SHA-256 com o valor esperado e informa a pasta da extensão Afar Browser Link:
   - Windows: `%LOCALAPPDATA%\Afar\extension`
   - macOS: `~/Library/Application Support/Afar/extension`
   - Linux: `~/.local/state/afar/extension`
2. No perfil do Chrome que o Claude deve usar, abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta indicada.
4. Experimente pedir: “Abra example.com e leia o título da página” ou “Por que minha guia em localhost:3000 está em branco?”.

## Quando o Afar é atualizado

O Chrome não atualiza extensões carregadas no modo do desenvolvedor, então o Afar cuida disso. Após a atualização do Afar, a próxima sessão do Claude Code grava a nova versão na pasta da extensão e pede que ela se recarregue. Você não precisa fazer nada. Se o Claude avisar que a versão da extensão é antiga demais para se recarregar sozinha, abra `chrome://extensions` nesse perfil e clique uma vez na seta para recarregar o **Afar Browser Link**.

## Qual perfil o Claude usa

O Claude escolhe sem precisar perguntar. Se você indicar um perfil (“Use meu perfil Trabalho”), ele usa esse. Caso contrário, dá preferência ao perfil padrão salvo no computador. Se não houver um padrão, tenta usar o último perfil conectado em que você acessou uma guia. Se não encontrar nenhum assim, usa o que se conectou mais recentemente. Quando há vários perfis conectados, o Claude diz qual usou e como trocar. O perfil que você indica passa a ser o padrão para as próximas sessões nesse computador. Uma sessão tem acesso às guias de todos os perfis conectados. Assim, o Claude pode ler uma página em um perfil e preencher um formulário em outro.

## O que você controla

- **Por padrão, o Claude decide.** O Afar não acrescenta perguntas. Antes de uma ação irreversível que você não pediu, como enviar, pagar ou excluir algo, o Claude confirma com você.
- **Modo cuidadoso.** É opcional e começa desativado em cada perfil. Para ativá-lo, use `/afar chrome careful on`, o painel do Afar no computador ou o painel da extensão. A opção só pode ser alterada no computador. Quando ela está ativa, o Afar pergunta antes de o Claude abrir um site novo ou clicar para enviar algo, excluir um item ou confirmar um formulário. Nesses casos, você pode escolher **Always allow** para lembrar a decisão. Pagamentos e alterações na segurança de uma conta sempre exigem confirmação.
- **Senhas e códigos.** As instruções do Afar orientam o Claude a nunca digitar em campos de senha, código de uso único ou número de cartão. Ele indica o campo e deixa o preenchimento com você ou com seu gerenciador de senhas. Com o Modo cuidadoso ativado, o próprio Afar também bloqueia esses campos.
- **Suas guias continuam sob seu controle.** As guias do Claude ficam no grupo da sessão até ela terminar. Ele só fecha suas guias se você pedir e nunca as move. Se você digitar em uma guia que ele estiver usando, ele espera até você devolver o controle pelo painel da extensão.
- **Ferramentas de depuração.** O console, a inspeção de rede e os scripts de página precisam de **Acesso total ao DevTools**. Você pode desativar essa opção no painel da extensão.
- **Suas regras de permissão continuam valendo.** Uma regra de negação nas configurações do Claude Code, como `mcp__afar__browser_eval` em `permissions.deny`, bloqueia a ferramenta. Se a regra exigir confirmação, a pergunta aparece no computador.
- **Acesso local.** O Claude só se conecta ao Chrome deste computador, sem passar por um serviço na nuvem.

## Comandos

| Comando | O que faz |
| --- | --- |
| `/afar chrome connect` | Configura o programa auxiliar e a extensão ou restabelece a conexão |
| `/afar chrome status` | Mostra o perfil conectado, o estado do Modo cuidadoso e as permissões que ele guardou |
| `/afar chrome careful on` / `off` | Ativa ou desativa o Modo cuidadoso em um perfil |
| `/afar chrome stop` | Encerra a conexão, assim como **Parar o Claude neste navegador** na extensão |
| `/afar chrome forget <site>` / `all` | Remove uma permissão permanente do Modo cuidadoso ou todas elas |

Detalhes técnicos: [Conexão com o Chrome](../dev/chrome-link.md) e [Arquitetura](../dev/architecture.md#local-chrome-control).
