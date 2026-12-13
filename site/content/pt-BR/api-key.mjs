// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/pt-br/claude-code-remoto-com-chave-de-api/",
  updated: "2026-12-14",
  title: "Controle o Claude Code à distância com chave de API | Afar",
  description: "Claude Code com chave de API ou sua própria ANTHROPIC_BASE_URL, acompanhado pelo celular. O que exige login no claude.ai, o que não exige e o que foi testado.",
  sections: [
    {
      type: "hero",
      title: "Claude Code pelo celular com chave de API",
      lead: "O Afar roda dentro do Claude Code e não mexe no login dele, então também funciona com uma chave de API ou com a sua própria URL base.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "O que exige login no claude.ai",
      body: "O Claude Code tem seu próprio controle remoto e sua própria conexão com o Chrome. Os dois passam por uma conta do claude.ai, então algumas configurações não podem usá-los.",
      list: [
        `O **Remote Control** exige um plano Pro, Max, Ultra, Team ou Enterprise. Ele não aceita chaves de API. Também não está disponível no Amazon Bedrock, na Agent Platform do Google Cloud ou no Microsoft Foundry, nem quando \`ANTHROPIC_BASE_URL\` aponta para outro host, como um gateway de LLM ([requisitos](${DOCS}/remote-control#requirements)).`,
        `O **Claude in Chrome** exige um plano pago do Claude e login com \`/login\`. Com uma chave de API, ele fica desativado, e também não está disponível por meio desses provedores de nuvem ([pré-requisitos](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "Se você tem um plano do Claude, talvez eles já bastem. As comparações com o [Remote Control](page:remote-control) e o [Claude in Chrome](page:chrome) explicam em quais casos.",
    },
    {
      type: "facts",
      title: "O que o Afar pede em vez disso",
      items: [
        { title: "O Claude Code, com qualquer login", body: `O Afar é um plugin que roda dentro do Claude Code, e plugins desse tipo [funcionam com qualquer provedor que sirva o modelo](${DOCS}/plugins/mods/overview#where-mods-run). Um prompt enviado pelo celular roda como se você o tivesse digitado no computador.` },
        { title: "Um relay acessível pelo celular", body: "Seu próprio computador com o Tailscale Funnel, sua conta da Cloudflare ou seu próprio servidor. Ele transporta mensagens criptografadas e não consegue lê-las." },
        { title: "Nada da sua chave", body: "O Afar nunca lê, envia nem repassa chaves de API e nunca chama um modelo por conta própria." },
      ],
    },
    {
      type: "prose",
      title: "O que foi testado",
      list: [
        "**Sua própria URL base:** testada em 14 de dezembro de 2026 com o Claude Code 2.1.346 no Linux. `ANTHROPIC_BASE_URL` e `ANTHROPIC_AUTH_TOKEN` apontavam para um servidor de teste no papel de provedor, com um nome de modelo que não é do Claude. O Afar foi instalado, o celular foi pareado, um prompt enviado pelo celular teve resposta e um comando à espera de aprovação apareceu no celular.",
        `**Amazon Bedrock, Agent Platform do Google Cloud e Microsoft Foundry:** ainda não testados. O Afar nunca se comunica com o provedor do modelo, então deveria funcionar do mesmo jeito. Se não funcionar, por favor, [abra uma issue](${ISSUES}).`,
        "**Chrome:** a conexão do Afar com o seu Chrome também não usa conta. Ela precisa do Claude Code 2.1.328 ou mais recente e da extensão Afar Browser Link ([como funciona](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "Execute os dois em qualquer shell em que o comando `claude` funcione, com as mesmas variáveis de ambiente que você já usa. Você precisa do Claude Code 2.1.287 ou mais recente.",
    },
    {
      type: "feature",
      title: "Depois, use pelo celular",
      body: [
        "Acompanhe todas as sessões ao vivo, aprove ou negue um comando com as opções do próprio Claude Code, responda às perguntas dele, envie o próximo prompt ou pare o Claude.",
        "Tudo o que dá para fazer pelo celular está em [Controle o Claude Code pelo celular](page:phone).",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Preciso de um plano específico do Claude para usar o Afar? Funciona com chave de API?" },
        { docs: "Existe alternativa ao Remote Control do Claude Code?" },
        { q: "Meu gateway vê alguma coisa do Afar?", a: "Só as solicitações que o próprio Claude Code faz. O que passa entre o celular e o computador vai pelo relay que você escolher, com criptografia de ponta a ponta, e nunca pelo provedor do modelo." },
        { docs: "Preciso de VPN, portas abertas ou um servidor próprio?" },
        { docs: "Existe alternativa ao Claude in Chrome que não peça outro login?" },
      ],
    },
    { type: "guides" },
  ],
};
