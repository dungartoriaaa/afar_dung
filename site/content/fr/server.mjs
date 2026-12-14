const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/fr";

export default {
  path: "/fr/claude-code-sur-un-serveur/",
  updated: "2026-12-15",
  title: "Piloter une session après fermeture SSH | Afar for Claude Code",
  description: "Lancez Claude Code dans tmux sur un serveur Linux via SSH. Fermez SSH et gardez la main depuis votre téléphone ou votre navigateur, sans VPN.",
  sections: [
    {
      type: "hero",
      title: "Claude Code sur un serveur, depuis son téléphone",
      lead: "Lancez Claude Code dans tmux sur le serveur. Une fois SSH fermé, pilotez la session depuis votre téléphone ou votre navigateur.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "À quoi ça sert",
      body: [
        "Une tâche longue a sa place sur une machine qui reste allumée. Mais une demande d’autorisation dans une fenêtre SSH bloque le travail jusqu’à ce que quelqu’un revienne devant cette fenêtre.",
        "Avec Afar sur le serveur, la demande arrive sur votre téléphone. La session continue même quand l’ordinateur portable est fermé. Vous lisez, répondez et envoyez le message suivant où que vous soyez.",
        "Le serveur établit uniquement des connexions sortantes. Il reste donc joignable derrière un NAT, sans port ouvert ni VPN.",
      ],
    },
    {
      type: "install",
      title: "La méthode rapide : SSH et tmux",
      lead: "Connectez-vous au serveur et installez-y Afar. Il faut Claude Code 2.1.287 ou une version ultérieure sur le serveur, et `tmux` pour que la session reste ouverte après la fermeture de la fenêtre SSH.",
      steps: [
        { title: "Lancez Claude Code dans `tmux`", body: "Exécutez `tmux new -s afar`, puis `claude`. Pour y revenir plus tard, exécutez `tmux attach -t afar`." },
        { title: "Tapez `/afar`", body: "Scannez le QR code affiché dans le terminal et saisissez les six chiffres. Pour un navigateur, `/afar pair link` affiche plutôt un lien à usage unique." },
        { title: "Fermez la fenêtre SSH", body: "La session continue de tourner sur le serveur et vous gardez la main depuis votre téléphone." },
      ],
      note: "Chaque personne se connecte sur le serveur avec son propre compte Claude. Afar n’a jamais accès à ces identifiants, ne les conserve pas et ne les transmet pas.",
    },
    {
      type: "prose",
      title: "Un serveur toujours prêt",
      body: "Pour un serveur utilisé uniquement depuis un navigateur ou un téléphone, il existe un script d’installation pour Ubuntu 22.04, Ubuntu 24.04 et Debian 12. Lancez-le avec le compte de la personne qui utilisera le serveur, pas en root :",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "Il installe `curl`, `tmux`, Claude Code et le plugin Afar s’ils manquent.",
        "Il maintient Claude Code en arrière-plan grâce à un service utilisateur systemd qui démarre avec le serveur.",
        "Il affiche un lien d’association à usage unique valable 10 minutes au maximum.",
      ],
      after: `Vous pouvez le relancer sans risque : il ne répare alors que ce qui manque. Plusieurs serveurs, relais d’équipe, installation à partir du code source : tout est dans [le guide des serveurs](${GUIDE}/server.md).`,
    },
    {
      type: "facts",
      title: "Les autres solutions, et quand les préférer",
      body: "Claude Code a ses propres solutions pour les machines distantes, et elles ne demandent aucun plugin.",
      items: [
        { title: "Claude Desktop via SSH", body: `Claude Desktop peut [exécuter des sessions sur une machine distante](${DOCS}/desktop#ssh-sessions), avec l’app comme interface. Un bon choix si vous travaillez sur un ordinateur où Claude Desktop est installé.` },
        { title: "Remote Control sur le serveur", body: `Lancez \`claude\` [dans tmux ou screen](${DOCS}/remote-control#limitations) et ouvrez la session dans l’app Claude. Un bon choix si vous avez un abonnement Claude. [La comparaison](page:remote-control) donne les détails.` },
        { title: "Sessions dans le cloud", body: `Claude Code peut aussi [s’exécuter dans le cloud](${DOCS}/claude-code-on-the-web). Un bon choix si le dépôt est sur GitHub et que le travail n’a besoin de rien sur votre propre serveur.` },
        { title: "Afar", body: "Un bon choix si vous voulez un téléphone ou n’importe quel navigateur comme écran, aucune app à installer et un relais qui peut être le vôtre." },
      ],
    },
    {
      type: "prose",
      title: "Pour une équipe",
      body: "Une équipe peut relier ses serveurs à son propre relais, sur un domaine ou sur un réseau privé. Chaque personne garde son propre compte sur le serveur et sa propre connexion à Claude.",
      list: [
        "La clé d’accès du relais contrôle la création de nouvelles salles. Le téléphone n’en a pas besoin.",
        "Les messages de session sont chiffrés de bout en bout. Même sur un réseau privé, HTTP transmet la clé du relais en clair.",
        "Utilisez HTTPS pour protéger la clé, recevoir les notifications, installer l’application sur l’écran d’accueil et la verrouiller par Face ID ou empreinte digitale.",
      ],
      after: `Commencez par [héberger votre propre relais sur un serveur](${GUIDE}/self-hosted-relay.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Puis-je utiliser depuis mon téléphone une session Claude Code ouverte en SSH sur un serveur sans écran ?" },
        { docs: "Ai-je besoin d’un VPN, d’ouvrir des ports ou de disposer de mon propre serveur ?" },
        { q: "Afar fonctionne-t-il sur un serveur sans systemd ?", a: "Oui. Le script d’installation lance alors lui-même Claude Code en arrière-plan et ajoute une ligne `@reboot` à la crontab de la personne. Il installe les paquets uniquement avec apt. Sur une autre distribution Linux, installez donc d’abord `curl` et `tmux`." },
        { q: "Que se passe-t-il si quelqu’un d’autre ouvre le lien d’association ?", a: "Ouvrir le lien ne suffit pas. La première personne qui clique sur **Associer ce navigateur** avant l’expiration peut utiliser Claude Code sur le serveur. Envoyez le lien en privé. Retirez tout appareil inconnu." },
        { docs: "Que devient ma session Claude Code si mon téléphone perd la connexion ?" },
      ],
    },
    { type: "guides" },
  ],
};
