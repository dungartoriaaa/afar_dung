# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · [简体中文](../zh-CN/chrome.md) · [日本語](../ja/chrome.md) · [한국어](../ko/chrome.md) · [Español](../es/chrome.md) · [Português (Brasil)](../pt-BR/chrome.md) · [Deutsch](../de/chrome.md) · **Français**</sub>

Claude Code peut utiliser Chrome sur votre ordinateur, dans le profil que vous choisissez, avec les sites auxquels vous êtes déjà connecté. Il peut lire un onglet ouvert, suivre un parcours en cliquant, remplir un formulaire, prendre des captures d’écran ou examiner les erreurs de la console et les requêtes réseau d’une page. Faites votre demande sur l’ordinateur ou depuis le téléphone. Vous retrouvez chaque étape et ses captures dans la session.

Il vous faut Claude Code 2.1.328 ou une version ultérieure, dans un terminal ou dans Claude Desktop.

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="À gauche, Chrome affiche la page des tarifs. Le groupe bleu « Check pricing » contient les deux onglets de Claude. Afar Browser Link indique « Connecté ». À droite, la même session Claude Code dans Afar détaille le profil choisi, la page ouverte, le clic sur le tarif annuel et les deux captures d’écran.">
</picture>

## Aperçu

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="Sur le téléphone, Claude a choisi le profil Chrome Work et ouvert example.com/pricing. Il a pris une capture, cliqué sur le tarif annuel et pris une seconde capture."></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="Afar Browser Link indique « Connecté ». L’onglet fait partie du groupe de Claude. La fenêtre affiche les groupes par session, les réglages Accès complet à DevTools et Mode prudent, puis le bouton Arrêter Claude dans ce navigateur."></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="Dans la fenêtre de l’extension, sur un onglet que vous avez ouvert, choisissez la session « Fix checkout flow » et cliquez sur Laisser Claude utiliser cet onglet."></td>
</tr>
<tr>
<td valign="top"><b>Chaque étape dans la session.</b> Sur l’ordinateur comme sur le téléphone, vous voyez le profil choisi, les pages ouvertes, les clics, les formulaires et les captures d’écran.</td>
<td valign="top"><b>La fenêtre de l’extension.</b> Retrouvez le groupe d’onglets de chaque session, les réglages Accès complet à DevTools et Mode prudent, et le bouton pour arrêter Claude dans ce navigateur.</td>
<td valign="top"><b>Confier un onglet à Claude.</b> Depuis un onglet déjà ouvert, choisissez la session et cliquez pour ajouter l’onglet à son groupe.</td>
</tr>
</table>

## Configurer chaque profil Chrome une seule fois

1. Demandez à Claude : « Connecte mon Chrome », ou tapez `/afar chrome connect`. Votre demande suffit dans les deux cas. Afar télécharge son utilitaire local, vérifie que son empreinte SHA-256 correspond à celle prévue et indique le dossier de l’extension Afar Browser Link.
   - Windows : `%LOCALAPPDATA%\Afar\extension`
   - macOS : `~/Library/Application Support/Afar/extension`
   - Linux : `~/.local/state/afar/extension`
2. Dans le profil Chrome que Claude doit utiliser, ouvrez `chrome://extensions` et activez le **Mode développeur**.
3. Cliquez sur **Charger l’extension non empaquetée** et sélectionnez le dossier indiqué.
4. Faites un essai : « Ouvre example.com et lis le titre de la page » ou « Pourquoi mon onglet localhost:3000 est-il vide ? »

## Lors d’une mise à jour d’Afar

Chrome ne met pas à jour les extensions chargées en mode développeur. Afar s’en charge. Après la mise à jour d’Afar, la prochaine session Claude Code écrit la nouvelle version dans le dossier actuel de l’extension et lui demande de se recharger. Vous n’avez rien à faire. Si Claude vous indique que l’extension est trop ancienne pour se recharger toute seule, ouvrez `chrome://extensions` dans ce profil et cliquez une fois sur la flèche de rechargement de l’extension **Afar Browser Link**.

## Quel profil Claude utilise-t-il ?

Claude choisit le profil sans vous interroger. Il prend en priorité celui que vous nommez (« Utilise mon profil Work »), puis le profil par défaut enregistré sur cet ordinateur. À défaut, il utilise le profil connecté dont vous avez consulté un onglet en dernier, puis, si nécessaire, celui qui s’est connecté le plus récemment. Si plusieurs profils sont connectés, Claude vous indique lequel il utilise et comment en changer. Le profil que vous nommez devient le choix par défaut pour les prochaines sessions sur cet ordinateur. Une session peut utiliser les onglets de tous les profils connectés. Claude peut ainsi lire une page dans un profil et remplir un formulaire dans un autre.

## Ce que vous contrôlez

- **Par défaut, Claude décide.** Afar n’ajoute pas de demande de confirmation. Claude vous consulte avant une action irréversible que vous n’avez pas demandée, comme un envoi, un paiement ou une suppression.
- Le **Mode prudent** s’active séparément pour chaque profil Chrome. Il est désactivé par défaut. Activez-le sur l’ordinateur avec `/afar chrome careful on`, dans le tableau de bord ou dans la fenêtre de l’extension. Le téléphone ne peut pas le modifier. Afar vous consulte alors avant d’ouvrir un nouveau site ou de cliquer pour envoyer, supprimer ou soumettre un formulaire. Ces demandes proposent **Always allow**. Un paiement ou une modification de la sécurité d’un compte exige toujours une confirmation.
- **Mots de passe et codes.** Afar demande à Claude de ne jamais remplir les champs de mot de passe, de code à usage unique ou de numéro de carte. Claude désigne le champ et vous laisse le remplir, vous-même ou avec votre gestionnaire de mots de passe. En mode prudent, Afar bloque également ces champs.
- **Vos onglets.** Les onglets de Claude restent dans leur propre groupe jusqu’à la fin de la session. Claude ne ferme vos onglets qu’à votre demande et ne les déplace jamais. Si vous tapez dans un onglet qu’il utilise, il attend que vous lui rendiez la main depuis l’extension.
- **Outils de débogage.** La console, les requêtes réseau et les scripts de page nécessitent l’option **Accès complet à DevTools**, que vous pouvez désactiver dans la fenêtre de l’extension.
- **Vos règles d’autorisation restent en vigueur.** Une règle de refus dans les réglages de Claude Code bloque l’outil correspondant (par exemple `mcp__afar__browser_eval` dans `permissions.deny`). Si une règle exige une confirmation, la demande apparaît sur l’ordinateur.
- **Accès local.** Claude accède uniquement au navigateur Chrome de cet ordinateur. La connexion ne passe par aucun service cloud.

## Commandes

| Commande | Fonction |
| --- | --- |
| `/afar chrome connect` | Configurer l’utilitaire et l’extension ou rétablir la connexion |
| `/afar chrome status` | Afficher le profil connecté, l’état du mode prudent et ses autorisations permanentes |
| `/afar chrome careful on` / `off` | Activer ou désactiver le mode prudent pour un profil |
| `/afar chrome stop` | Couper la liaison, comme le bouton **Arrêter Claude dans ce navigateur** de l’extension |
| `/afar chrome forget <site>` / `all` | Effacer une autorisation permanente du mode prudent ou les effacer toutes |

Pour les détails techniques, consultez [Liaison avec Chrome](../dev/chrome-link.md) et [Contrôle local de Chrome](../dev/architecture.md#local-chrome-control).
