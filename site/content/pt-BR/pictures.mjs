// Every picture the Brazilian Portuguese pages show. Phone and desktop screens
// come from scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-pt-BR-light.webp`, dark: `screens/${name}-pt-BR-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "O Afar no navegador do computador: sessões por projeto na barra lateral e uma sessão aberta do Claude Code que pede permissão para executar npm run migrate:dev." },
  home: { ...screen("home"), isPhone: true, alt: "A tela inicial do Afar em um celular: duas sessões em Precisa de você, as recentes logo abaixo e depois os projetos." },
  approve: { ...screen("approve"), isPhone: true, alt: "Um celular pergunta Executar este comando? para npm run migrate:dev, com três opções: Yes, Yes e não perguntar de novo, e No." },
  thread: { ...screen("thread"), isPhone: true, alt: "A mesma sessão depois de escolher Yes: a migração foi executada, duas de quatro tarefas estão concluídas e a resposta do Claude está chegando." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "Uma sessão em um celular: o Claude escolheu o perfil Work do Chrome, abriu example.com/pricing, fez uma captura de tela e clicou em Yearly." },
  server: { ...screen("server"), isPhone: true, alt: "O Afar em um celular com as sessões de um computador chamado build-server. Duas delas aguardam uma resposta." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "Início de uma sessão em um celular: Claude Desktop, Terminal com a conta Work, Terminal com a conta Personal ou VS Code." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "Continuar em outra conta: a sessão está rodando na conta Work, e dá para escolher Personal." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "Copiar ou mover: as duas contas ficam com a conversa, ou ela é movida depois que a sessão terminar no computador." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "A página Accounts do painel do Afar: Claude Desktop, Personal e Work, cada uma com seu e-mail, sua pasta e suas sessões ao vivo, e abaixo Add account e Move sessions.",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "O Chrome com um grupo de guias azul chamado Check pricing, que reúne as duas guias do Claude, e o painel do Afar Browser Link indicando Conectado. Ao lado, a mesma sessão em um celular lista cada etapa no navegador.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "O painel do Afar Browser Link: Conectado, grupos de guias do Claude por sessão, Acesso total ao DevTools, Modo cuidadoso e Parar o Claude neste navegador." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "O painel da extensão em uma guia que a pessoa abriu: ela escolhe a sessão Fix checkout flow e depois Deixar o Claude usar esta guia." },
};
