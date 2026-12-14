const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/pt-br/varias-contas-do-claude-code/",
  updated: "2026-12-14",
  title: "Usar várias contas no mesmo computador | Afar for Claude Code",
  description: "Sua conta do Claude Code do trabalho e a pessoal no mesmo computador, cada uma com pasta e login próprios. Escolha uma por sessão, no computador ou no celular.",
  sections: [
    {
      type: "hero",
      title: "Várias contas do Claude Code no mesmo computador",
      lead: "Separe o trabalho do pessoal. Cada conta tem sua própria pasta e seu próprio login, e você escolhe uma para cada sessão.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "O que você pode fazer",
      items: [
        { title: "Adicionar uma conta", body: "Digite `/afar account add Personal`. O Afar cria uma pasta de perfil e abre um terminal nesse perfil, onde você faz login com `/login`." },
        { title: "Abrir um projeto com ela", body: "`/afar account Personal` retoma uma conversa compatível em outro terminal com essa conta. A sessão original termina depois que a conversa é retomada. Se precisar entrar, use `/login` no novo terminal." },
        { title: "Pedir com suas palavras", body: "Diga ao Claude “abra este projeto com a minha conta pessoal”. Você não precisa decorar nenhum comando." },
        { title: "Ver todas em um só lugar", body: "`/afar dashboard` abre uma página neste computador com todas as contas, as sessões ao vivo de cada uma e a conta usada pelas novas sessões que você abre pelo celular." },
      ],
    },
    {
      type: "feature",
      title: "Escolha a conta no celular",
      body: [
        "Ao iniciar uma sessão pelo celular, escolha o Claude Desktop ou um terminal com uma das suas contas. A lista de sessões mostra em qual conta cada uma está rodando.",
        "Para adicionar uma conta e fazer login nela, use o computador.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "Como as contas ficam separadas",
      list: [
        "Cada conta tem sua própria pasta de perfil, como `~/.claude-profiles/personal`, com login, configurações e conversas só dela.",
        "Você faz login com o `/login` do próprio Claude Code. O Afar nunca lê, copia nem envia essas credenciais.",
        "Para você diferenciar as contas, o Afar mostra o e-mail e a organização que o Claude Code registrou em cada uma.",
        "Se você remover uma conta do Afar, a pasta e o login dela continuam como estavam.",
      ],
      after: "Isso é para contas que são suas, como a que a sua empresa fornece e a que você mesmo paga. Cada uma mantém seu plano, seus limites e seus termos.",
    },
    {
      type: "feature",
      title: "Continue uma conversa na outra conta",
      body: [
        "Começou na conta errada? `/afar sessions` lista as conversas das suas outras contas, e você pode trazer uma para a conta atual. No celular, abra as opções da sessão e escolha **Continuar em outra conta**.",
      ],
      list: [
        "**Copiar** mantém a conversa original onde está.",
        "**Mover** remove a conversa original depois de verificar a cópia e guarda um backup. Uma sessão que ainda está rodando só pode ser copiada.",
        "Antes de tirar uma conversa da conta de uma organização, o Afar pede confirmação.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "O que o Claude Code faz por conta própria",
      body: [
        `O Claude Code já consegue manter as contas separadas: se você o inicia com \`CLAUDE_CONFIG_DIR\` apontando para outra pasta, essa pasta tem seu próprio login ([documentação do Claude Code](${DOCS}/authentication#log-in-with-multiple-accounts)). Se um alias no seu shell já basta, você não precisa do Afar para isso.`,
        "O Afar parte dessas mesmas pastas. Ele acrescenta a lista de contas, a troca de conta dentro de um projeto, a escolha no celular e a opção de levar uma conversa de uma conta para outra.",
      ],
    },
    {
      type: "install",
      lead: "Execute os dois em qualquer shell em que o comando `claude` funcione. Você precisa do Claude Code 2.1.287 ou mais recente. Com o Afar instalado, digite `/afar account` para ver suas contas.",
    },
    {
      type: "faq",
      items: [
        { docs: "Como usar várias contas do Claude Code no mesmo computador e alternar entre elas?" },
        { docs: "Dá para transferir uma conversa para outra conta do Claude Code?" },
        { q: "Preciso parear o celular uma vez para cada conta?", a: "Não. As contas que você abre pelo Afar pertencem ao mesmo computador, então um único pareamento vale para todas, e as sessões delas aparecem em uma só lista. Um perfil que você inicia manualmente com `CLAUDE_CONFIG_DIR` e que tem o Afar instalado conta como outro computador e é pareado à parte." },
        { q: "Posso adicionar uma conta pelo celular?", a: "Não. O login é feito no computador, com o `/login` do próprio Claude Code. Depois disso, você pode escolher pelo celular a conta das novas sessões." },
        { docs: "Preciso de um plano específico do Claude para usar o Afar? Funciona com chave de API?" },
      ],
    },
    { type: "guides" },
  ],
};
