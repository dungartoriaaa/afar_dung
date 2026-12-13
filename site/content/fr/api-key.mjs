// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/fr/claude-code-a-distance-avec-une-cle-api/",
  updated: "2026-12-14",
  title: "Contrôler Claude Code à distance avec une clé API | Afar",
  description: "Claude Code avec une clé API ou votre ANTHROPIC_BASE_URL, suivi depuis le téléphone. Ce qui exige ou non une connexion à claude.ai, et ce qui a été testé.",
  sections: [
    {
      type: "hero",
      title: "Contrôler Claude Code depuis son téléphone avec une clé API",
      lead: "Afar s’exécute dans Claude Code et ne touche pas à sa connexion. Il fonctionne donc aussi avec une clé API ou votre propre URL de base.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "Ce qui exige une connexion à claude.ai",
      body: "Claude Code a son propre contrôle à distance et sa propre liaison avec Chrome. Les deux passent par un compte claude.ai, et certaines configurations ne peuvent donc pas les utiliser.",
      list: [
        `**Remote Control** nécessite un abonnement Pro, Max, Ultra, Team ou Enterprise. Les clés API ne sont pas prises en charge. Il n’est pas non plus disponible sur Amazon Bedrock, Agent Platform de Google Cloud ou Microsoft Foundry, ni quand \`ANTHROPIC_BASE_URL\` pointe vers un autre hôte, comme une passerelle LLM ([prérequis](${DOCS}/remote-control#requirements)).`,
        `**Claude in Chrome** nécessite un abonnement Claude payant et une connexion avec \`/login\`. Avec une clé API, il reste désactivé, et il n’est pas disponible non plus via ces fournisseurs cloud ([prérequis](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "Si vous avez un abonnement Claude, ils peuvent vous suffire. Les comparaisons avec [Remote Control](page:remote-control) et [Claude in Chrome](page:chrome) précisent dans quels cas.",
    },
    {
      type: "facts",
      title: "Ce qu’Afar demande à la place",
      items: [
        { title: "Claude Code, quelle que soit sa connexion", body: `Afar est un plugin qui s’exécute dans Claude Code, et les plugins de ce type [fonctionnent quel que soit le fournisseur du modèle](${DOCS}/plugins/mods/overview#where-mods-run). Un message envoyé depuis votre téléphone est traité comme si vous l’aviez tapé sur l’ordinateur.` },
        { title: "Un relais joignable par votre téléphone", body: "Votre propre ordinateur avec Tailscale Funnel, votre compte Cloudflare ou votre propre serveur. Il transporte des messages chiffrés et ne peut pas les lire." },
        { title: "Rien de votre clé", body: "Afar ne lit, n’envoie et ne relaie jamais de clés API, et il n’appelle lui-même aucun modèle." },
      ],
    },
    {
      type: "prose",
      title: "Ce qui a été testé",
      list: [
        "**Votre propre URL de base :** testée le 14 décembre 2026 avec Claude Code 2.1.346 sous Linux. `ANTHROPIC_BASE_URL` et `ANTHROPIC_AUTH_TOKEN` pointaient vers un serveur de test jouant le rôle du fournisseur, avec un nom de modèle qui n’est pas celui de Claude. Afar s’est installé, le téléphone a été associé, un message envoyé depuis le téléphone a reçu une réponse, et une commande en attente d’approbation s’est affichée sur le téléphone.",
        `**Amazon Bedrock, Agent Platform de Google Cloud et Microsoft Foundry :** pas encore testés. Afar ne communique jamais avec le fournisseur du modèle, il devrait donc fonctionner de la même façon. Si ce n’est pas le cas, merci d’[ouvrir un ticket](${ISSUES}).`,
        "**Chrome :** la liaison d’Afar avec votre Chrome n’utilise pas de compte non plus. Il faut Claude Code 2.1.328 ou une version ultérieure et l’extension Afar Browser Link ([comment ça marche](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "Lancez-les dans n’importe quel shell où `claude` fonctionne, avec les variables d’environnement que vous utilisez déjà. Il vous faut Claude Code 2.1.287 ou une version ultérieure.",
    },
    {
      type: "feature",
      title: "Ensuite, utilisez-le depuis votre téléphone",
      body: [
        "Suivez chaque session en direct, approuvez ou refusez une commande avec les choix de Claude Code, répondez à ses questions, envoyez le message suivant ou arrêtez Claude.",
        "Tout ce que vous pouvez faire depuis le téléphone est décrit dans [Contrôler Claude Code depuis son téléphone](page:phone).",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Faut-il un abonnement Claude particulier pour utiliser Afar ? Une clé API suffit-elle ?" },
        { docs: "Existe-t-il une alternative à Remote Control de Claude Code ?" },
        { q: "Ma passerelle voit-elle quelque chose d’Afar ?", a: "Uniquement les requêtes que Claude Code envoie lui-même. Les échanges entre votre téléphone et votre ordinateur passent par le relais de votre choix, chiffrés de bout en bout, et jamais par le fournisseur du modèle." },
        { docs: "Ai-je besoin d’un VPN, d’ouvrir des ports ou de disposer de mon propre serveur ?" },
        { docs: "Existe-t-il une alternative à Claude in Chrome sans connexion supplémentaire ?" },
      ],
    },
    { type: "guides" },
  ],
};
