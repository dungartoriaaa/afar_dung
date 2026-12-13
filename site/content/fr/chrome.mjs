// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/fr";

export default {
  path: "/fr/alternative-a-claude-in-chrome/",
  updated: "2026-12-14",
  title: "Alternative à Claude in Chrome pour Claude Code | Afar",
  description: "Claude Code utilise votre profil Chrome, sans compte dans l’extension. Afar face à Claude in Chrome : connexion, installation, navigateurs, autorisations.",
  sections: [
    {
      type: "hero",
      title: "Une alternative à Claude in Chrome pour Claude Code",
      lead: "Claude Code travaille dans le profil Chrome que vous indiquez, où vous êtes déjà connecté à vos sites. L’extension n’a pas de compte.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "Comparaison point par point",
      body: "Ce que cette page dit de Claude in Chrome vient de la documentation de Claude Code, consultée le 14 décembre 2026, avec un lien vers la source. Les produits évoluent : en cas d’écart, la page citée fait foi.",
      head: ["Question", "Afar", "Claude in Chrome"],
      rows: [
        ["Que faut-il ?", "Claude Code 2.1.328 ou une version ultérieure, dans un terminal ou dans Claude Desktop, avec la connexion qu’il utilise déjà.", `Un abonnement souscrit directement auprès d’Anthropic et une connexion avec \`/login\`. Avec une clé API, Claude Code [laisse la fonction désactivée](${DOCS}#prerequisites).`],
        ["L’extension demande-t-elle un compte ?", "Non.", `Oui, le même compte claude.ai et la même [organisation](${DOCS}#extension-signed-in-to-a-different-organization) que Claude Code.`],
        ["Comment Claude accède-t-il au navigateur ?", "Sur le même ordinateur uniquement : l’extension y communique avec l’utilitaire d’Afar.", `Claude Code doit pouvoir joindre [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages).`],
        ["Comment installer l’extension ?", "Chargez-la à la main une fois par profil, avec le Mode développeur de Chrome. Ensuite, Afar la tient à jour.", `Depuis le Chrome Web Store, avec [une installation guidée](${DOCS}#install-the-extension-when-claude-asks).`],
        ["Quels navigateurs ?", "Testé dans Google Chrome. L’utilitaire s’enregistre aussi auprès d’Edge et de Brave, qui n’ont pas encore été testés.", `Chrome et Edge. L’extension [se connecte aussi](${DOCS}#prerequisites) dans Brave, Arc, Vivaldi et Opera.`],
        ["Et avec plusieurs profils ?", "Nommez-en un (« utilise mon profil Travail ») et il devient le profil par défaut. Une même session peut utiliser les onglets de tous les profils connectés.", `Si plusieurs navigateurs sont connectés, [vous choisissez lequel utiliser](${DOCS}#get-started-in-the-cli). \`/chrome\` permet d’en changer.`],
        ["Claude utilise-t-il les sites où je suis connecté ?", "Oui, tels qu’ils sont dans ce profil.", `Oui, il [partage l’état de connexion du navigateur](${DOCS}).`],
        ["Où s’ouvrent ses onglets ?", "Dans un groupe d’onglets par session. Vous pouvez aussi lui confier un onglet déjà ouvert.", `Dans [un groupe d’onglets](${DOCS}) lié à la session.`],
        ["Demande-t-il avant d’agir ?", "Par défaut, Claude décide. Le Mode prudent, à activer pour chaque profil, demande votre accord avant un nouveau site et avant un clic qui envoie, supprime ou paie.", `Vous approuvez un site [quand Claude Code le demande](${DOCS}#manage-site-permissions), et pouvez l’autoriser pour toute la session.`],
        ["Qui saisit les mots de passe ?", "Vous. Afar demande à Claude de vous laisser saisir les mots de passe, les codes à usage unique et les numéros de carte. En mode prudent, Afar bloque également ces champs.", `Vous. Claude [s’interrompt](${DOCS}) devant une page de connexion ou un CAPTCHA et vous demande de vous en occuper.`],
        ["Quoi d’autre ?", "Chaque étape et chaque capture d’écran s’affichent aussi sur votre téléphone associé.", `Des [enregistrements GIF](${DOCS}#record-a-demo-gif), ainsi que des [raccourcis et tâches planifiées](${DOCS}#extension-signed-in-to-a-different-organization) enregistrés dans l’extension.`],
      ],
    },
    {
      type: "verdict",
      title: "Lequel choisir ?",
      sides: [
        {
          title: "Choisissez Claude in Chrome si",
          items: [
            `vous avez un abonnement Claude et voulez installer l’extension depuis [le Chrome Web Store](${DOCS}#prerequisites)`,
            `vous voulez [une demande de confirmation pour chaque nouveau site](${DOCS}#manage-site-permissions) sans rien activer`,
            `vous utilisez [Arc, Vivaldi ou Opera](${DOCS}#prerequisites)`,
            `vous avez besoin d’[enregistrements GIF](${DOCS}#record-a-demo-gif) ou des tâches planifiées de l’extension`,
          ],
        },
        {
          title: "Choisissez Afar si",
          items: [
            `Claude Code utilise une clé API, ce que Claude in Chrome [ne prend pas en charge](${DOCS}#prerequisites)`,
            "vous ne voulez pas d’une connexion de plus dans le navigateur",
            "vous séparez vos profils Chrome professionnel et personnel et voulez dire à Claude lequel utiliser",
            "vous voulez suivre depuis votre téléphone ce que Claude fait dans le navigateur",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Connecter un profil Chrome",
      body: "Installez d’abord Afar ([deux commandes](#install)). Ensuite, une fois par profil :",
      steps: [
        "Demandez à Claude « connecte mon Chrome », ou tapez `/afar chrome connect`. Afar télécharge son utilitaire, vérifie que son empreinte SHA-256 correspond à celle prévue et indique le dossier qui contient l’extension.",
        "Dans le profil que Claude doit utiliser, ouvrez `chrome://extensions` et activez le **Mode développeur**.",
        "Cliquez sur **Charger l’extension non empaquetée** et sélectionnez ce dossier.",
        "Faites un essai : « ouvre example.com et lis le titre de la page » ou « pourquoi mon onglet localhost:3000 est-il vide ? ».",
      ],
      after: `La console, le réseau et les scripts de page nécessitent l’option Accès complet à DevTools, que vous pouvez désactiver dans la fenêtre de l’extension. Le reste est dans [le guide Chrome](${GUIDE}/chrome.md).`,
    },
    {
      type: "feature",
      title: "Vous voyez ce que fait Claude et pouvez l’arrêter",
      body: "La fenêtre de l’extension affiche le groupe d’onglets de Claude pour chaque session et un bouton qui arrête Claude dans ce navigateur. Pour lui confier un onglet que vous avez ouvert vous-même, choisissez une session et cliquez une fois.",
      list: [
        "Claude ne ferme vos propres onglets qu’à votre demande et ne les déplace jamais.",
        "Si vous tapez dans un onglet qu’il utilise, il attend que vous le lui rendiez.",
        "Les règles de refus définies dans les réglages de Claude Code s’appliquent aussi aux outils de navigateur d’Afar.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "Existe-t-il une alternative à Claude in Chrome sans connexion supplémentaire ?" },
        { docs: "Comment utiliser mon profil Chrome déjà connecté avec Claude Code ?" },
        { docs: "Comment choisir le profil Chrome que Claude utilise ?" },
        { docs: "Plusieurs sessions peuvent-elles utiliser Chrome en même temps sans mélanger leurs onglets ?" },
        { docs: "Afar fonctionne-t-il avec Microsoft Edge ou Brave ?" },
        { q: "Comment empêcher Claude d’effectuer une action risquée dans mon navigateur ?", a: "Afar demande à Claude de vous laisser saisir les mots de passe, les codes à usage unique et les numéros de carte. Activez le **Mode prudent** pour le profil. Afar bloquera alors aussi ces champs et vous demandera confirmation avant que Claude ouvre un nouveau site ou clique pour payer, envoyer ou supprimer quelque chose. La fenêtre de l’extension comporte aussi un bouton qui arrête immédiatement Claude dans ce navigateur." },
      ],
    },
    { type: "guides" },
  ],
};
