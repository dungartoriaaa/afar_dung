export default {
  path: "/fr/",
  updated: "2026-12-15",
  title: "Afar for Claude Code | Pilotage mobile et tâches dans Chrome",
  description: "Afar for Claude Code est un plugin open source pour piloter Claude Code depuis un téléphone et automatiser des tâches dans son profil Chrome déjà connecté.",
  sections: [
    {
      type: "hero",
      title: "Claude Code sur téléphone. Claude dans votre Chrome.",
      lead: "Un plugin gratuit pour Claude Code. Approuvez des commandes et envoyez des messages où que vous soyez, sans vous connecter à un compte sur le téléphone.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "Ce que vous voyez sur le téléphone",
      items: [
        { picture: "home", title: "Toutes les sessions", body: "D’abord celles qui attendent votre réponse, puis les sessions récentes et les projets." },
        { picture: "approve", title: "Les commandes à approuver", body: "Acceptez ou refusez une commande sur le téléphone. La première réponse compte." },
        { picture: "thread", title: "Le travail en direct", body: "Les réponses s’affichent à mesure que Claude les écrit. Chaque modification s’affiche avec son diff." },
        { picture: "chromeSteps", title: "Les étapes dans le navigateur", body: "Le profil choisi par Claude, chaque page, chaque clic et les captures d’écran." },
      ],
      more: "Tout ce que vous pouvez faire, et ce qui reste sur l’ordinateur : [contrôler Claude Code depuis son téléphone](page:phone).",
    },
    {
      type: "showcase",
      title: "Claude travaille dans le Chrome que vous utilisez déjà",
      body: "Demandez à Claude de vérifier une page, de tester un parcours ou de remplir un formulaire. Il utilise le profil Chrome de votre choix, avec les sites où vous êtes déjà connecté.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "Pas besoin de vous reconnecter", body: "L’extension n’a pas de compte propre. Vous restez connecté à vos sites comme avant." },
        { icon: "laptop", title: "Cet ordinateur uniquement", body: "L’extension ne communique qu’avec Afar, sur le même ordinateur. Il n’y a pas de passerelle dans le cloud." },
        { icon: "tabs", title: "Son propre groupe d’onglets", body: "Chaque session a son propre groupe d’onglets. Si vous tapez dans un onglet qu’il utilise, il attend que vous le lui rendiez." },
        { icon: "password", title: "Vos mots de passe restent à vous", body: "Afar demande à Claude de vous laisser saisir les mots de passe, les codes à usage unique et les numéros de carte." },
      ],
      more: "Configuration, limites et différences avec l’extension d’Anthropic : [Afar et Claude in Chrome](page:chrome).",
    },
    {
      type: "feature",
      title: "Comptes professionnel et personnel, côte à côte",
      body: [
        "Gardez plusieurs comptes Claude Code sur un même ordinateur, chacun avec son propre dossier et sa propre connexion. Choisissez-en un au lancement d’une session, ou continuez une conversation sur l’autre compte.",
        "Comment ça marche : [plusieurs comptes Claude Code](page:accounts).",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "Le serveur intermédiaire ne peut pas lire vos sessions",
      body: "Le téléphone et l’ordinateur établissent chacun une connexion sortante vers un relais. Il n’y a donc ni port ouvert ni VPN. Les messages sont chiffrés à un bout et déchiffrés uniquement à l’autre.",
      phone: { title: "Votre téléphone", body: "Associé une seule fois, avec un QR code et six chiffres. Vous pouvez le retirer à tout moment depuis l’ordinateur." },
      relay: { title: "Le relais", body: "Il voit les adresses IP, le moment des échanges, la taille des messages et quel téléphone communique avec quel ordinateur. Il ne voit jamais vos messages, les réponses de Claude, les noms de fichiers ni les titres des sessions." },
      computer: { title: "Votre ordinateur", body: "Claude Code y tourne comme avant. Afar ne lit, n’envoie et ne relaie jamais vos jetons Claude ni vos clés API." },
      after: "Le relais peut être réservé à votre usage : sur votre ordinateur avec Tailscale Funnel (recommandé), sur votre compte Cloudflare gratuit ou sur votre propre serveur. Le relais partagé d’Afar est expérimental et sert à faire un essai rapide. [Comparer les relais](https://github.com/nk-batman21/afar/blob/main/docs/fr/relays.md).",
    },
    { type: "guides", title: "Quel est votre cas ?" },
    {
      type: "faq",
      items: [
        { docs: "Combien ça coûte ?" },
        { docs: "Faut-il un compte ?" },
        { docs: "Quelles versions de Claude Code sont prises en charge ?" },
        { docs: "Puis-je laisser un ordinateur tourner plusieurs jours et n’utiliser que mon téléphone ?" },
        { docs: "Dois-je apprendre les commandes d’Afar ?" },
        { docs: "Qu’est-ce qui est testé, et où ?" },
      ],
    },
  ],
};
