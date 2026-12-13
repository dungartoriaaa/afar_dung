# Premiers pas

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · [日本語](../ja/getting-started.md) · [한국어](../ko/getting-started.md) · [Español](../es/getting-started.md) · [Português (Brasil)](../pt-BR/getting-started.md) · [Deutsch](../de/getting-started.md) · **Français**</sub>

Avec Afar, vous pouvez suivre et piloter les sessions Claude Code de votre ordinateur depuis un téléphone, une tablette ou un navigateur de bureau. Quelques minutes suffisent pour installer Afar et associer votre téléphone.

## Prérequis

- Claude Code 2.1.287 ou une version ultérieure, dans un terminal ou dans Claude Desktop (`claude --version`). Claude Desktop intègre déjà une version plus récente.
- Windows, macOS ou Linux.
- Un téléphone ou un navigateur capable de scanner un QR code ou d’ouvrir un lien.

## 1. Installer Afar

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Pour charger Afar dans une session déjà ouverte, tapez `/reload-plugins`. Vous pouvez aussi ouvrir une nouvelle session.

Vous pouvez demander à Claude de s’en charger : « Installe le plugin Afar depuis nk-batman21/afar. » Pour Codex, Cursor ou un simple shell, consultez [Configurer Afar avec un agent IA](agents.md).

## 2. Choisir comment le téléphone joint l’ordinateur

Tapez `/afar`. À la première ouverture, le panneau Afar vous demande comment le téléphone doit joindre cet ordinateur. Appuyez sur **Entrée** pour accepter le premier choix, celui que recommande Afar.

| Choix dans le panneau | Fonctionnement |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | Recommandé si votre configuration le permet. Connectez-vous à Tailscale si Afar vous le demande. Il s’occupe du reste ([guide](no-server.md)). |
| **Your own free Cloudflare relay (about 2 minutes)** | Connectez-vous à Cloudflare dans votre navigateur. Afar déploie un relais sur votre compte avec une clé d’accès qui en réserve l’usage à vos ordinateurs. C’est le choix recommandé si Tailscale n’est pas configuré sur cet ordinateur. |
| **Your own server (an https address)** | Saisissez l’adresse de votre [relais auto-hébergé](self-hosted-relay.md) et sa clé d’accès. |
| **Afar's shared relay (experimental)** | Pour un essai rapide, sans rien configurer. Comme tout le monde utilise ce relais, il peut être lent ou indisponible. |

Pour changer de relais plus tard, tapez `/afar relay`. Les téléphones déjà associés se reconnectent automatiquement. Consultez le [guide des relais](relays.md).

## 3. Associer le téléphone

1. Scannez le QR code du panneau avec l’appareil photo du téléphone. Si Afar est déjà ouvert sur le téléphone, touchez **Scanner le code**.
2. Le téléphone affiche un code à six chiffres. Saisissez-le dans le panneau sur l’ordinateur.
3. Sur le téléphone, activez le verrouillage de l’app et les notifications si vous le souhaitez. La liste des sessions de l’ordinateur s’affiche ensuite.

Une seule association suffit. Le téléphone et l’ordinateur se reconnaissent après un redémarrage ou une mise à jour.

### Sur iPhone

Dans Safari, touchez **Partager**, puis **Sur l’écran d’accueil**. Ouvrez Afar depuis l’écran d’accueil et associez à nouveau l’iPhone. Cette app conserve sa propre association. Sur iPhone, les notifications fonctionnent dans l’app de l’écran d’accueil à partir d’iOS 16.4.

### Dans un navigateur de bureau

Tapez `/afar pair link`. Afar affiche un lien à usage unique, valable dix minutes. Le premier navigateur à l’ouvrir est associé sans saisie de code. Sur grand écran, l’app affiche les sessions dans une barre latérale et les fichiers dans un panneau ([vue de bureau](phone-app.md#dans-un-navigateur-de-bureau)).

## 4. Faire un essai

- Lancez une tâche dans Claude Code et suivez-la sur votre téléphone.
- Demandez à Claude d’exécuter une commande et approuvez-la depuis le téléphone.
- Ouvrez une nouvelle session depuis l’écran d’accueil de l’app.
- Verrouillez l’écran de l’ordinateur et poursuivez sur votre téléphone.

Avec Claude Desktop, laissez l’application ouverte. Si une session est en veille, un message envoyé depuis le téléphone la réveille.

## Garder l’ordinateur joignable

Le téléphone peut joindre l’ordinateur tant que Claude Code y est ouvert. Pour que l’ordinateur reste joignable même après la fermeture de toutes les fenêtres de Claude Code, choisissez **Turn on** quand Afar le demande après l’association, ou tapez `/afar keep-on` plus tard. Afar ajoute un élément qui lance Claude Code en arrière-plan à l’ouverture de votre session utilisateur, sans droits d’administration. Il ne lance aucun tour et n’appelle aucun modèle. Pour le retirer, tapez `/afar keep-off`. Si l’ordinateur se met en veille, Claude Code se met aussi en pause.

## En cas de problème

Tapez `/afar doctor`. Afar vérifie le plugin, l’utilitaire local et le relais, puis indique la correction à apporter. Le [guide de dépannage](troubleshooting.md) recense les problèmes courants.

## Désinstaller Afar

1. Si vous avez activé `/afar keep-on`, tapez d’abord `/afar keep-off`.
2. Exécutez `claude plugin uninstall afar@afar`, puis `claude plugin marketplace remove afar`.
3. Pour effacer les associations et les réglages, supprimez le dossier de données d’Afar, `~/.claude/plugins/data/afar-afar`.
