// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/pt-BR";

export default {
  path: "/pt-br/alternativa-ao-claude-in-chrome/",
  updated: "2026-12-14",
  title: "Alternativa ao Claude in Chrome para o Claude Code | Afar",
  description: "O Claude Code usa o seu próprio perfil do Chrome, sem conta na extensão. O Afar ao lado do Claude in Chrome: login, instalação, navegadores e permissões.",
  sections: [
    {
      type: "hero",
      title: "Uma alternativa ao Claude in Chrome para o Claude Code",
      lead: "O Claude Code trabalha no perfil do Chrome que você indicar, com o login já feito nos seus sites. A extensão não tem conta.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "Comparação ponto a ponto",
      body: "O que esta página diz sobre o Claude in Chrome vem da documentação do Claude Code, lida em 14 de dezembro de 2026, com link para a fonte. Os produtos mudam, então, em caso de dúvida, vale o que está na página indicada.",
      head: ["Pergunta", "Afar", "Claude in Chrome"],
      rows: [
        ["O que é necessário?", "Claude Code 2.1.328 ou mais recente, no terminal ou no Claude Desktop, com o login que ele já usa.", `Um plano contratado diretamente com a Anthropic e \`/login\`. Com uma chave de API, o Claude Code [mantém o recurso desativado](${DOCS}#prerequisites).`],
        ["A extensão tem conta?", "Não.", `Sim, a mesma conta do claude.ai e a mesma [organização](${DOCS}#extension-signed-in-to-a-different-organization) do Claude Code.`],
        ["Como o Claude chega ao navegador?", "Só no mesmo computador: a extensão se comunica ali com o programa auxiliar do Afar.", `O Claude Code precisa conseguir acessar [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages).`],
        ["Como instalar a extensão?", "Você a carrega manualmente uma vez por perfil, com o Modo do desenvolvedor do Chrome. Depois disso, o Afar a mantém atualizada.", `Pela Chrome Web Store, com [uma instalação guiada](${DOCS}#install-the-extension-when-claude-asks).`],
        ["Em quais navegadores funciona?", "Testado no Google Chrome. O programa auxiliar também se registra no Edge e no Brave, que ainda não foram testados.", `Chrome e Edge. Ele [também se conecta](${DOCS}#prerequisites) no Brave, Arc, Vivaldi e Opera.`],
        ["E se eu tiver vários perfis?", "Diga o nome de um (“use meu perfil Trabalho”) e ele vira o padrão. Uma sessão pode usar guias de todos os perfis conectados.", `Com mais de um navegador conectado, [você escolhe qual](${DOCS}#get-started-in-the-cli). \`/chrome\` faz a troca.`],
        ["Ele usa os sites em que já fiz login?", "Sim, do jeito que estão naquele perfil.", `Sim, ele [compartilha os logins](${DOCS}) do navegador.`],
        ["Onde ficam as guias dele?", "Em um grupo de guias por sessão. Você também pode passar para ele uma guia que já está aberta.", `Em [um grupo de guias](${DOCS}) associado à sessão.`],
        ["Ele pergunta antes?", "Por padrão, o Claude decide. O Modo cuidadoso, ativado por perfil, pergunta antes de abrir um site novo e antes de um clique que envia, exclui ou paga.", `Você aprova um site [quando o Claude Code pergunta](${DOCS}#manage-site-permissions) e pode permitir esse site durante toda a sessão.`],
        ["Quem digita as senhas?", "Você. O Afar orienta o Claude a deixar com você as senhas, os códigos de uso único e os números de cartão. No Modo cuidadoso, o próprio Afar também bloqueia esses campos.", `Você. O Claude [pausa](${DOCS}) em uma página de login ou CAPTCHA e pede que você resolva.`],
        ["O que mais ele oferece?", "Cada etapa e cada captura de tela também aparecem no celular pareado.", `[Gravações em GIF](${DOCS}#record-a-demo-gif), além de [atalhos e tarefas agendadas](${DOCS}#extension-signed-in-to-a-different-organization) salvos na extensão.`],
      ],
    },
    {
      type: "verdict",
      title: "Qual combina com você",
      sides: [
        {
          title: "Use o Claude in Chrome se",
          items: [
            `você tem um plano do Claude e quer instalar pela [Chrome Web Store](${DOCS}#prerequisites)`,
            `você quer [uma pergunta para cada site novo](${DOCS}#manage-site-permissions) sem precisar ativar nada`,
            `você usa [Arc, Vivaldi ou Opera](${DOCS}#prerequisites)`,
            `você precisa de [gravações em GIF](${DOCS}#record-a-demo-gif) ou das tarefas agendadas da extensão`,
          ],
        },
        {
          title: "Use o Afar se",
          items: [
            `você usa o Claude Code com uma chave de API, o que o Claude in Chrome [não aceita](${DOCS}#prerequisites)`,
            "você não quer mais um login no navegador",
            "você separa os perfis de trabalho e pessoal no Chrome e quer dizer qual deles o Claude usa",
            "você quer acompanhar pelo celular as etapas no navegador",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Conecte um perfil do Chrome",
      body: "Primeiro instale o Afar ([dois comandos](#install)). Depois, uma vez por perfil:",
      steps: [
        "Peça ao Claude “conecte meu Chrome” ou digite `/afar chrome connect`. O Afar baixa o programa auxiliar, confere o arquivo com um SHA-256 fixado e informa a pasta da extensão.",
        "No perfil que o Claude deve usar, abra `chrome://extensions` e ative o **Modo do desenvolvedor**.",
        "Clique em **Carregar sem compactação** e selecione essa pasta.",
        "Peça alguma coisa: “abra example.com e leia o título da página” ou “por que minha guia em localhost:3000 está em branco?”.",
      ],
      after: `O console, a rede e os scripts de página precisam de Acesso total ao DevTools, uma opção no painel da extensão que você pode desativar. O resto está no [guia do Chrome](${GUIDE}/chrome.md).`,
    },
    {
      type: "feature",
      title: "Você vê o que ele faz e pode parar",
      body: "O painel da extensão lista o grupo de guias do Claude em cada sessão e tem um botão que para o Claude neste navegador. Em uma guia que você mesmo abriu, escolha uma sessão e clique uma vez para passá-la ao Claude.",
      list: [
        "O Claude só fecha as suas guias quando você pede e nunca as move.",
        "Se você digitar em uma guia que ele está usando, ele espera até você devolver o controle.",
        "As regras de negação nas configurações do Claude Code também valem para as ferramentas de navegador do Afar.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "Existe alternativa ao Claude in Chrome que não peça outro login?" },
        { docs: "Como fazer o Claude Code usar o Chrome em que já estou logado?" },
        { docs: "Como escolher o perfil do Chrome que o Claude vai usar?" },
        { docs: "Várias sessões podem usar o Chrome ao mesmo tempo sem misturar as abas?" },
        { docs: "O Afar funciona no Microsoft Edge ou no Brave?" },
        { q: "Como impedir que o Claude faça algo arriscado no navegador?", a: "O Afar orienta o Claude a deixar com você as senhas, os códigos de uso único e os números de cartão. Ative o **Modo cuidadoso** no perfil para que o próprio Afar também bloqueie esses campos e peça confirmação antes de o Claude abrir um site novo ou clicar para pagar, enviar ou excluir algo. A janela da extensão também tem um botão para interromper o Claude naquele navegador na hora." },
      ],
    },
    { type: "guides" },
  ],
};
