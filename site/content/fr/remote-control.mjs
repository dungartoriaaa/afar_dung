// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/fr/alternative-a-claude-code-remote-control/",
  updated: "2026-12-14",
  title: "Alternative à Claude Code Remote Control | Afar",
  description: "Afar face à Claude Code Remote Control : connexion, accès aux sessions, ce que le serveur peut lire, modes d’autorisation et installation, avec les sources.",
  sections: [
    {
      type: "hero",
      title: "Une alternative à Claude Code Remote Control",
      lead: "Avec Afar, vous utilisez Claude Code depuis votre téléphone sans y connecter votre compte Claude. Le relais ne peut pas lire vos messages.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "Lequel choisir ?",
      sides: [
        {
          title: "Choisissez Remote Control si",
          items: [
            `vous avez un abonnement Claude et ne voulez rien configurer : il suffit d’[une commande](${RC}#start-a-remote-control-session) dans Claude Code`,
            `vous voulez l’app d’Anthropic, disponible sur [l’App Store ou Google Play](${DOCS}/mobile#get-the-app)`,
            `vous travaillez dans [l’extension VS Code](${RC}#start-a-remote-control-session)`,
            `vous voulez passer une session de terminal en Accept edits ou en Auto [depuis le téléphone](${DOCS}/mobile#limitations)`,
          ],
        },
        {
          title: "Choisissez Afar si",
          items: [
            `Claude Code utilise une clé API, ce que Remote Control [ne prend pas en charge](${RC}#requirements)`,
            "vous préférez ne pas vous connecter à Claude sur le téléphone",
            "vous voulez un serveur intermédiaire qui soit le vôtre et ne puisse pas lire ce qu’il transporte",
            "vous voulez aussi utiliser Claude dans votre propre Chrome, sans compte dans l’extension",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "La principale différence : le serveur intermédiaire",
      body: "Dans les deux cas, Claude Code et vos fichiers restent sur votre ordinateur et les messages passent par un serveur. La différence tient à ce que ce serveur conserve.",
      phone: { title: "Votre téléphone", body: "Associé à chaque ordinateur avec un QR code et six chiffres. Aucun compte Claude n’y est connecté." },
      relay: { title: "Le relais d’Afar", body: "Il transmet des messages chiffrés. Si un téléphone est hors ligne, il les garde, toujours chiffrés : un jour au maximum pour la plupart, une semaine au maximum pour une décision en attente." },
      computer: { title: "Votre ordinateur", body: "Il conserve la conversation. Quand vous remontez le fil, les messages plus anciens sont chargés depuis l’ordinateur." },
      after: `Si vous passez à Afar pour des raisons de confidentialité, désactivez aussi Remote Control, car la transcription de la session est stockée pendant qu’il est connecté. Le réglage s’appelle [\`disableRemoteControl\`](${RC}#connection-and-security).`,
    },
    {
      type: "compare",
      title: "Comparaison point par point",
      body: "Ce que cette page dit de Remote Control vient de la documentation de Claude Code, consultée le 14 décembre 2026, avec un lien vers la source. Les produits évoluent : en cas d’écart, la page citée fait foi.",
      head: ["Question", "Afar", "Remote Control"],
      rows: [
        ["Que faut-il ?", "Claude Code 2.1.287 ou une version ultérieure, avec la connexion qu’il utilise déjà. Afar ne touche jamais à cette connexion.", `Un abonnement Pro, Max, Ultra, Team ou Enterprise et une connexion à claude.ai. Indisponible avec une clé API, une passerelle LLM ou un fournisseur comme Amazon Bedrock. [Prérequis](${RC}#requirements)`],
        ["Que fait-on sur le téléphone ?", "Aucune connexion à un compte. Scannez un QR code, puis saisissez six chiffres sur l’ordinateur. Afar s’exécute dans le navigateur du téléphone.", `Ouvrez l’app Claude ou claude.ai/code, [connecté](${DOCS}/mobile#get-the-app) au même compte et à la même organisation que Claude Code.`],
        ["Qui peut ouvrir une session ?", "Uniquement les téléphones et navigateurs que vous avez associés à cet ordinateur.", `Les appareils connectés à votre compte. [Trusted Devices](${RC}#trusted-devices), désactivé par défaut, limite l’accès aux appareils que vous avez enregistrés.`],
        ["Que peut lire le serveur ?", "Rien de ce que vous tapez ou voyez : les messages sont chiffrés de bout en bout. Le relais voit les adresses IP, le moment des échanges, la taille des messages et quel téléphone communique avec quel ordinateur.", `Le trafic passe par l’API d’Anthropic en TLS. Pendant la connexion, la transcription est [stockée sur les serveurs d’Anthropic](${RC}#connection-and-security).`],
        ["À qui est le serveur ?", "À vous : votre ordinateur avec Tailscale Funnel, votre compte Cloudflare ou votre propre serveur. Un relais partagé permet de faire un essai rapide.", `À Anthropic. Vous n’avez [rien à faire tourner vous-même](${RC}#connection-and-security).`],
        ["Faut-il ouvrir des ports ?", "Non. L’ordinateur établit uniquement des connexions sortantes.", `Non. L’ordinateur [établit uniquement des connexions sortantes](${RC}#connection-and-security).`],
        ["Où tournent les sessions ?", "Dans un terminal ou dans Claude Desktop, sur votre ordinateur ou sur un serveur via SSH.", `Dans un terminal, dans Claude Desktop ou dans [VS Code](${RC}#start-a-remote-control-session).`],
        ["Quels modes depuis le téléphone ?", "Le mode Plan pour une session de terminal. Pour Claude Desktop, tous les modes que Desktop propose, avec une approbation sur l’ordinateur pour un mode qui demande moins de confirmations.", `Manual, Accept edits, Plan et Auto, mais [pas Bypass permissions](${DOCS}/mobile#limitations).`],
        ["Et si je ferme toutes les fenêtres ?", "`/afar keep-on` garde l’ordinateur joignable sans aucune fenêtre Claude Code ouverte.", `La session [passe hors ligne](${RC}#limitations) quand son processus \`claude\` s’arrête, jusqu’à ce que vous la relanciez.`],
        ["Comment suis-je prévenu ?", "Par une notification quand Claude a besoin de vous ou a terminé. Sur iPhone, il faut l’app de l’écran d’accueil et au moins iOS 16.4.", `Par une notification push de l’app Claude, avec [deux interrupteurs](${RC}#mobile-push-notifications) dans \`/config\`.`],
        ["Qui le développe ?", "Un projet open source indépendant, dont la première version date de décembre 2026.", `Anthropic. C’est [une fonction de Claude Code](${RC}).`],
      ],
    },
    {
      type: "install",
      title: "Essayez-le à côté de Remote Control",
      lead: "Afar ne remplace rien dans Claude Code, et vous pouvez utiliser les deux en parallèle. Il vous faut Claude Code 2.1.287 ou une version ultérieure.",
    },
    {
      type: "faq",
      items: [
        { docs: "Existe-t-il une alternative à Remote Control de Claude Code ?" },
        { docs: "Faut-il un abonnement Claude particulier pour utiliser Afar ? Une clé API suffit-elle ?" },
        { docs: "Comment autoriser une action de Claude Code depuis mon téléphone ?" },
        { docs: "Que devient ma session Claude Code si mon téléphone perd la connexion ?" },
        { docs: "Le téléphone reçoit-il mon code ?" },
        { docs: "Qu’est-ce qui est testé, et où ?" },
      ],
    },
    { type: "guides" },
  ],
};
