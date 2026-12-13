const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/pt-BR";

export default {
  path: "/pt-br/claude-code-em-um-servidor/",
  updated: "2026-12-14",
  title: "Claude Code em um servidor, pelo celular | Afar",
  description: "Rode o Claude Code em um servidor Linux via SSH e controle pelo celular ou navegador. As sessões continuam depois de fechar o SSH. Sem VPN, sem portas abertas.",
  sections: [
    {
      type: "hero",
      title: "Claude Code em um servidor, pelo celular",
      lead: "Rode o Claude Code no servidor, feche o SSH e continue conduzindo a sessão pelo celular ou por qualquer navegador.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "Para que serve",
      body: [
        "Uma tarefa longa deve rodar em uma máquina que fica sempre ligada. Mas um pedido de permissão em uma janela SSH interrompe o trabalho até alguém voltar àquela janela.",
        "Com o Afar no servidor, o pedido chega ao seu celular. A sessão continua rodando com o notebook fechado, e você lê, responde e envia o próximo prompt de onde estiver.",
        "O servidor só faz conexões de saída, então continua acessível atrás de NAT, sem porta aberta e sem VPN.",
      ],
    },
    {
      type: "install",
      title: "O jeito rápido: SSH e tmux",
      lead: "Entre no servidor e instale o Afar nele. Você precisa do Claude Code 2.1.287 ou mais recente no servidor e do `tmux`, para que a sessão continue ativa depois que a janela SSH fechar.",
      steps: [
        { title: "Abra o Claude Code no `tmux`", body: "Execute `tmux new -s afar` e depois `claude`. Para voltar mais tarde, use `tmux attach -t afar`." },
        { title: "Digite `/afar`", body: "Escaneie o código QR exibido no terminal e digite os seis dígitos. Para usar um navegador, `/afar pair link` gera um link de uso único no lugar do código." },
        { title: "Feche a janela SSH", body: "A sessão continua rodando no servidor e você mantém o controle pelo celular." },
      ],
      note: "No servidor, cada pessoa faz login com sua própria conta do Claude. O Afar nunca vê, armazena nem repassa esse login.",
    },
    {
      type: "prose",
      title: "Um servidor sempre disponível",
      body: "Se o servidor só é usado pelo navegador ou pelo celular e o Claude Code precisa continuar rodando após logout ou reinicialização, há um script de configuração para Ubuntu 22.04, Ubuntu 24.04 e Debian 12. Execute-o com a conta de quem vai usar o servidor, não como root:",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "Ele instala `curl`, `tmux`, Claude Code e o plugin do Afar quando faltam.",
        "Ele mantém um Claude Code em segundo plano como serviço de usuário do systemd, que sobe na inicialização do servidor.",
        "Ele exibe um link de pareamento que funciona uma única vez, em até 10 minutos.",
      ],
      after: `Pode executar de novo sem receio: a segunda execução só corrige o que estiver faltando. O [guia de servidores](${GUIDE}/server.md) explica como configurar vários servidores, usar um relay da equipe e instalar a partir do código-fonte.`,
    },
    {
      type: "facts",
      title: "Outras opções e quando elas são melhores",
      body: "O Claude Code tem soluções próprias para máquinas remotas, e elas não precisam de plugin.",
      items: [
        { title: "Claude Desktop via SSH", body: `O Claude Desktop pode [rodar sessões em uma máquina remota](${DOCS}/desktop#ssh-sessions), com o app como interface. Boa opção se você trabalha em um computador com o Claude Desktop instalado.` },
        { title: "Remote Control no servidor", body: `Inicie o \`claude\` [dentro do tmux ou do screen](${DOCS}/remote-control#limitations) e abra a sessão no app do Claude. Boa opção se você tem um plano do Claude. Os detalhes estão na [comparação](page:remote-control).` },
        { title: "Sessões na nuvem", body: `O Claude Code também pode [rodar na nuvem](${DOCS}/claude-code-on-the-web). Boa opção se o repositório está no GitHub e o trabalho não precisa de nada do seu próprio servidor.` },
        { title: "Afar", body: "Boa opção se você quer usar o celular ou qualquer navegador como tela, sem instalar um app e com um relay que pode ser seu." },
      ],
    },
    {
      type: "prose",
      title: "Para uma equipe",
      body: "Uma equipe pode conectar seus servidores a um relay próprio, em um domínio ou em uma rede privada. Cada pessoa continua com sua própria conta no servidor e seu próprio login do Claude.",
      list: [
        "Uma chave de acesso define quais computadores podem usar o relay. Os celulares nunca precisam dela.",
        "O relay só transporta mensagens criptografadas. Ele não consegue ler as sessões de ninguém.",
        "Em uma rede privada, http sem TLS funciona, mas as notificações, a instalação na Tela de Início e o bloqueio com Face ID ou impressão digital precisam de https.",
      ],
      after: `Comece pelo guia para [rodar o relay em um servidor próprio](${GUIDE}/self-hosted-relay.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Posso usar pelo celular o Claude Code que roda em um servidor sem interface gráfica via SSH?" },
        { docs: "Preciso de VPN, portas abertas ou um servidor próprio?" },
        { q: "Funciona em um servidor sem systemd?", a: "Sim. Nesse caso, o próprio script inicia o Claude Code em segundo plano e adiciona uma linha `@reboot` ao crontab do usuário. O script só instala pacotes com apt, então, em outras distribuições Linux, instale `curl` e `tmux` antes." },
        { q: "E se outra pessoa abrir o link de pareamento?", a: "Quem abrir primeiro pareia um navegador que pode usar o Claude Code naquele servidor, então envie o link só em uma mensagem privada. Ele funciona uma vez, por 10 minutos. Todo pareamento por link fica registrado em um log no servidor e aparece nos dispositivos já pareados, e você pode remover um dispositivo a qualquer momento." },
        { docs: "O que acontece com a sessão do Claude Code se o celular ficar sem conexão?" },
      ],
    },
    { type: "guides" },
  ],
};
