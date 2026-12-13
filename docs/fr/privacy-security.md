# Confidentialité et sécurité

<sub>[English](../privacy-security.md) · [Tiếng Việt](../vi/privacy-security.md) · [简体中文](../zh-CN/privacy-security.md) · [日本語](../ja/privacy-security.md) · [한국어](../ko/privacy-security.md) · [Español](../es/privacy-security.md) · [Português (Brasil)](../pt-BR/privacy-security.md) · [Deutsch](../de/privacy-security.md) · **Français**</sub>

Afar empêche le relais de lire vos sessions. Le téléphone dispose au plus des mêmes autorisations que vous au clavier, et vos identifiants Claude restent dans Claude Code.

## Chiffrement de bout en bout

Chaque message entre l’ordinateur et un appareil associé est chiffré avant son envoi. Seul le destinataire le déchiffre. Le relais ne voit jamais vos messages, les réponses de Claude, les noms de fichiers, les titres des sessions ou les images. Avec le relais partagé d’Afar, les fichiers statiques de l’app mobile proviennent d’une adresse distincte. Le relais partagé ne peut donc pas envoyer de code à votre téléphone. Si vous utilisez votre propre relais, il sert aussi l’app fournie avec la version d’Afar utilisée pour le configurer.

## Ce que voit le relais

- Les adresses IP, le moment des échanges et la taille des messages.
- Les appareils et les ordinateurs qui communiquent entre eux.
- Les messages chiffrés en attente d’un appareil hors ligne. Le relais les conserve jusqu’à leur lecture, au maximum un jour pour la plupart des messages et une semaine pour une décision en attente. Le volume stocké est plafonné par ordinateur.

Le relais ne voit ni les clés ni les données en clair. Si vous souhaitez aussi en garder la maîtrise, vous pouvez [héberger votre propre relais](relays.md).

## Une association que vous confirmez

Scanner le QR code lance un échange de clés. Le téléphone affiche ensuite un code à six chiffres calculé à partir de cet échange. Vous le saisissez sur l’ordinateur. Si un appareil s’interposait, son code serait différent. Trois codes erronés, un deuxième scan ou un délai de trois minutes mettent fin à la tentative. Le lien d’association créé par `/afar pair link` est à usage unique et valable dix minutes.

## Ce que peut faire un appareil associé

- Dans les limites des autorisations de la session, l’appareil permet les mêmes actions qu’au clavier : lire la conversation, envoyer des messages et des fichiers, répondre aux demandes d’autorisation et aux questions, changer de modèle et de niveau d’effort.
- Pour une demande d’autorisation, le téléphone présente les mêmes choix que Claude Code. Si Claude Code propose de ne plus poser la question, le téléphone affiche la formulation de l’ordinateur et applique exactement la règle proposée. L’ajout d’une règle durable dans les réglages de Claude Code exige un appui prolongé.
- Le téléphone propose uniquement les modes d’autorisation disponibles sur l’ordinateur. Dans Claude Desktop, le passage à un mode qui demande moins de confirmations doit être approuvé sur l’ordinateur. Dans un terminal, le téléphone peut uniquement activer le mode Plan. Pour une nouvelle session, tout mode que l’ordinateur ne peut pas lancer depuis le téléphone apparaît grisé, avec la raison.
- En dehors de ces choix, le téléphone ne peut modifier ni les réglages de Claude Code, ni ses règles d’autorisation, ni ses plugins ou ses serveurs MCP.

## En cas de panne, la décision reste en attente

En cas d’erreur, de délai dépassé ou de perte de connexion, la demande de Claude Code reste affichée sur l’ordinateur. Une panne peut retarder la décision, mais ne vaut jamais accord.

## Vos identifiants Claude

Afar ne lit, ne transmet et ne relaie jamais vos jetons OAuth ou vos clés API. Il n’appelle lui-même aucun modèle. Un message envoyé depuis le téléphone est traité par Claude Code comme si vous l’aviez tapé au clavier.

## Saisie vocale

Elle reste désactivée tant que vous ne l’activez pas. L’ordinateur télécharge alors depuis GitHub un modèle vocal et le programme qui l’exécute, vérifie les deux avec les valeurs SHA-256 fixées dans Afar et les conserve jusqu’à `/afar voice off`. Les enregistrements arrivent chiffrés sur votre ordinateur, y sont convertis en texte, puis supprimés aussitôt. Le son n’atteint jamais un service vocal.

## Notifications

L’ordinateur envoie les notifications directement au service push de votre navigateur, sans passer par le relais. L’écran verrouillé affiche un texte générique, sauf si vous activez les détails.

## En cas de perte du téléphone

Activez le verrouillage de l’app. Après cinq minutes d’absence, Afar vous demandera Face ID, votre empreinte ou votre code. Vous pouvez retirer un téléphone à tout moment dans le panneau `/afar` sur l’ordinateur. Un appareil inutilisé pendant 30 jours est retiré automatiquement.

## Pour en savoir plus

- [SECURITY.md](../../SECURITY.md) détaille les données visibles par chaque composant et la procédure à suivre pour signaler une vulnérabilité en privé.
- [PRIVACY.md](../../PRIVACY.md) présente la politique de confidentialité, y compris pour l’extension Chrome et l’utilitaire local.
- [Modèle de menace dans la documentation d’architecture](../dev/architecture.md#threat-model).
