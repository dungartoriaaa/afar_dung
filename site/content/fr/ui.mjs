// Words every French page shares.
export default {
  language: "Français",
  ogLocale: "fr_FR",
  about: "Afar est un plugin gratuit et open source pour Claude Code. Il permet de suivre et de piloter vos sessions Claude Code depuis un téléphone ou un autre navigateur, et laisse Claude travailler dans votre propre Chrome, où vous êtes déjà connecté à vos sites.",
  socialAlt: "Contrôler Claude Code depuis son téléphone. Une session Claude Code dans un terminal et la même session sur un téléphone.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome"],
  skip: "Aller au contenu",
  actions: { install: "Installer", github: "Voir sur GitHub" },
  code: { copy: "Copier", copied: "Copié" },
  viewer: { label: "Image", enlarge: "Agrandir", close: "Fermer" },
  nav: {
    label: "Pages",
    language: "Langue",
    phone: "Depuis le téléphone",
    server: "Sur un serveur",
    accounts: "Comptes",
    "api-key": "Clé API",
    "remote-control": "vs Remote Control",
    chrome: "vs Claude in Chrome",
  },
  install: {
    title: "Installation en deux commandes",
    lead: "Lancez-les dans n’importe quel shell où `claude` fonctionne, sous Windows, macOS ou Linux. Il vous faut Claude Code 2.1.287 ou une version ultérieure (`claude --version`). Claude Desktop intègre déjà une version plus récente.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "Tapez `/afar`", body: "Faites-le dans une nouvelle session Claude Code. Dans une session déjà ouverte, tapez d’abord `/reload-plugins`. Afar vous demande comment votre téléphone doit joindre cet ordinateur : appuyez sur Entrée pour accepter le choix recommandé." },
      { title: "Scannez le QR code", body: "Utilisez l’appareil photo du téléphone. Afar s’ouvre dans le navigateur du téléphone, sans boutique d’applications ni connexion à un compte." },
      { title: "Saisissez les six chiffres", body: "Le téléphone affiche un code que vous saisissez sur l’ordinateur. Une seule association suffit : les deux appareils se reconnaissent après un redémarrage ou une mise à jour." },
    ],
    note: "Sur iPhone, ajoutez Afar à l’écran d’accueil, puis associez l’iPhone depuis cette app. Les notifications sur iPhone fonctionnent uniquement dans l’app de l’écran d’accueil. Toutes les étapes sont détaillées dans [Premiers pas](https://github.com/nk-batman21/afar/blob/main/docs/fr/getting-started.md).",
  },
  guides: {
    title: "En savoir plus sur Afar",
    items: {
      phone: "Contrôler Claude Code depuis son téléphone",
      server: "Utiliser Claude Code sur un serveur depuis son téléphone",
      accounts: "Utiliser plusieurs comptes Claude Code sur un même ordinateur",
      "api-key": "Contrôler Claude Code depuis son téléphone avec une clé API",
      "remote-control": "Comparer Afar et Claude Code Remote Control",
      chrome: "Comparer Afar et Claude in Chrome",
    },
  },
  faq: {
    title: "Questions fréquentes",
    more: "Vous trouverez d’autres réponses dans la [documentation](https://github.com/nk-batman21/afar/blob/main/docs/fr/faq.md). En cas de problème, tapez `/afar doctor` : la commande vérifie l’installation et indique quoi corriger.",
  },
  footer: {
    license: "Afar est gratuit et open source, sous licence MIT.",
    independent: "Un projet indépendant, ni créé ni approuvé par Anthropic.",
    label: "Autres liens",
    links: [
      { label: "Documentation", href: "https://github.com/nk-batman21/afar/blob/main/docs/fr/README.md" },
      { label: "Confidentialité et sécurité", href: "https://github.com/nk-batman21/afar/blob/main/docs/fr/privacy-security.md" },
      { label: "Signaler un problème", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
