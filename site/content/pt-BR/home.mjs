export default {
  path: "/pt-br/",
  updated: "2026-12-14",
  title: "Afar: Claude Code no celular e Claude no Chrome que você usa",
  description: "Plugin gratuito e de código aberto do Claude Code. Acompanhe sessões, aprove comandos e envie prompts pelo celular. O Claude trabalha no Chrome que você já usa.",
  sections: [
    {
      type: "hero",
      title: "Claude Code no celular. Claude no seu próprio Chrome.",
      lead: "Um plugin gratuito para o Claude Code. Aprove comandos e envie prompts de onde estiver, sem login no celular.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "O que você vê no celular",
      items: [
        { picture: "home", title: "Todas as sessões", body: "Primeiro as que precisam de você, depois as recentes e os projetos." },
        { picture: "approve", title: "Comandos para aprovar", body: "As mesmas opções que o Claude Code mostra no computador. Vale a primeira resposta." },
        { picture: "thread", title: "O trabalho ao vivo", body: "As respostas aparecem enquanto o Claude escreve. As edições mostram o diff." },
        { picture: "chromeSteps", title: "As etapas no navegador", body: "O perfil que o Claude escolheu, cada página e cada clique, além das capturas de tela." },
      ],
      more: "Tudo o que dá para fazer e o que fica no computador: [controle o Claude Code pelo celular](page:phone).",
    },
    {
      type: "showcase",
      title: "O Claude trabalha no Chrome que você já usa",
      body: "Peça ao Claude para verificar uma página, percorrer um fluxo ou preencher um formulário. Ele usa o perfil do Chrome que você escolher, com os sites em que você já fez login.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "Sem novo login", body: "A extensão não tem conta própria. Seus sites continuam conectados como estavam." },
        { icon: "laptop", title: "Só neste computador", body: "A extensão só se comunica com o Afar no mesmo computador. Nada passa por um serviço na nuvem." },
        { icon: "tabs", title: "Um grupo de guias próprio", body: "O Claude nunca move as suas guias. Se você digitar em uma que ele está usando, ele espera até você devolver o controle." },
        { icon: "password", title: "As senhas ficam com você", body: "O Afar orienta o Claude a deixar com você as senhas, os códigos de uso único e os números de cartão." },
      ],
      more: "Configuração, limites e diferenças em relação à extensão da Anthropic: [Afar e Claude in Chrome](page:chrome).",
    },
    {
      type: "feature",
      title: "Conta de trabalho e conta pessoal, lado a lado",
      body: [
        "Mantenha várias contas do Claude Code no mesmo computador, cada uma com sua própria pasta e seu próprio login. Escolha uma ao iniciar uma sessão ou continue uma conversa na outra conta.",
        "Como funciona: [várias contas do Claude Code](page:accounts).",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "O servidor intermediário não consegue ler suas sessões",
      body: "O celular e o computador fazem conexões de saída para um relay, então não há portas abertas nem VPN. As mensagens são criptografadas em uma ponta e só são descriptografadas na outra.",
      phone: { title: "Seu celular", body: "Pareado uma vez, com um código QR e seis dígitos. Você pode removê-lo pelo computador quando quiser." },
      relay: { title: "O relay", body: "Vê endereços IP, o horário e o tamanho das mensagens e qual celular se comunica com qual computador. Nunca vê prompts, saídas, nomes de arquivos nem títulos de sessões." },
      computer: { title: "Seu computador", body: "Roda o Claude Code como antes. O Afar nunca lê, envia nem repassa seus tokens ou chaves de API do Claude." },
      after: "O relay pode ser só seu: no seu próprio computador com o Tailscale Funnel (recomendado), na sua conta gratuita da Cloudflare ou no seu próprio servidor. O relay compartilhado do Afar é experimental e serve para um teste rápido. [Compare os relays](https://github.com/nk-batman21/afar/blob/main/docs/pt-BR/relays.md).",
    },
    { type: "guides", title: "Encontre o seu caso" },
    {
      type: "faq",
      items: [
        { docs: "Quanto custa?" },
        { docs: "Preciso de uma conta?" },
        { docs: "Quais versões do Claude Code são compatíveis?" },
        { docs: "Posso deixar o computador ligado por dias e usar só o celular?" },
        { docs: "Preciso aprender os comandos do Afar?" },
        { docs: "O que é testado e em quais ambientes?" },
      ],
    },
  ],
};
