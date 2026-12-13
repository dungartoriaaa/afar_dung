// Every picture the French pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-fr-light.webp`, dark: `screens/${name}-fr-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "Afar dans un navigateur de bureau : les sessions par projet dans une barre latérale, et une session Claude Code ouverte qui demande l’autorisation d’exécuter npm run migrate:dev." },
  home: { ...screen("home"), isPhone: true, alt: "L’écran d’accueil d’Afar sur un téléphone : deux sessions sous « À traiter », puis les sessions récentes et les projets." },
  approve: { ...screen("approve"), isPhone: true, alt: "Un téléphone affiche « Exécuter cette commande ? » pour npm run migrate:dev, avec trois choix : « Yes », « Yes, and don't ask again » et « No »." },
  thread: { ...screen("thread"), isPhone: true, alt: "La même session après « Yes » : la migration est exécutée, deux tâches sur quatre sont terminées et la réponse de Claude s’affiche en continu." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "Une session sur un téléphone : Claude a choisi le profil Chrome Work, ouvert example.com/pricing, pris une capture d’écran et cliqué sur « Yearly »." },
  server: { ...screen("server"), isPhone: true, alt: "Afar sur un téléphone, avec les sessions d’un ordinateur nommé build-server. Deux d’entre elles attendent une réponse." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "Lancement d’une session sur un téléphone : Claude Desktop, Terminal avec le compte Work, Terminal avec le compte Personal ou VS Code." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "Continuer sur un autre compte : la session utilise Work, et vous pouvez choisir Personal." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "Copier ou déplacer : les deux comptes gardent la conversation, ou elle est déplacée une fois la session terminée sur l’ordinateur." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "La page « Accounts » du tableau de bord d’Afar : Claude Desktop, Personal et Work, chacun avec son adresse e-mail, son dossier et ses sessions en direct, puis « Add account » et « Move sessions ».",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome avec un groupe d’onglets bleu nommé « Check pricing », qui contient les deux onglets de Claude, et la fenêtre Afar Browser Link à l’état « Connecté ». À côté, la même session sur un téléphone détaille chaque étape dans le navigateur.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "La fenêtre Afar Browser Link : état « Connecté », groupes d’onglets de Claude par session, Accès complet à DevTools, Mode prudent et Arrêter Claude dans ce navigateur." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "La fenêtre de l’extension sur un onglet que vous avez ouvert : choisissez la session « Fix checkout flow », puis « Laisser Claude utiliser cet onglet »." },
};
