# Mises à jour

<sub>[English](../updating.md) · [Tiếng Việt](../vi/updating.md) · [简体中文](../zh-CN/updating.md) · [日本語](../ja/updating.md) · [한국어](../ko/updating.md) · [Español](../es/updating.md) · [Português (Brasil)](../pt-BR/updating.md) · [Deutsch](../de/updating.md) · **Français**</sub>

## Savoir qu’une nouvelle version est disponible

Afar vérifie une fois par jour si une nouvelle version est disponible. Il vous en informe sur l’ordinateur et dans l’app mobile.

## Mettre Afar à jour

Vous pouvez lancer la mise à jour de trois façons :

- Tapez `/afar update` dans Claude Code.
- Touchez **Mettre à jour** dans l’app mobile.
- Demandez à Claude : « Mets Afar à jour. »

Afar procède ensuite dans cet ordre :

1. Il met le plugin à jour.
2. Il recharge chaque session ouverte dès qu’elle est inactive, sans interrompre le tour en cours.
3. Il met à jour son utilitaire local (`afar-core`), ainsi que le relais si vous l’hébergez sur cet ordinateur.

## L’extension Chrome

L’extension Afar Browser Link est chargée en mode développeur. Chrome ne la met donc pas à jour. Après la mise à jour d’Afar, la prochaine session Claude Code écrit la nouvelle version dans le dossier actuel de l’extension et lui demande de se recharger. Si Claude vous indique que l’extension est trop ancienne pour se recharger toute seule, ouvrez `chrome://extensions` dans ce profil et cliquez une fois sur la flèche de rechargement de l’extension **Afar Browser Link**.

## Ce que vous conservez

Vous gardez vos associations, vos sessions et vos réglages. Les téléphones associés se reconnectent automatiquement. Vous n’avez pas besoin de scanner à nouveau le QR code.

## Après cette mise à jour, redémarrer le relais local

Si le relais s’exécute sur cet ordinateur avec Tailscale Funnel ([configuration sans serveur](no-server.md)), tapez une fois `/afar relay update` sur l’ordinateur après la mise à jour. Le relais redémarre avec une priorité supérieure à la normale sous Windows et comme agent de lancement standard sous macOS. Ainsi, même lorsque l’ordinateur est très occupé, le relais dispose du temps processeur nécessaire pour répondre aux téléphones. Les téléphones sur lesquels l’app est ouverte se reconnectent en quelques secondes. Si la commande indique que le relais utilise déjà les programmes à jour, reconfigurez-le depuis `/afar relay` pour appliquer les nouveaux réglages. Vous devez lancer cette commande vous-même sur l’ordinateur. Ni le téléphone, ni un plugin, ni Claude ne peuvent le faire à votre place.

## Mettre à jour un relais sur votre serveur

La mise à jour d’Afar ne couvre le relais que s’il s’exécute sur le même ordinateur. Pour mettre à jour un relais sur un serveur, téléchargez-y la nouvelle version d’`afar-core` et redémarrez le relais ([relais auto-hébergé](self-hosted-relay.md#1-télécharger-afar-core)). Vous pouvez aussi relancer le [script systemd du relais d’équipe](deploy.md#relais-déquipe-sur-votre-serveur). Il remplace uniquement les éléments qui ont changé et conserve la clé et les salons.

## Si une mise à jour n’apparaît pas

- Lancez `/afar doctor` pour afficher la version installée et repérer les composants à mettre à jour.
- Une session ouverte pendant la mise à jour peut encore utiliser l’ancienne version. Tapez-y `/reload-plugins` ou ouvrez une nouvelle session.
