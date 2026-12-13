const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/fr";

export default {
  path: "/fr/controler-claude-code-depuis-son-telephone/",
  updated: "2026-12-14",
  title: "Contrôler Claude Code depuis son téléphone | Afar",
  description: "Suivez Claude Code en direct, approuvez ses commandes, répondez et écrivez depuis votre téléphone. Sans vous y identifier, sans VPN, chiffré de bout en bout.",
  sections: [
    {
      type: "hero",
      title: "Contrôler Claude Code depuis son téléphone",
      lead: "Lancez une tâche à votre bureau, partez, et répondez à Claude depuis votre téléphone pendant que la session continue sur l’ordinateur.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "À configurer une seule fois",
      lead: "Afar est un plugin de Claude Code. Il s’exécute dans les sessions que vous lancez déjà dans un terminal, dans Claude Desktop ou sur un serveur. Il vous faut Claude Code 2.1.287 ou une version ultérieure.",
    },
    {
      type: "facts",
      title: "Ce que vous pouvez faire depuis le téléphone",
      items: [
        { title: "Suivre", body: "Les sessions en direct de chaque ordinateur associé, les réponses à mesure que Claude les écrit, les étapes des outils, les diffs, les listes de tâches, les agents en arrière-plan et les fichiers modifiés." },
        { title: "Décider", body: "Autorisez ou refusez une commande, répondez aux questions de Claude, approuvez un plan. La première réponse, du téléphone ou de l’ordinateur, fait foi." },
        { title: "Envoyer", body: "Messages, photos, fichiers jusqu’à 25 Mo et commandes slash. Le bouton d’arrêt interrompt le tour, comme Échap dans le terminal. Vous pouvez aussi dicter un message : votre propre ordinateur le transforme en texte, sans service vocal." },
        { title: "Démarrer", body: "De nouvelles sessions dans n’importe quel projet, dans un terminal ou dans Claude Desktop. Une session Claude Desktop en veille se réveille quand vous lui écrivez." },
        { title: "Régler", body: "Changez de modèle et d’effort, passez en mode Plan, consultez l’utilisation du contexte et chaque limite de votre forfait avec son jour de réinitialisation." },
        { title: "Être prévenu", body: "Une notification quand Claude a besoin de vous ou a terminé, et aucune tant que vous utilisez l’ordinateur." },
      ],
    },
    {
      type: "feature",
      title: "Approuver sans revenir à l’ordinateur",
      body: [
        "Quand Claude Code demande une autorisation, le téléphone affiche la même demande avec les choix de Claude Code, y compris « don't ask again » lorsque Claude Code propose une règle.",
        "Pour un choix qui enregistre une règle durable, il faut maintenir le doigt un court instant : un toucher accidentel ne suffit pas. Une erreur, un délai dépassé ou une connexion perdue ne valent jamais approbation : la demande reste affichée sur l’ordinateur.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "Quand vous quittez l’ordinateur",
      list: [
        "**Toutes les fenêtres sont fermées.** Tapez `/afar keep-on` et l’ordinateur reste joignable sans aucune fenêtre Claude Code ouverte. Pour annuler, tapez `/afar keep-off`.",
        "**L’ordinateur se met en veille.** Claude Code se met aussi en pause. Ce que vous envoyez entre-temps attend sous forme chiffrée et arrive au réveil. Pour une tâche longue, empêchez la mise en veille.",
        "**Le téléphone perd la connexion.** Il se reconnecte tout seul et récupère ce qu’il a manqué. La plupart des messages sont gardés un jour au maximum, une décision une semaine au maximum.",
        "**Le téléphone est perdu.** Retirez-le dans le panneau `/afar` sur l’ordinateur. Si le verrouillage de l’app est activé, Afar demande Face ID, l’empreinte ou le code après 5 minutes d’absence.",
      ],
    },
    {
      type: "prose",
      title: "Ce qui reste sur l’ordinateur",
      body: "Afar s’en tient à ce que Claude Code et Claude Desktop permettent à un plugin de faire. Certaines actions demandent donc le clavier :",
      list: [
        "Dans une session de terminal en cours, le téléphone peut uniquement activer le mode Plan. Une session Claude Desktop accepte tous les modes que Desktop propose (Claude Code 2.1.335 ou version ultérieure), mais un mode qui demande moins de confirmations doit aussi être approuvé sur l’ordinateur.",
        "Les réglages, les plugins, les serveurs MCP et la connexion avec `/login` se modifient uniquement sur l’ordinateur.",
        "Les commandes qui ouvrent un panneau dans le terminal, comme `/usage` et `/stats`, ne sont pas proposées. Le téléphone a son propre écran d’utilisation.",
      ],
      after: `Tous les écrans et toutes les limites sont décrits dans [le guide de l’app mobile](${GUIDE}/phone-app.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Comment recevoir une notification quand Claude Code attend ma réponse ou a terminé ?" },
        { docs: "Puis-je piloter depuis mon téléphone une session Claude Code ouverte dans Claude Desktop ?" },
        { docs: "Faut-il un abonnement Claude particulier pour utiliser Afar ? Une clé API suffit-elle ?" },
        { docs: "Puis-je ouvrir une session, envoyer des photos ou utiliser les commandes slash depuis mon téléphone ?" },
        { docs: "Comment arrêter Claude depuis mon téléphone s’il reste bloqué ?" },
        { docs: "Ai-je besoin d’un VPN, d’ouvrir des ports ou de disposer de mon propre serveur ?" },
      ],
    },
    { type: "guides" },
  ],
};
