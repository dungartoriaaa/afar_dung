<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Icône d’Afar">

# Afar

### Claude Code sur votre téléphone. Claude dans votre propre Chrome.

Suivez vos sessions en direct, approuvez les appels d’outils et envoyez des messages où que vous soyez.<br>
Laissez Claude travailler dans les profils Chrome où vos comptes sont déjà connectés.<br>
Pas besoin de vous identifier sur le téléphone ni de vous reconnecter dans Chrome. Gratuit et open source, avec chiffrement de bout en bout.

[![Licence MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#faq)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#premiers-pas)
[![9 langues](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../fr/phone-app.md)

<sub>[English](../../README.md) · [Tiếng Việt](README.vi.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Deutsch](README.de.md) · **Français**</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="Afar dans un navigateur de bureau et sur un téléphone. Les deux affichent la même session Claude Code sur DEV-LAPTOP avec deux tâches cochées sur quatre, une modification de src/cart.ts et la question « Exécuter cette commande ? » pour npm run migrate:dev. Les choix sont « Oui », « Oui, et ne plus demander » et « Non ».">
</picture>

**[Premiers pas](#premiers-pas)** · [Contrôle à distance](#piloter-claude-code-depuis-votre-téléphone) · [Chrome](#claude-dans-votre-propre-chrome) · [Confidentialité](#confidentialité-et-sécurité) · [Documentation](../fr/README.md) · [FAQ](#faq) · [Site web](https://nk-batman21.github.io/afar/fr/)

</div>

<br>

## Pourquoi Afar

- **Les sessions que vous utilisez déjà.** Afar est un plugin de Claude Code. Vous n’avez aucune autre app à ouvrir. Il s’exécute dans les sessions que vous lancez dans un terminal, dans Claude Desktop ou sur un serveur via SSH.
- **Pas besoin de vous identifier sur le téléphone ni de vous reconnecter dans Chrome.** Aucun compte Afar à créer. Il suffit d’associer le téléphone à votre ordinateur. Claude Code reste connecté comme avant. Claude utilise votre profil Chrome habituel et retrouve vos sessions déjà ouvertes sur les sites que vous utilisez. L’extension n’a pas de compte propre.
- **Association avec votre ordinateur.** Scannez le code QR et saisissez six chiffres sur l’ordinateur. Seuls les téléphones et navigateurs que vous autorisez voient les sessions de cet ordinateur.
- **Chiffrement de bout en bout.** Les messages, les réponses, les noms de fichiers et les titres sont chiffrés sur votre ordinateur. Le relais transmet ces données chiffrées.
- **Sans port ouvert ni VPN.** L’ordinateur établit uniquement des connexions sortantes. Il reste ainsi joignable, que ce soit un portable chez vous ou un serveur derrière un NAT.
- **Votre navigateur, sur votre ordinateur.** Claude travaille dans vos propres profils Chrome sur cet ordinateur, dans son groupe d’onglets, sans passerelle dans le cloud.

## Piloter Claude Code depuis votre téléphone

Lancez une tâche longue sur votre ordinateur et poursuivez-la depuis votre téléphone quand vous vous absentez. Le téléphone affiche en direct ce que montre le terminal. Quand Claude Code pose une question, vous retrouvez les mêmes choix.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="Courte animation en boucle. Claude poursuit son travail sur l’ordinateur tandis que la même session défile sur le téléphone. Une commande se met en attente et reçoit l’autorisation depuis le téléphone.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="Sur l’accueil de DEV-LAPTOP, deux sessions figurent sous « À traiter » et cinq sous « Récentes ». Le projet site est déplié. En bas, un champ permet de démarrer une session."><br><b>Toutes les sessions en direct.</b> Pour chaque ordinateur associé, les sessions qui attendent votre intervention passent en premier. Les sessions récentes suivent, regroupées par projet.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="Une session en cours affiche un plan, un bloc de code, un fichier modifié (+6 -4), une migration exécutée, deux tâches cochées sur quatre et la réponse de Claude qui s’affiche en continu."><br><b>Suivez le travail de Claude.</b> Les réponses s’affichent au fil de l’écriture. Chaque étape indique l’action effectuée et les diffs montrent les modifications apportées aux fichiers.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="Une demande d’autorisation s’affiche pour npm run migrate:dev. Touchez « Oui » pour autoriser la commande une fois, maintenez le deuxième choix pour mémoriser la règle dans ce projet ou choisissez « Non »."><br><b>Donnez votre autorisation à distance.</b> Retrouvez les choix de Claude Code tels qu’ils sont formulés dans sa demande. Le téléphone ou l’ordinateur qui répond en premier décide.</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="Le menu + de la zone de saisie propose « Ajouter une photo », « Ajouter un fichier » (enregistré dans uploads/ du dossier du projet) et « Commandes / »."><br><b>Joignez des photos et des fichiers.</b> Les pièces jointes peuvent atteindre 25 Mo et sont enregistrées dans <code>uploads/</code> dans le projet. Tapez <code>/</code> pour accéder aux commandes.</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="Le menu des modèles affiche « Par défaut (recommandé) » avec Opus 5.5, Opus 5.5 coché, Fable 5.2, Sonnet 5.5 et Haiku 5.5. Sous « Autres modèles » figurent Opus 5.5 1M et « Opus en mode Plan »."><br><b>Les mêmes réglages.</b> Modèle, effort et mode d’autorisation, utilisation du contexte et limites de votre forfait avec leurs jours de réinitialisation.</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="L’écran « Où commencer » sur DEV-LAPTOP propose de choisir un dossier, de créer un « Nouveau dossier » ou de sélectionner un projet dans la liste, avec son chemin."><br><b>Démarrez de nouvelles sessions.</b> Choisissez un projet ou un dossier, sélectionnez un mode et joignez des fichiers au premier message. Une session Claude Desktop en veille se réveille quand vous tapez.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="Afar dans un navigateur de bureau. Les sessions sont regroupées par projet dans la barre latérale. La session ouverte au centre attend l’autorisation d’exécuter une commande. À droite, le panneau « Environnement » affiche le contexte et les limites, la liste des tâches, les fichiers modifiés et les actions de session.">
</picture>

<p align="center"><sub>Sur grand écran, Afar adopte la disposition d’une app de bureau. Les sessions sont dans une barre latérale, la conversation au centre, l’environnement et les fichiers à droite.</sub></p>

### Ce que vous pouvez faire

| | |
| --- | --- |
| **Suivre** | Liste des sessions en direct par ordinateur, réponses en continu, étapes des outils, diffs, listes de tâches, agents et commandes en arrière-plan, fichiers modifiés. Les messages plus anciens se chargent quand vous remontez. |
| **Décider** | Autorisez ou refusez avec les choix de Claude Code, y compris l’option « Ne plus demander ». Répondez aux questions de Claude et approuvez ses plans. Une erreur ou un délai dépassé n’entraîne aucune approbation. |
| **Envoyer** | Messages, photos, fichiers et commandes slash. **Arrêter le tour en cours** équivaut à appuyer sur Échap dans le terminal. Les messages envoyés pendant que Claude travaille sont mis en attente, comme ceux que vous tapez dans le terminal. Vous pouvez aussi dicter un message, que votre propre ordinateur transforme en texte, et écouter une réponse à voix haute. |
| **Démarrer et gérer** | Créez des sessions dans n’importe quel projet, dans un terminal ou dans Claude Desktop. Épinglez, renommez, archivez, restaurez et supprimez des sessions. |
| **Rester informé** | Recevez des notifications push quand Claude a besoin de vous ou a terminé. Verrouillez l’app avec Face ID, votre empreinte ou un code. |

Pour voir chaque écran en détail, consultez [L’app mobile](../fr/phone-app.md).

### Ce qui reste sur l’ordinateur

Afar s’en tient à ce que Claude Code et Claude Desktop permettent à un plugin de faire.

- **Mode d’une session ouverte dans un terminal.** Depuis le téléphone, vous pouvez seulement passer en mode Plan. Une session Claude Desktop peut passer à n’importe quel mode proposé par Desktop (Claude Code 2.1.335 ou ultérieur). Desktop demande une confirmation sur l’ordinateur avant le passage à un mode qui demande moins souvent votre accord.
- **Modes d’une nouvelle session.** Dans un terminal, les modes Auto et Ignorer les autorisations ne sont proposés qu’après avoir été acceptés une première fois dans Claude Code. Depuis le téléphone, vous pouvez lancer une session Claude Desktop si son mode ne lui accorde pas plus de permissions que la session qui exécute Afar. Le mode « Ne pas demander » reste indisponible.
- **Réglages, plugins, serveurs MCP et connexion.** Les commandes qui les modifient et `/login` s’exécutent uniquement sur l’ordinateur. Il en va de même pour l’effacement du contexte et l’utilisation d’Ultraplan lors de l’approbation d’un plan.
- **Commandes qui ouvrent un panneau dans le terminal.** Les commandes comme `/usage`, `/cost` et `/stats` sont réservées à l’ordinateur. Le téléphone a son propre écran d’utilisation. Tapez simplement `/plan` pour passer en mode Plan.
- **Retrait d’un message en attente.** Avec Claude Code 2.1.335 ou ultérieur, un message envoyé pendant un tour lui est transmis aussitôt. Les options **Modifier** et **Retirer** s’affichent uniquement tant que l’ordinateur garde le message en attente.
- **Archivage dans le terminal.** L’archivage est propre à Claude Desktop. Pour supprimer une session en cours de travail depuis le téléphone, arrêtez-la d’abord sur l’ordinateur.
- **Mode prudent de Chrome.** Il s’active et se désactive uniquement sur l’ordinateur.

## Claude dans votre propre Chrome

Demandez à Claude de vérifier une page, de tester un parcours ou de remplir un formulaire. Il travaille dans votre Chrome sur cet ordinateur, avec le profil de votre choix, où vous êtes déjà connecté, et dans son propre groupe d’onglets. Chaque étape et chaque capture d’écran s’affichent dans la session, sur l’ordinateur ou le téléphone.

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="À gauche, Chrome affiche les deux onglets de Claude dans un groupe bleu nommé « Vérifier les tarifs », la page des tarifs ouverte et la fenêtre Afar Browser Link à l’état « Connecté ». À droite, la même session Claude Code dans Afar montre le profil choisi, la page ouverte, le clic sur « Annuel » et deux captures d’écran.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="Dans une session sur le téléphone, Claude a choisi le profil Chrome Travail, ouvert example.com/pricing, pris une capture d’écran, cliqué sur « Annuel » puis pris une autre capture."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="La fenêtre Afar Browser Link indique « Connecté » et « Dans le groupe d’onglets de Claude ». Elle affiche les groupes d’onglets de Claude par session, les interrupteurs « Accès complet à DevTools » et « Mode prudent », ainsi que le bouton « Arrêter Claude dans ce navigateur »."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="Sur un onglet que vous avez ouvert, sélectionnez la session « Corriger le parcours de paiement » dans la fenêtre de l’extension, puis cliquez sur « Laisser Claude utiliser cet onglet »."></td>
</tr>
<tr>
<td valign="top"><b>Chaque étape apparaît dans la session.</b> Le profil choisi par Claude, les pages visitées, les clics, les formulaires et les captures d’écran.</td>
<td valign="top"><b>Les commandes dans Chrome.</b> Retrouvez le groupe d’onglets de chaque session, les options Accès complet à DevTools et Mode prudent, et le bouton Arrêter Claude dans ce navigateur.</td>
<td valign="top"><b>Confiez un onglet à Claude.</b> Dans un onglet déjà ouvert, choisissez la session et cliquez une fois. L’onglet rejoint le groupe de cette session.</td>
</tr>
</table>

- **Pas besoin de vous reconnecter.** Les sessions déjà ouvertes dans ce profil restent actives sur vos sites. L’extension n’a pas de compte propre et ne vous demande pas de vous identifier.
- **Claude choisit un profil et vous indique lequel.** Si vous en nommez un (« utilise mon profil Travail »), il devient le profil par défaut sur cet ordinateur.
- **Vous gardez la main sur vos onglets.** Claude utilise son propre groupe d’onglets et ne déplace jamais les vôtres. Si vous tapez dans un onglet qu’il utilise, il attend que vous le lui rendiez.
- **Vous gardez le contrôle des actions sensibles.** La saisie de mots de passe, de codes et de numéros de carte vous revient. Désactivé par défaut, le **Mode prudent** demande votre accord avant d’utiliser un nouveau site ou de cliquer pour envoyer, supprimer ou payer.
- **Tout se passe en local.** L’extension communique uniquement avec Afar sur le même ordinateur, sans passer par un serveur ni par une passerelle dans le cloud.

Le [guide Chrome](../fr/chrome.md) couvre la configuration et toutes les règles d’utilisation.

## Premiers pas

### Installer Afar

Il vous faut Claude Code 2.1.287 ou ultérieur (`claude --version`). Claude Desktop intègre déjà une version plus récente.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Ouvrez une nouvelle session Claude Code ou tapez `/reload-plugins` dans une session déjà ouverte. Vous pouvez aussi demander à Claude « Installe le plugin Afar depuis nk-batman21/afar ». Pour utiliser un autre agent ou un autre shell, consultez [Configurer Afar avec un agent IA](../fr/agents.md) ou indiquez à l’agent le fichier [llms.txt](../../llms.txt).

### Associer votre téléphone

Tapez `/afar`. À la première ouverture, Afar vous demande comment votre téléphone doit joindre cet ordinateur. Appuyez sur **Entrée** pour accepter [le choix recommandé](#comment-votre-téléphone-joint-votre-ordinateur). Scannez le QR code avec votre téléphone, puis saisissez sur l’ordinateur le code à six chiffres qu’affiche le téléphone.

Sur iPhone, ajoutez Afar à l’écran d’accueil (**Partager**, puis **Sur l’écran d’accueil**) et associez-le depuis cette app. Les notifications sur iPhone fonctionnent uniquement dans l’app de l’écran d’accueil. Pour associer un navigateur de bureau, tapez `/afar pair link` pour obtenir un lien à usage unique.

### Connecter Chrome

Cette étape est facultative. Demandez à Claude « Connecte mon Chrome ». Il configure l’utilitaire local et vous indique quel dossier charger dans `chrome://extensions`, une fois par profil ([étapes](../fr/chrome.md#configurer-chaque-profil-chrome-une-seule-fois)).

Un souci ? Tapez `/afar doctor`. La commande vérifie l’installation, l’utilitaire et le relais, puis vous indique quoi corriger. Consultez aussi [Premiers pas](../fr/getting-started.md).

## Comment votre téléphone joint votre ordinateur

Le téléphone et l’ordinateur communiquent via un relais qui ne voit que des messages chiffrés. Quand le réseau le permet, ils se passent du relais et ouvrent une [liaison directe chiffrée](../fr/direct-link.md).

| Relais | Idéal pour | Mise en place |
| --- | --- | --- |
| **Sur cet ordinateur avec Tailscale Funnel** (recommandé) | Usage quotidien, sans serveur | Tapez `/afar relay` et connectez-vous une fois à Tailscale avec un compte gratuit. Afar fait le reste ([guide](../fr/no-server.md)). |
| **Votre propre relais Cloudflare** | Sans serveur, offre gratuite | Tapez `/afar relay`, choisissez Cloudflare et connectez-vous une fois ([guide](../fr/deploy.md#votre-compte-cloudflare-configuré-par-afar)). |
| **Votre propre serveur**, privé ou public | Une équipe ou une machine toujours allumée | Lancez `afar-core relay serve --team` avec une clé d’accès, en HTTP sur le réseau local ou en HTTPS derrière Caddy ([pas à pas](../fr/self-hosted-relay.md)). |
| **Le relais partagé d’Afar** (expérimental) | Pour un essai rapide | Rien à configurer. Comme tout le monde utilise ce relais, il peut être lent ou indisponible. |

Seuls vos ordinateurs peuvent créer des salons sur votre propre relais. Un secret local protège la création de salons sur cet ordinateur. Sur Cloudflare et sur votre serveur, il faut une clé d’accès.

Pour en savoir plus, consultez [Relais](../fr/relays.md).

## Confidentialité et sécurité

- **Le relais ne peut pas lire vos sessions.** Il voit les adresses IP, les moments où les messages transitent, leur taille et quel téléphone communique avec quel ordinateur. Le contenu reste chiffré.
- **Peu de données sont stockées.** Une boîte aux lettres chiffrée conserve temporairement les messages destinés à un téléphone hors ligne, un jour pour la plupart et une semaine pour une décision en attente.
- **Vous approuvez chaque appareil.** L’association exige le QR code et la saisie du code à six chiffres sur l’ordinateur. Vous pouvez retirer un téléphone à tout moment depuis l’un ou l’autre appareil.
- **Aucun identifiant Claude.** Afar ne lit, n’envoie ni ne relaie vos jetons OAuth ou vos clés API. Il n’appelle lui-même aucun modèle.
- **Le téléphone propose uniquement les choix disponibles sur l’ordinateur.** Maintenez brièvement l’option « Ne plus demander » pour enregistrer une règle durable. Le passage à un mode qui demande moins d’autorisations se confirme sur l’ordinateur.

Le guide [Confidentialité et sécurité](../fr/privacy-security.md) donne tous les détails. Pour signaler une vulnérabilité, consultez [SECURITY.md](../../SECURITY.md).

## Mises à jour

Afar vérifie une fois par jour si une nouvelle version est disponible et vous en informe sur l’ordinateur et dans l’app mobile. Tapez `/afar update`, touchez **Mettre à jour** sur le téléphone ou demandez à Claude de mettre Afar à jour. Afar met le plugin à jour et recharge chaque session ouverte dès qu’elle est inactive. Il met aussi à jour son utilitaire local, le relais hébergé sur cet ordinateur et l’extension Chrome. Vous conservez vos associations, vos sessions et vos réglages. Pour en savoir plus, consultez le guide [Mises à jour](../fr/updating.md).

## Commandes

| Commande | Rôle |
| --- | --- |
| `/afar` | Ouvrir le panneau Afar avec le QR code et le code d’association, les appareils, la configuration et les comptes |
| `/afar pair link` | Obtenir un lien d’association à usage unique pour un navigateur |
| `/afar doctor` | Tout vérifier et indiquer quoi corriger |
| `/afar relay` | Choisir ou changer de relais. `/afar relay update` met immédiatement à jour le relais de cet ordinateur. |
| `/afar keep-on` / `keep-off` | Garder cet ordinateur joignable même quand toutes les fenêtres Claude Code sont fermées |
| `/afar chrome connect` | Laisser Claude utiliser vos profils Chrome |
| `/afar account` | Lister, ajouter et changer de compte Claude Code |
| `/afar hide` / `show` | Masquer une session sur vos téléphones ou la réafficher |
| `/afar update` | Mettre Afar à jour immédiatement |
| `/afar voice on` | Saisie vocale dans l’app mobile, convertie en texte sur cet ordinateur ; `/afar voice off` la supprime |

Vous aurez rarement besoin de les taper. Demandez simplement « Associe mon téléphone », « Connecte mon Chrome » ou « Laisse tourner pendant mon absence ».

## FAQ

### Combien ça coûte ?

Rien. Afar est sous licence MIT et n’appelle aucun modèle de son côté. Un message envoyé depuis le téléphone utilise Claude exactement comme si vous l’aviez tapé sur l’ordinateur.

### Faut-il un compte ?

Aucun compte Afar n’est nécessaire. Ni le téléphone ni l’extension Chrome ne vous demandent de vous identifier. Claude Code reste connecté comme avant. Claude utilise votre profil Chrome habituel et retrouve les sessions déjà ouvertes sur vos sites. Un compte Tailscale ou Cloudflare est nécessaire uniquement si vous choisissez le relais correspondant.

### Quelles versions de Claude Code sont prises en charge ?

La version 2.1.287 ou ultérieure, dans un terminal comme dans Claude Desktop. Le contrôle de Chrome exige la version 2.1.328 ou ultérieure. Pour changer le mode d’une session Claude Desktop depuis le téléphone ou utiliser **Envoyer maintenant**, il faut la version 2.1.335 ou ultérieure.

### Quelle différence avec Remote Control ?

La fonction Remote Control de Claude Code passe par votre compte Claude et affiche les sessions sur tous les appareils connectés à ce compte. Afar associe chaque ordinateur aux appareils que vous approuvez, sans connexion à un compte sur le téléphone, et ajoute le contrôle de Chrome sur cet ordinateur.

### Et si mon ordinateur se met en veille ?

Claude Code se met aussi en pause. Les messages envoyés entre-temps restent en attente sous forme chiffrée et arrivent à son réveil.

### Puis-je laisser un ordinateur tourner plusieurs jours et n’utiliser que mon téléphone ?

Oui. Tapez `/afar keep-on` pour que l’ordinateur reste joignable même quand toutes les fenêtres Claude Code sont fermées, puis laissez-le allumé sans mise en veille et pilotez-le depuis votre téléphone. Sur un serveur, lancez Claude Code dans `tmux`. Consultez [Serveurs via SSH](../fr/server.md).

### Dois-je apprendre les commandes d’Afar ?

Non. Afar fournit des skills qui comprennent des demandes courantes comme « Associe mon téléphone », « Connecte mon Chrome » ou « Je rentre chez moi, laisse tourner ». Claude vous demande une confirmation sur l’ordinateur avant de modifier un réglage comme le relais. Il vous laisse faire les étapes qui nécessitent votre intervention, comme scanner le QR code ou ajouter l’extension Chrome.

### Le téléphone reçoit-il mon code ?

Il affiche ce que montre la session, y compris les réponses, les étapes des outils et leurs résultats, les diffs, les images et les fichiers du projet dans le panneau des fichiers. Tout est chiffré de bout en bout.

### Qu’est-ce qui est testé, et où ?

Les tests du plugin s’exécutent sur Claude Code 2.1.287 et 2.1.335, en plus des suites de tests de l’app mobile, du protocole, du relais, de l’utilitaire local et de l’extension. L’app mobile est vérifiée dans Chromium et WebKit sans interface graphique, aux formats téléphone et bureau, dans les neuf langues. Des sessions réelles ont été vérifiées sous Linux avec Claude Code 2.1.341 via un relais auto-hébergé. Les outils de gestion des sessions de Claude Desktop sont testés avec des substituts. Les dernières modifications restent à vérifier sur un iPhone physique et sous macOS.

Vous trouverez d’autres réponses dans les [Questions fréquentes](../fr/faq.md). En cas de problème, consultez [Dépannage](../fr/troubleshooting.md) ou lancez `/afar doctor`.

## Documentation

- **Guides.** [Premiers pas](../fr/getting-started.md) · [App mobile](../fr/phone-app.md) · [Chrome](../fr/chrome.md) · [Relais](../fr/relays.md) · [Comptes](../fr/accounts.md) · [Serveurs via SSH](../fr/server.md) · [Mises à jour](../fr/updating.md) · [Questions fréquentes](../fr/faq.md) · [Dépannage](../fr/troubleshooting.md) · [Confidentialité et sécurité](../fr/privacy-security.md)
- **Pour les développeurs.** [Architecture](../dev/architecture.md) · [Protocole](../dev/architecture.md#protocol) · [Tests](../dev/testing.md) · [Publication](../dev/releasing.md)
- **Toute la documentation en neuf langues.** [docs/README.md](../fr/README.md)

## Contribuer

Les rapports de bugs, les correctifs et les tests sont les contributions les plus utiles. Pour proposer une fonctionnalité, ouvrez d’abord une issue. Afar garde volontairement un périmètre restreint. Pour les problèmes de sécurité, suivez la procédure de [SECURITY.md](../../SECURITY.md).

```sh
pnpm install
pnpm typecheck
pnpm test
```

Lisez [CONTRIBUTING.md](../../CONTRIBUTING.md) et le [guide des tests](../dev/testing.md) avant d’ouvrir une pull request.

## Licence

[MIT](../../LICENSE). Afar est un projet indépendant. Anthropic ne l’a ni créé ni approuvé.

L’auteur vous demande de lui écrire avant d’utiliser Afar dans votre produit ou service. Il vous demande aussi de vous abstenir de décompiler les versions distribuées d’Afar ou d’en faire la rétro-ingénierie avec des outils d’IA. Le code source est disponible ici dans son intégralité. Ces demandes ne sont pas des conditions de la licence.
