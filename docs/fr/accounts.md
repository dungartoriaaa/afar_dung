# Utiliser plusieurs comptes Claude Code

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · [Deutsch](../de/accounts.md) · **Français**</sub>

Vous pouvez ouvrir des sessions sur plusieurs comptes Claude Code depuis le même ordinateur, par exemple un compte professionnel et un compte personnel. Chaque compte a son propre dossier de profil. Les connexions et les réglages restent ainsi séparés.

## Commandes

| Commande à taper dans Claude Code | Résultat |
| --- | --- |
| `/afar account` | Affiche le nom, l’adresse e-mail et l’organisation de chaque compte. Le compte utilisé est signalé. |
| `/afar account add Personal` | Ajoute un compte et ouvre un terminal avec le nouveau profil. Connectez-vous avec `/login`. |
| `/afar account Personal` | Ouvre un nouveau terminal dans ce projet avec le compte indiqué. La session actuelle continue. |
| `/afar sessions` | Affiche les conversations des autres comptes pour que vous puissiez en reprendre une ici. |

Le panneau `/afar` possède aussi un onglet pour les comptes. Vous pouvez également demander à Claude : « Ouvre ce projet avec mon compte personnel. »

## Transférer une session

Tapez `/afar sessions` et choisissez une conversation parmi celles de vos autres comptes. Deux options s’offrent à vous :

- **Copy** crée une copie et laisse la conversation d’origine sur son compte.
- **Move** supprime l’original après vérification de la copie. Une sauvegarde est conservée.

Si la conversation quitte le compte d’une organisation, Afar vous demande d’abord confirmation. La conversation reprend ensuite sur le compte que vous utilisez.

Sur le téléphone, touchez **Continuer sur un autre compte** dans les options de la session. L’ordinateur ouvre un nouveau terminal dans le projet et y reprend la conversation.

## Identifiants de connexion

Afar ne lit, ne copie et ne transmet jamais vos identifiants Claude. Pour chaque compte, vous vous connectez avec la commande `/login` de Claude Code dans le dossier de profil correspondant. Voir [Confidentialité et sécurité](privacy-security.md).

Pour les développeurs : [Environnements et comptes](../dev/environments.md).
