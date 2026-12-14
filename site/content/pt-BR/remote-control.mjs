// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/pt-br/alternativa-ao-claude-code-remote-control/",
  updated: "2026-12-15",
  title: "Comparar com Claude Code Remote Control | Afar for Claude Code",
  description: "O Afar ao lado do Claude Code Remote Control: login, quem abre uma sessão, o que o servidor consegue ler, modos de permissão e configuração, com as fontes.",
  sections: [
    {
      type: "hero",
      title: "Uma alternativa ao Claude Code Remote Control",
      lead: "O Afar leva o Claude Code para o celular sem login do Claude no aparelho, por um relay que não consegue ler suas mensagens.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "Qual combina com você",
      sides: [
        {
          title: "Use o Remote Control se",
          items: [
            `você tem um plano do Claude e não quer configurar nada: é [um único comando](${RC}#start-a-remote-control-session) no Claude Code`,
            `você quer o app da própria Anthropic, da [App Store ou do Google Play](${DOCS}/mobile#get-the-app)`,
            `você trabalha na [extensão do VS Code](${RC}#start-a-remote-control-session)`,
            `você quer mudar uma sessão do terminal para Accept edits ou Auto [pelo celular](${DOCS}/mobile#limitations)`,
          ],
        },
        {
          title: "Use o Afar se",
          items: [
            `você usa o Claude Code com uma chave de API, o que o Remote Control [não aceita](${RC}#requirements)`,
            "você prefere não entrar na sua conta do Claude pelo celular",
            "você quer que o servidor intermediário seja seu e não consiga ler o que transporta",
            "você também quer o Claude no seu próprio Chrome, sem conta na extensão",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "A principal diferença está no meio",
      body: "Nos dois casos, o Claude Code e seus arquivos ficam no computador e as mensagens passam por um servidor. A diferença está no que esse servidor guarda.",
      phone: { title: "Seu celular", body: "Pareado com cada computador por código QR e seis dígitos. Não há login do Claude nele." },
      relay: { title: "O relay do Afar", body: "Encaminha mensagens criptografadas. Quando o celular está offline, guarda essas mensagens, ainda criptografadas: a maioria por até um dia, e uma decisão pendente por até uma semana." },
      computer: { title: "Seu computador", body: "Guarda a conversa. As mensagens antigas são carregadas de lá conforme você rola a tela." },
      after: `Se você migrar para o Afar por privacidade, desative também o Remote Control, porque a transcrição dele fica armazenada enquanto ele está conectado. A configuração é [\`disableRemoteControl\`](${RC}#connection-and-security).`,
    },
    {
      type: "compare",
      title: "Comparação ponto a ponto",
      body: "O que esta página diz sobre o Remote Control vem da documentação do Claude Code, lida em 14 de dezembro de 2026, com link para a fonte. Os produtos mudam, então, em caso de dúvida, vale o que está na página indicada.",
      head: ["Pergunta", "Afar", "Remote Control"],
      rows: [
        ["O que é necessário?", "Claude Code 2.1.287 ou mais recente, com o login que ele já usa. O Afar nunca mexe nesse login.", `Um plano Pro, Max, Ultra, Team ou Enterprise e login no claude.ai. Não funciona com chave de API, gateway de LLM nem provedores como o Amazon Bedrock. [Requisitos](${RC}#requirements)`],
        ["O que se faz no celular?", "Não há login. Você escaneia um código QR e digita seis dígitos no computador. O Afar roda no navegador do celular.", `Você abre o app do Claude ou claude.ai/code, [com login](${DOCS}/mobile#get-the-app) na mesma conta e organização do Claude Code.`],
        ["Quem pode abrir uma sessão?", "Só os celulares e navegadores que você pareou com aquele computador.", `Os dispositivos conectados à sua conta. O [Trusted Devices](${RC}#trusted-devices), desativado por padrão, limita o acesso aos dispositivos que você cadastrou.`],
        ["O que o servidor consegue ler?", "Nada do que você digita ou vê: as mensagens têm criptografia de ponta a ponta. O relay vê endereços IP, o horário e o tamanho das mensagens e qual celular se comunica com qual computador.", `O tráfego passa pela API da Anthropic via TLS. Durante a conexão, a transcrição fica [armazenada nos servidores da Anthropic](${RC}#connection-and-security).`],
        ["De quem é o servidor?", "Seu: seu computador com o Tailscale Funnel, sua conta da Cloudflare ou seu próprio servidor. Há um relay compartilhado para um teste rápido.", `Da Anthropic, e [você não precisa hospedar nada](${RC}#connection-and-security).`],
        ["É preciso abrir portas?","Não. O computador só faz conexões de saída.", `Não. O computador [só faz conexões de saída](${RC}#connection-and-security).`],
        ["Onde as sessões rodam?", "No terminal ou no Claude Desktop, no seu computador ou em um servidor via SSH.", `No terminal, no Claude Desktop ou no [VS Code](${RC}#start-a-remote-control-session).`],
        ["Quais modos dá para usar pelo celular?", "Em uma sessão do terminal, Planejar. No Claude Desktop, qualquer modo que o Desktop ofereça. Se ele pedir menos confirmações, você confirma a mudança no computador.", `Manual, Accept edits, Plan e Auto, mas [não Bypass permissions](${DOCS}/mobile#limitations).`],
        ["E se eu fechar todas as janelas?", "`/afar keep-on` mantém o computador acessível sem nenhuma janela do Claude Code aberta.", `A sessão [fica offline](${RC}#limitations) quando o processo \`claude\` dela para, até você retomá-la.`],
        ["Como sou avisado?", "Por uma notificação quando o Claude precisa de você ou termina. No iPhone, é preciso ter o app da Tela de Início e o iOS 16.4.", `Por uma notificação push do app do Claude, controlada por [duas opções](${RC}#mobile-push-notifications) em \`/config\`.`],
        ["Quem faz?", "Um projeto independente e de código aberto, lançado pela primeira vez em dezembro de 2026.", `A Anthropic. É [um recurso do Claude Code](${RC}).`],
      ],
    },
    {
      type: "install",
      title: "Experimente junto com o Remote Control",
      lead: "O Afar não substitui nada no Claude Code, e dá para usar os dois lado a lado. Você precisa do Claude Code 2.1.287 ou mais recente.",
    },
    {
      type: "faq",
      items: [
        { docs: "Preciso de uma conta?" },
        { docs: "Preciso de um plano específico do Claude para usar o Afar? Funciona com chave de API?" },
        { docs: "Como receber uma notificação quando o Claude Code precisa de mim ou termina uma tarefa?" },
        { docs: "O que acontece com a sessão do Claude Code se o celular ficar sem conexão?" },
        { docs: "O celular recebe meu código?" },
        { docs: "O que é testado e em quais ambientes?" },
      ],
    },
    { type: "guides" },
  ],
};
