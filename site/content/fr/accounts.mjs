const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/fr/plusieurs-comptes-claude-code/",
  updated: "2026-12-14",
  title: "Utiliser plusieurs comptes sur un poste | Afar for Claude Code",
  description: "Comptes Claude Code professionnel et personnel sur un même ordinateur, chacun avec son dossier et sa connexion. Choisissez-en un par session, même sur mobile.",
  sections: [
    {
      type: "hero",
      title: "Plusieurs comptes Claude Code sur un même ordinateur",
      lead: "Séparez l’usage professionnel et l’usage personnel. Chaque compte a son propre dossier et sa propre connexion, et vous en choisissez un pour chaque session.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "Ce que vous pouvez faire",
      items: [
        { title: "Ajouter un compte", body: "Tapez `/afar account add Personal`. Afar crée un dossier de profil et ouvre un terminal avec ce profil, où vous vous connectez avec `/login`." },
        { title: "Ouvrir un projet avec ce compte", body: "`/afar account Personal` reprend une conversation transférable dans un nouveau terminal avec ce compte. La session initiale se termine après la reprise. Si nécessaire, connectez-vous avec `/login` dans le nouveau terminal." },
        { title: "Le demander avec vos mots", body: "Dites à Claude « ouvre ce projet avec mon compte personnel ». Vous n’avez aucune commande à retenir." },
        { title: "Tout voir au même endroit", body: "`/afar dashboard` ouvre sur cet ordinateur une page avec tous les comptes, les sessions en direct de chacun et le compte utilisé par les nouvelles sessions lancées depuis votre téléphone." },
      ],
    },
    {
      type: "feature",
      title: "Choisir le compte sur le téléphone",
      body: [
        "Quand vous lancez une session depuis le téléphone, choisissez Claude Desktop ou un terminal avec l’un de vos comptes. La liste des sessions indique le compte utilisé par chacune.",
        "Pour ajouter un compte et vous y connecter, il faut passer par l’ordinateur.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "Comment les comptes restent séparés",
      list: [
        "Chaque compte a son propre dossier de profil, par exemple `~/.claude-profiles/personal`, avec sa connexion, ses réglages et ses conversations.",
        "Vous vous connectez avec la commande `/login` de Claude Code. Afar ne lit, ne copie et ne transmet jamais ces identifiants.",
        "Pour que vous puissiez distinguer les comptes, Afar affiche l’adresse e-mail et l’organisation que Claude Code a enregistrées pour chacun.",
        "Si vous retirez un compte d’Afar, son dossier et sa connexion restent en place.",
      ],
      after: "Cette fonction est faite pour des comptes qui sont les vôtres, par exemple celui que fournit votre employeur et celui que vous payez vous-même. Chacun garde son abonnement, ses limites et ses conditions.",
    },
    {
      type: "feature",
      title: "Continuer une conversation sur l’autre compte",
      body: [
        "Vous avez commencé avec le mauvais compte ? `/afar sessions` affiche les conversations de vos autres comptes, et vous pouvez en reprendre une sur le compte actuel. Sur le téléphone, ouvrez les options de la session et choisissez **Continuer sur un autre compte**.",
      ],
      list: [
        "**Copier** laisse l’original où il est.",
        "**Déplacer** supprime l’original après vérification de la copie et conserve une sauvegarde. Une session encore en cours peut seulement être copiée.",
        "Avant de sortir une conversation du compte d’une organisation, Afar vous demande confirmation.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "Ce que Claude Code fait tout seul",
      body: [
        `Claude Code sait déjà séparer les comptes : si vous le lancez avec \`CLAUDE_CONFIG_DIR\` défini sur un autre dossier, ce dossier a sa propre connexion ([documentation de Claude Code](${DOCS}/authentication#log-in-with-multiple-accounts)). Si un alias dans votre shell vous suffit, vous n’avez pas besoin d’Afar pour cela.`,
        "Afar s’appuie sur les mêmes dossiers. Il ajoute la liste des comptes, le changement de compte dans un projet, le choix sur le téléphone et le transfert d’une conversation d’un compte à l’autre.",
      ],
    },
    {
      type: "install",
      lead: "Lancez-les dans n’importe quel shell où `claude` fonctionne. Il vous faut Claude Code 2.1.287 ou une version ultérieure. Une fois Afar installé, tapez `/afar account` pour voir vos comptes.",
    },
    {
      type: "faq",
      items: [
        { docs: "Comment utiliser plusieurs comptes Claude Code sur un même ordinateur et passer de l’un à l’autre ?" },
        { docs: "Comment transférer une conversation vers un autre compte Claude Code ?" },
        { q: "Faut-il associer le téléphone une fois par compte ?", a: "Non. Les comptes que vous ouvrez depuis Afar appartiennent au même ordinateur : une seule association suffit pour tous, et leurs sessions figurent dans une même liste. Un profil que vous lancez à la main avec `CLAUDE_CONFIG_DIR`, et où Afar est installé, compte comme un ordinateur distinct et s’associe séparément." },
        { q: "Puis-je ajouter un compte depuis mon téléphone ?", a: "Non. La connexion se fait sur l’ordinateur, avec la commande `/login` de Claude Code. Ensuite, vous pouvez choisir depuis le téléphone le compte des nouvelles sessions." },
        { docs: "Faut-il un abonnement Claude particulier pour utiliser Afar ? Une clé API suffit-elle ?" },
      ],
    },
    { type: "guides" },
  ],
};
