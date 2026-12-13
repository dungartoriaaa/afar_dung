# Dépannage

<sub>[English](../troubleshooting.md) · [Tiếng Việt](../vi/troubleshooting.md) · [简体中文](../zh-CN/troubleshooting.md) · [日本語](../ja/troubleshooting.md) · [한국어](../ko/troubleshooting.md) · [Español](../es/troubleshooting.md) · [Português (Brasil)](../pt-BR/troubleshooting.md) · [Deutsch](../de/troubleshooting.md) · **Français**</sub>

Commencez par taper `/afar doctor` dans Claude Code. La commande vérifie le plugin, l’utilitaire local et le relais, puis vous indique comment corriger les problèmes détectés.

## Installation et association

| Problème | Solution |
| --- | --- |
| `Unknown command: /afar` | La session était déjà ouverte lors de l’installation d’Afar. Tapez `/reload-plugins` ou ouvrez une nouvelle session. Si la commande reste introuvable, vérifiez que `afar@afar` figure dans la liste renvoyée par `claude plugin list`. |
| Afar indique que Claude Code est trop ancien | Exécutez `claude update` pour installer Claude Code 2.1.287 ou une version ultérieure. Le contrôle de Chrome nécessite au minimum la version 2.1.328. |
| L’appareil photo du téléphone n’ouvre pas le QR code | Ouvrez Afar sur le téléphone et touchez **Scanner le code**, ou tapez `/afar pair link` et ouvrez le lien. |
| Le code à six chiffres est refusé | Trois codes erronés, un deuxième scan ou un délai de trois minutes mettent fin à la tentative. Tapez `/afar` pour obtenir un nouveau QR code. |
| Après l’ajout à l’écran d’accueil de l’iPhone, l’app demande une nouvelle association | L’app de l’écran d’accueil conserve sa propre association. Associez à nouveau le téléphone depuis cette app. |

## Connexion

| Problème | Solution |
| --- | --- |
| Le téléphone indique que l’ordinateur est hors ligne | Claude Code doit être ouvert sur l’ordinateur, dans un terminal ou dans Claude Desktop. Pour joindre l’ordinateur même quand toutes les fenêtres sont fermées, utilisez `/afar keep-on`. |
| L’ordinateur est en veille | Claude Code se met aussi en pause. Les messages envoyés restent en attente, chiffrés, et sont remis au réveil de l’ordinateur. |
| Le texte ne défile plus en direct, mais les demandes de décision arrivent encore | Vous avez épuisé votre quota du jour sur le relais partagé. Ce relais expérimental est prévu pour un essai rapide. Passez à votre propre relais avec `/afar relay` ([guide des relais](relays.md)). |
| **N’est plus jumelé** | Ce téléphone ou navigateur a été retiré sur l’ordinateur, ou son association a été réinitialisée. Touchez **Jumeler à nouveau** et scannez un nouveau code. |
| Une session Claude Desktop ne répond pas | Laissez Claude Desktop ouvert. Un message réveille une session en veille. Si elle ne se réveille pas, mettez Claude Desktop à jour. |
| Le téléphone reste sur le relais et n’affiche jamais **Direct** | Le réseau ne permet pas de liaison directe. Tout continue de fonctionner via le relais ([liaison directe](direct-link.md)). |
| L’état indique **Connexion lente** | L’ordinateur met plus de trois secondes à répondre. S’il dispose de [plusieurs chemins de connexion](relays.md#utiliser-plusieurs-relais-à-la-fois), le téléphone passe de lui-même à un chemin plus rapide. Si le relais tourne sur cet ordinateur, exécutez une fois `/afar relay update` après la mise à jour pour appliquer sa nouvelle priorité. |

## Notifications

| Problème | Solution |
| --- | --- |
| Aucune notification | L’app doit utiliser HTTPS. Les notifications sont indisponibles avec un relais en HTTP simple. |
| Aucune notification sur iPhone | À partir d’iOS 16.4, ouvrez Afar depuis l’écran d’accueil et autorisez les notifications dans les paramètres de l’app. Les onglets Safari ne peuvent pas les recevoir. |
| Aucune notification lorsque vous utilisez l’ordinateur | Afar suspend les notifications sur le téléphone tant que vous êtes actif sur l’ordinateur. |

## Relais

| Problème | Solution |
| --- | --- |
| `No Afar relay answers at ...` | L’ordinateur ne peut pas joindre cette adresse. Vérifiez-la avec `curl <address>/v1/info`. |
| Le relais redemande une clé | Il a refusé la clé qu’Afar avait conservée. Saisissez la clé actuelle quand Afar la demande ou relancez `/afar relay use <url>`. |
| Tailscale Funnel ne démarre pas | Connectez-vous à Tailscale, puis autorisez HTTPS et Funnel pour votre tailnet lorsque la page vous le demande ([guide sans serveur](no-server.md)). |
| Un relais auto-hébergé ne fonctionne pas | Consultez la [rubrique de dépannage du relais auto-hébergé](self-hosted-relay.md#dépannage). |

## Chrome

| Problème | Solution |
| --- | --- |
| La fenêtre de l’extension indique **Non connecté** | Relancez `/afar chrome connect` et vérifiez que l’extension a été chargée depuis le dossier indiqué. |
| Claude utilise le mauvais profil | Précisez le profil à utiliser, par exemple « Utilise mon profil Work ». Claude change de profil et retient ce choix par défaut sur cet ordinateur. |

## Si le problème persiste

Ouvrez un [ticket](https://github.com/nk-batman21/afar/issues) avec la sortie de `/afar doctor`, votre système d’exploitation, le résultat de `claude --version` et l’environnement utilisé (terminal ou Claude Desktop). Retirez d’abord toute information privée. Pour un problème de sécurité, suivez la procédure confidentielle de [SECURITY.md](../../SECURITY.md).
