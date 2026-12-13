# Questions fréquentes sur Claude Code depuis un téléphone et dans Chrome

<sub>[English](../faq.md) · [Tiếng Việt](../vi/faq.md) · [简体中文](../zh-CN/faq.md) · [日本語](../ja/faq.md) · [한국어](../ko/faq.md) · [Español](../es/faq.md) · [Português (Brasil)](../pt-BR/faq.md) · [Deutsch](../de/faq.md) · **Français**</sub>

Comment utiliser Claude Code loin de son ordinateur ou lui faire utiliser son navigateur habituel ? Voici les réponses aux questions courantes sur Afar, avec des liens vers les guides détaillés.

## Depuis un téléphone

### Comment autoriser une action de Claude Code depuis mon téléphone ?

Installez Afar et associez votre téléphone une fois en suivant le guide [Premiers pas](getting-started.md). À chaque demande, le téléphone affiche les choix proposés par Claude Code, y compris « Yes, and don't ask again for ... » lorsque Claude Code propose une règle pour cette demande. Vous pouvez répondre sur le téléphone ou sur l’ordinateur. La première réponse est prise en compte. Une erreur ou un délai dépassé ne donne jamais lieu à une autorisation automatique. Vous pouvez aussi répondre aux questions de Claude et approuver ses plans depuis le téléphone. Consultez la section [Demandes d’autorisation](phone-app.md#demandes-dautorisation).

### Comment recevoir une notification quand Claude Code attend ma réponse ou a terminé ?

