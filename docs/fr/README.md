# Documentation d’Afar

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · [简体中文](../zh-CN/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · **Français**</sub>

Pour installer Afar et associer votre premier appareil, commencez par [Premiers pas](getting-started.md).

## Guides

| Guide | Ce que vous y trouverez |
| --- | --- |
| [Premiers pas](getting-started.md) | Installer Afar, associer un téléphone ou un navigateur, désinstaller Afar |
| [L’app mobile](phone-app.md) | Utiliser chaque écran : suivre les sessions, donner une autorisation, envoyer des messages et des fichiers, démarrer une session et se repérer sur grand écran |
| [Relais](relays.md) | Choisir comment le téléphone joint l’ordinateur, changer de relais et comprendre les limites de chacun |
| [Relais sur cet ordinateur avec Tailscale Funnel](no-server.md) | Utiliser le relais recommandé sans disposer d’un serveur |
| [Relais auto-hébergé](self-hosted-relay.md) | Lancer `afar-core relay serve` sur votre propre serveur Linux, pas à pas |
| [Votre relais sur Cloudflare ou Docker](deploy.md#votre-propre-relais) | Déployer un relais sur votre compte Cloudflare ou lancer l’image Docker |
| [Sur un réseau d’entreprise](private-network.md) | Utiliser un relais en HTTP sur une adresse privée |
| [Liaison directe](direct-link.md) | Savoir quand le téléphone se passe du relais et comment désactiver la liaison directe |
| [Chrome](chrome.md) | Laisser Claude travailler dans vos profils Chrome |
| [Comptes](accounts.md) | Utiliser plusieurs comptes Claude Code et transférer une session d’un compte à l’autre |
| [Serveurs via SSH](server.md) | Lancer Claude Code sur un serveur Linux sans interface graphique et l’utiliser depuis un téléphone ou un navigateur |
| [Configurer Afar avec un agent IA](agents.md) | Demander à Claude, à Codex ou à un autre agent d’installer et de configurer Afar |
| [Mises à jour](updating.md) | Installer les nouvelles versions et savoir quelles données sont conservées |
| [Questions fréquentes](faq.md) | Approuver une action et recevoir des notifications sur téléphone, garder une session active, choisir un profil Chrome ou utiliser plusieurs comptes |
| [Dépannage](troubleshooting.md) | Résoudre les problèmes courants |
| [Confidentialité et sécurité](privacy-security.md) | Savoir ce qui est chiffré, ce que voit le relais et ce que peut faire un téléphone associé |

Pour signaler une vulnérabilité, consultez [SECURITY.md](../../SECURITY.md). La politique de confidentialité figure dans [PRIVACY.md](../../PRIVACY.md).

## Pour les développeurs

Les pages du dossier de documentation technique sont en anglais.

| Page | Contenu |
| --- | --- |
| [Présentation du projet](../dev/README.md) | Organisation du dépôt et premiers repères |
| [Architecture](../dev/architecture.md) | Mod, utilitaire local, relais, app mobile, diffusion en continu et modèle de menace |
| [Protocole](../dev/architecture.md#protocol) | Salons, boîtes aux lettres, enveloppe et types de messages. Le code se trouve dans [`packages/protocol`](../../packages/protocol/README.md) |
| [Chemins de connexion aux relais](../dev/relay-paths.md) | Joindre un ordinateur par plusieurs relais |
| [Liaison avec Chrome](../dev/chrome-link.md) | Protocole d’échange entre l’utilitaire local et l’extension de navigateur |
| [Environnements et comptes](../dev/environments.md) | Plusieurs environnements et comptes Claude Code sur le même ordinateur |
| [Tests](../dev/testing.md) | Suites de tests et commandes pour les exécuter |
| [Publication](../dev/releasing.md) | Gestion des versions, publication de l’utilitaire et de l’extension, déploiement |
| [Déploiement du relais partagé et de l’app](deploy.md#le-relais-partagé-et-lapp-mobile-maintenance) | Procédure de maintenance du relais hébergé et de l’app mobile |
