const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/pt-BR";

export default {
  path: "/pt-br/controlar-claude-code-pelo-celular/",
  updated: "2026-12-14",
  title: "Controle o Claude Code pelo celular | Afar",
  description: "Acompanhe sessões do Claude Code, aprove comandos, responda a perguntas e envie prompts pelo celular. Sem login nele, sem VPN, criptografia de ponta a ponta.",
  sections: [
    {
      type: "hero",
      title: "Controle o Claude Code pelo celular",
      lead: "Comece uma tarefa na sua mesa, saia e responda ao Claude pelo celular enquanto a sessão continua rodando no computador.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "Configure uma vez",
      lead: "O Afar é um plugin do Claude Code. Ele roda nas sessões que você já abre no terminal, no Claude Desktop ou em um servidor. Você precisa do Claude Code 2.1.287 ou mais recente.",
    },
    {
      type: "facts",
      title: "O que você pode fazer pelo celular",
      items: [
        { title: "Acompanhar", body: "As sessões ao vivo de cada computador pareado, as respostas enquanto o Claude escreve, as etapas das ferramentas, os diffs, as listas de tarefas, os agentes em segundo plano e os arquivos alterados." },
        { title: "Decidir", body: "Permita ou negue um comando, responda às perguntas do Claude, aprove um plano. Vale a primeira resposta, seja no celular ou no computador." },
        { title: "Enviar prompts", body: "Mensagens, fotos, arquivos de até 25 MB e comandos de barra. O botão de parar encerra o turno, como a tecla Esc no terminal. Você também pode falar a mensagem: o seu próprio computador a transforma em texto, sem nenhum serviço de voz." },
        { title: "Iniciar", body: "Novas sessões em qualquer projeto, no terminal ou no Claude Desktop. As sessões do Claude Desktop em repouso são retomadas quando você escreve para elas." },
        { title: "Ajustar", body: "Troque o modelo e o esforço, ative o modo Planejar e veja o uso do contexto e cada limite do plano, com o dia em que ele é renovado." },
        { title: "Receber avisos", body: "Uma notificação quando o Claude precisa de você ou termina, e silêncio enquanto você está no computador." },
      ],
    },
    {
      type: "feature",
      title: "Aprove pedidos sem voltar para a mesa",
      body: [
        "Quando o Claude Code pede permissão, o celular mostra o mesmo pedido com as opções do próprio Claude Code, inclusive “don't ask again” quando o Claude Code sugere uma regra.",
        "Se a opção grava uma regra permanente, é preciso mantê-la pressionada por um instante, para que um toque acidental não crie a regra. Uma falha, o fim do prazo ou uma conexão perdida nunca aprovam nada: o pedido continua no computador.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "Quando você sai de perto do computador",
      list: [
        "**Todas as janelas fechadas.** Digite `/afar keep-on` e o computador continua acessível sem nenhuma janela do Claude Code aberta. `/afar keep-off` desfaz isso.",
        "**O computador entra em repouso.** O Claude Code pausa junto. O que você enviar nesse intervalo fica esperando, criptografado, e chega quando ele volta. Para tarefas longas, mantenha o computador fora do repouso.",
        "**O celular perde a conexão.** Ele se reconecta sozinho e atualiza a conversa. A maioria das mensagens espera por até um dia, e uma decisão, por até uma semana.",
        "**Você perde o celular.** Remova-o no painel `/afar` do computador. Com o bloqueio do app ativado, o Afar pede Face ID, impressão digital ou código depois de 5 minutos fora.",
      ],
    },
    {
      type: "prose",
      title: "O que fica no computador",
      body: "O Afar só usa o que o Claude Code e o Claude Desktop permitem a um plugin, então algumas coisas precisam do teclado:",
      list: [
        "Pelo celular, uma sessão em andamento no terminal só pode mudar para o modo Planejar. Uma sessão do Claude Desktop aceita qualquer modo que o Desktop ofereça (Claude Code 2.1.335 ou mais recente), e um modo que pede menos confirmações também espera a aprovação no computador.",
        "Configurações, plugins, servidores MCP e `/login` só podem ser alterados no computador.",
        "Comandos que abrem um painel no terminal, como `/usage` e `/stats`, ficam indisponíveis. O celular tem sua própria tela de uso.",
      ],
      after: `Todas as telas e todos os limites estão no [guia do app no celular](${GUIDE}/phone-app.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Como receber uma notificação quando o Claude Code precisa de mim ou termina uma tarefa?" },
        { docs: "Dá para controlar pelo celular as sessões do Claude Code que estão no Claude Desktop?" },
        { docs: "Preciso de um plano específico do Claude para usar o Afar? Funciona com chave de API?" },
        { docs: "Posso abrir uma sessão, enviar fotos ou usar comandos de barra pelo celular?" },
        { docs: "Como parar o Claude pelo celular se ele travar?" },
        { docs: "Preciso de VPN, portas abertas ou um servidor próprio?" },
      ],
    },
    { type: "guides" },
  ],
};