Afar envoie une notification au téléphone associé quand Claude attend une décision ou termine un tour. Pendant que vous utilisez l’ordinateur, le téléphone ne vous notifie pas. L’app mobile doit utiliser HTTPS. Sur iPhone, il faut également iOS 16.4 ou une version ultérieure. Ajoutez l’app à l’écran d’accueil, puis ouvrez-la depuis son icône pour associer votre téléphone une fois. Consultez la section [Notifications](phone-app.md#notifications).

### Puis-je piloter depuis mon téléphone une session Claude Code ouverte dans Claude Desktop ?

Oui. Afar fonctionne dans les sessions Claude Code ouvertes dans un terminal comme dans Claude Desktop. Le téléphone affiche les deux. Tant que Claude Desktop reste ouvert, un message suffit à réveiller une session en veille.

### Faut-il un abonnement Claude particulier pour utiliser Afar ? Une clé API suffit-elle ?

Afar est gratuit et n’a pas d’abonnement propre. Il n’accède ni aux identifiants de connexion de Claude Code, ni à ses jetons, ni à ses clés API. Il fonctionne dans Claude Code. Un message envoyé depuis le téléphone utilise donc la même authentification que si vous le saisissiez sur l’ordinateur.

### Existe-t-il une alternative à Remote Control de Claude Code ?

Afar en est une. Remote Control nécessite un abonnement Claude, n’accepte pas les clés API et passe par votre compte Claude : la session apparaît donc sur tous les appareils connectés à ce compte ([documentation de Claude Code](https://code.claude.com/docs/en/remote-control)). Afar associe votre téléphone à un seul ordinateur avec un QR code et un code à 6 chiffres, sans connexion à Claude sur le téléphone. Les messages sont chiffrés de bout en bout et transitent par un relais que vous pouvez héberger vous-même. Vous pouvez aussi utiliser les deux.

### Puis-je ouvrir une session, envoyer des photos ou utiliser les commandes slash depuis mon téléphone ?

Oui. Dans **Nouvelle session**, choisissez le dossier, le modèle et le mode d’autorisation. Le bouton plus permet de joindre une photo ou un fichier. Tapez `/` pour afficher les commandes intégrées utilisables sur téléphone ainsi que les commandes et les skills que vous ou votre projet avez ajoutés. Consultez le guide de [l’app mobile](phone-app.md).

### Puis-je approuver un plan ou passer en mode Plan depuis mon téléphone ?

Oui. Vous pouvez approuver le plan de Claude depuis le téléphone. Pour effacer le contexte ou choisir Ultraplan au moment de l’approbation, utilisez l’ordinateur. Dans une session de terminal, vous pouvez activer le mode **Plan** depuis le téléphone. Si vous utilisez Claude Code 2.1.335 ou une version ultérieure dans Claude Desktop, vous pouvez choisir n’importe lequel des modes proposés pour cette session. Si le nouveau mode demande moins de confirmations, confirmez le changement sur le téléphone, puis approuvez-le sur l’ordinateur.

### Comment arrêter Claude depuis mon téléphone s’il reste bloqué ?

Appuyez sur le bouton d’arrêt pour interrompre le tour en cours, comme avec Échap dans le terminal. Les commandes que Claude a lancées en arrière-plan continuent de s’exécuter. Le panneau [Agents](phone-app.md#agents) permet de consulter la sortie de chaque commande et de l’arrêter.

### Comment accéder à Claude Code à distance après avoir fermé toutes ses fenêtres ?

Tapez `/afar keep-on` ou demandez à Claude de « laisser tourner pendant mon absence ». Même avec toutes les fenêtres de Claude Code fermées, vous pourrez démarrer ou reprendre une session depuis votre téléphone. Veillez à ce que l’ordinateur reste éveillé. S’il se met en veille, Claude Code se met en pause et les messages attendent sous forme chiffrée jusqu’au réveil. Consultez le guide pour [garder l’ordinateur accessible](getting-started.md#garder-lordinateur-joignable).

### Que devient ma session Claude Code si mon téléphone perd la connexion ?

Le téléphone se reconnecte automatiquement et récupère les nouveaux messages. Les messages qui lui sont envoyés pendant qu’il est hors ligne sont conservés dans une boîte aux lettres chiffrée. La plupart y restent au maximum un jour, et les demandes qui attendent votre décision, une semaine au maximum. La conversation reste sur l’ordinateur, ce qui permet de charger les anciens messages quand vous faites défiler la conversation vers le haut. Plusieurs téléphones et navigateurs peuvent suivre les sessions d’un même ordinateur en même temps. Consultez [Confidentialité et sécurité](privacy-security.md).

### Puis-je utiliser depuis mon téléphone une session Claude Code ouverte en SSH sur un serveur sans écran ?

Oui. Installez Afar sur le serveur et lancez Claude Code dans `tmux`. Tapez `/afar` et scannez le code QR affiché dans le terminal, ou associez un navigateur à l’aide d’un lien. Vous pouvez ensuite fermer la fenêtre SSH. La session continue de tourner et vous gardez la main depuis le téléphone. Consultez [Serveurs via SSH](server.md).

### Ai-je besoin d’un VPN, d’ouvrir des ports ou de disposer de mon propre serveur ?

Non. L’ordinateur établit uniquement des connexions sortantes vers un relais qui transmet les messages chiffrés sans pouvoir les lire. Vous pouvez héberger votre relais sur votre ordinateur avec Tailscale Funnel, sur votre compte Cloudflare ou sur votre serveur. Dans les trois cas, vous en avez l’usage exclusif. Le relais partagé d’Afar est expérimental et permet de faire un essai rapide. Consultez [Relais](relays.md).

## Dans votre navigateur Chrome

### Comment utiliser mon profil Chrome déjà connecté avec Claude Code ?

Demandez à Claude de « connecter mon Chrome » ou tapez `/afar chrome connect`. Dans chaque profil que vous souhaitez utiliser, activez le **Mode développeur** et chargez l’extension Afar Browser Link une fois. Claude peut ensuite travailler sur les sites où vous êtes déjà connecté dans ce profil. Vous n’avez ni à vous reconnecter ni à créer de compte pour l’extension. Consultez le guide [Chrome](chrome.md).

### Existe-t-il une alternative à Claude in Chrome sans connexion supplémentaire ?

Oui, le contrôle de Chrome par Afar. Claude in Chrome nécessite un abonnement Claude, et son extension se connecte avec le même compte claude.ai que Claude Code ([documentation de Claude Code](https://code.claude.com/docs/en/chrome)). L’extension d’Afar n’a pas de compte : elle ne communique qu’avec Claude Code sur le même ordinateur, dans le profil Chrome que vous indiquez. Il faut Claude Code 2.1.328 ou une version ultérieure.

### Comment choisir le profil Chrome que Claude utilise ?

Indiquez le nom du profil, par exemple « utilise mon profil Travail ». Il devient le profil par défaut sur cet ordinateur. Claude indique dans la session quel profil il a choisi.

### Plusieurs sessions peuvent-elles utiliser Chrome en même temps sans mélanger leurs onglets ?

Oui. Chaque session dispose de son propre groupe d’onglets. Claude ne déplace pas vos onglets et ne les ferme qu’à votre demande. Si vous commencez à écrire dans un onglet que Claude utilise, il attend que vous lui rendiez la main.

### Afar fonctionne-t-il avec Microsoft Edge ou Brave ?

Afar a été testé dans Google Chrome. Son programme auxiliaire s’enregistre aussi auprès de Microsoft Edge et de Brave. Il est possible d’y charger l’extension en suivant les mêmes étapes en mode développeur, mais ces deux navigateurs n’ont pas encore été testés.

### Comment empêcher Claude d’effectuer une action risquée dans mon navigateur ?

Claude a pour consigne de vous laisser saisir les mots de passe, les codes à usage unique et les numéros de carte. Activez le **Mode prudent** pour le profil. Afar vous demandera alors confirmation avant que Claude ouvre un nouveau site ou clique pour payer, envoyer ou supprimer quelque chose, et refusera d’écrire dans ces champs. La fenêtre de l’extension comporte aussi un bouton qui arrête immédiatement Claude dans ce navigateur.

## Comptes

### Comment utiliser plusieurs comptes Claude Code sur un même ordinateur et passer de l’un à l’autre ?

Tapez `/afar account add Personal` pour ajouter un compte. Chaque compte conserve sa propre connexion et ses réglages. Tapez `/afar account Personal` pour ouvrir un terminal dans le même projet avec ce compte, ou demandez à Claude d’« ouvrir ce projet avec mon compte personnel ». Consultez [Comptes](accounts.md).

### Comment transférer une conversation vers un autre compte Claude Code ?

Tapez `/afar sessions` pour afficher les conversations de vos autres comptes. Choisissez-en une pour la copier ou la déplacer vers le compte actuel. Sur le téléphone, ouvrez les options de la session et sélectionnez **Continuer sur un autre compte**.

## Toujours bloqué ?

Lancez `/afar doctor` ou consultez le guide de [dépannage](troubleshooting.md).
