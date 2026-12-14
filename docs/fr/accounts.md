# Utiliser plusieurs comptes Claude Code

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · **Français**</sub>

Vous pouvez ouvrir des sessions sur plusieurs comptes Claude Code depuis le même ordinateur, par exemple un compte professionnel et un compte personnel. Chaque compte a son propre dossier de profil. Les connexions et les réglages restent ainsi séparés.

## Commandes

| Commande à taper dans Claude Code | Résultat |
| --- | --- |
| `/afar account` | Affiche le nom, l’adresse e-mail et l’organisation de chaque compte. Le compte utilisé est signalé. |
| `/afar account add Personal` | Ajoute un compte et ouvre un terminal avec le nouveau profil. Connectez-vous avec `/login`. |
| `/afar account Personal` | Déplace cette conversation vers ce compte : elle reprend dans un nouveau terminal de ce projet, et cette session se termine une fois l'autre lancée. Pour un compte pas encore connecté, un terminal s'ouvre d'abord pour `/login`. |
| `/afar sessions` | Affiche les conversations des autres comptes pour que vous puissiez en reprendre une ici. |

Le panneau `/afar` possède aussi un onglet pour les comptes. Vous pouvez également demander à Claude : « Ouvre ce projet avec mon compte personnel. »

## Transférer une session

Tapez `/afar sessions` et choisissez une conversation parmi celles de vos autres comptes. Deux options s’offrent à vous :

- **Copy** crée une copie et laisse la conversation d’origine sur son compte.
- **Move** supprime l’original après vérification de la copie. Une sauvegarde est conservée.

Si la conversation quitte le compte d’une organisation, Afar vous demande d’abord confirmation. La conversation reprend ensuite sur le compte que vous utilisez.

Sur le téléphone, touchez **Continuer sur un autre compte** dans les options de la session. L’ordinateur ouvre un nouveau terminal dans le projet et y reprend la conversation.

## Claude Desktop

Claude Desktop ne garde qu'une connexion à la fois, dans son dossier de données. Dans une session Claude Desktop, l'onglet des comptes liste les comptes de Claude Desktop lui-même :

- **Switch** : Claude Desktop se ferme et se rouvre sur l'autre compte, et cette conversation s'y rouvre.
- **Add account** : Claude Desktop se rouvre déconnecté pour que vous vous connectiez au nouveau compte. Le compte que vous utilisiez est conservé.

Afar met de côté le dossier de données du compte actuel sous son nom et place le dossier de l'autre compte à sa place. Rien n'est supprimé, et Afar n'ouvre jamais la connexion contenue dans ces dossiers. Les dossiers déjà mis de côté à côté de celui de Claude Desktop, par un script à vous par exemple, apparaissent aussi.

Une petite fenêtre affiche chaque étape. Elle attend que vous quittiez Claude Desktop (sous Windows, clic droit sur l'icône Claude près de l'horloge puis Quit ; sous macOS, Afar lui demande de se fermer), renomme les deux dossiers et rouvre Claude Desktop. Plus tard, appuyez sur Entrée dans cette fenêtre pour revenir au compte précédent.

La conversation se rouvre d'elle-même quand Claude Code dans un terminal est connecté à un compte Claude. Sinon, démarrez une session dans Claude Desktop, tapez `/resume` et choisissez-la. Si ce compte a déjà utilisé Code dans Claude Desktop, la conversation apparaît aussi dans sa barre latérale.

Sous Linux, Claude Desktop peut garder sa connexion dans le trousseau du système (GNOME Keyring ou KDE Wallet) plutôt que dans son dossier. Le changement peut alors laisser Claude Desktop sur le même compte.

## Identifiants de connexion

Afar ne lit, ne copie et ne transmet jamais vos identifiants Claude. Pour chaque compte, vous vous connectez avec la commande `/login` de Claude Code dans le dossier de profil correspondant. Voir [Confidentialité et sécurité](privacy-security.md).

Pour les développeurs : [Environnements et comptes](../dev/environments.md).
