// Words every Brazilian Portuguese page shares.
export default {
  language: "Português (Brasil)",
  ogLocale: "pt_BR",
  about: "O Afar é um plugin gratuito e de código aberto para o Claude Code. Com ele, você acompanha e controla suas sessões do Claude Code pelo celular ou por outro navegador e deixa o Claude trabalhar no seu próprio Chrome, nos sites em que você já fez login.",
  socialAlt: "Controle o Claude Code pelo celular. Uma sessão do Claude Code em um terminal e a mesma sessão em um celular.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome", "pelo celular", "no celular", "um servidor"],
  skip: "Ir para o conteúdo",
  actions: { install: "Instalar", github: "Ver no GitHub" },
  code: { copy: "Copiar", copied: "Copiado" },
  viewer: { label: "Imagem", enlarge: "Ampliar", close: "Fechar" },
  nav: {
    label: "Páginas",
    language: "Idioma",
    phone: "Pelo celular",
    server: "Em um servidor",
    accounts: "Contas",
    "api-key": "Chave de API",
    "remote-control": "vs. Remote Control",
    chrome: "vs. Claude in Chrome",
  },
  install: {
    title: "Instale com dois comandos",
    lead: "Execute os dois em qualquer shell em que o comando `claude` funcione, no Windows, macOS ou Linux. Você precisa do Claude Code 2.1.287 ou mais recente (`claude --version`). O Claude Desktop já vem com uma versão mais nova.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "Digite `/afar`", body: "Faça isso em uma nova sessão do Claude Code. Em uma sessão que já estava aberta, digite antes `/reload-plugins`. O Afar pergunta como o celular deve se conectar a este computador: pressione Enter para aceitar a opção recomendada." },
      { title: "Escaneie o código QR", body: "Use a câmera do celular. O Afar abre no navegador do aparelho, sem loja de apps e sem login." },
      { title: "Digite os seis dígitos", body: "O celular mostra um código e você o digita no computador. Basta parear uma vez: os dois continuam se reconhecendo depois de reiniciar ou atualizar." },
    ],
    note: "No iPhone, adicione o Afar à Tela de Início e faça o pareamento por lá, porque as notificações só funcionam no app da Tela de Início. O passo a passo completo está em [Primeiros passos](https://github.com/nk-batman21/afar/blob/main/docs/pt-BR/getting-started.md).",
  },
  guides: {
    title: "Mais sobre o Afar",
    items: {
      phone: "Controle o Claude Code pelo celular",
      server: "Claude Code em um servidor, pelo celular",
      accounts: "Use várias contas do Claude Code no mesmo computador",
      "api-key": "Controle o Claude Code pelo celular com uma chave de API",
      "remote-control": "Compare o Afar com o Claude Code Remote Control",
      chrome: "Compare o Afar com o Claude in Chrome",
    },
  },
  faq: {
    title: "Perguntas frequentes",
    more: "Há mais respostas na [documentação](https://github.com/nk-batman21/afar/blob/main/docs/pt-BR/faq.md). Se algo não funcionar, digite `/afar doctor`: o comando verifica a configuração e indica o que corrigir.",
  },
  footer: {
    license: "O Afar é gratuito e de código aberto, sob a licença MIT.",
    independent: "É um projeto independente, sem participação ou respaldo da Anthropic.",
    label: "Mais",
    links: [
      { label: "Documentação", href: "https://github.com/nk-batman21/afar/blob/main/docs/pt-BR/README.md" },
      { label: "Privacidade e segurança", href: "https://github.com/nk-batman21/afar/blob/main/docs/pt-BR/privacy-security.md" },
      { label: "Relatar um problema", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
