# Relais

<sub>[English](../relays.md) · [Tiếng Việt](../vi/relays.md) · [简体中文](../zh-CN/relays.md) · [日本語](../ja/relays.md) · [한국어](../ko/relays.md) · [Español](../es/relays.md) · [Português (Brasil)](../pt-BR/relays.md) · [Deutsch](../de/relays.md) · **Français**</sub>

Pour joindre votre ordinateur depuis le téléphone, vous n’avez aucun port à ouvrir. Les deux appareils établissent une connexion sortante vers un **relais**. Ce petit serveur transmet leurs messages chiffrés et les conserve brièvement dans une boîte aux lettres chiffrée si le téléphone est hors ligne. Le relais ne peut lire ni vos messages, ni les réponses de Claude, ni les noms de fichiers, ni les titres des sessions. Ces données sont [chiffrées de bout en bout](privacy-security.md).

## Quel relais choisir ?

| Relais | Usage conseillé | Coût | Guide |
| --- | --- | --- | --- |
| **Sur cet ordinateur avec Tailscale Funnel** (recommandé) | Une personne, au quotidien, sans serveur | Compte Tailscale gratuit | [Relais sans serveur](no-server.md) |
| **Votre propre relais Cloudflare** | Sans serveur ni service à laisser tourner chez vous | Offre gratuite de Cloudflare | [Configuration de Cloudflare](deploy.md#votre-compte-cloudflare-configuré-par-afar) |
| **Votre propre serveur** (`afar-core relay serve --team`), privé ou public | Une équipe, un bureau ou une machine toujours allumée | Votre serveur | [Relais auto-hébergé](self-hosted-relay.md) |
| **Docker** sur un ordinateur ou un serveur | Vous hébergez déjà des services dans Docker | Votre machine | [Déploiement avec Docker](deploy.md#votre-serveur-ou-un-ordinateur-toujours-allumé) |
| **Relais partagé d’Afar** (expérimental) | Pour un essai rapide | Gratuit et partagé | Aucune configuration |

Pour un usage quotidien, nous recommandons le relais sur votre ordinateur avec Tailscale Funnel. Il est gratuit, vous en avez l’usage exclusif et il démarre à chaque ouverture de session. Vous n’avez pas de serveur chez vous ? Afar peut configurer un relais sur votre compte Cloudflare gratuit. Pour une équipe, installez un relais sur un serveur que tous les membres peuvent joindre.

**Votre relais vous est réservé.** Sur cet ordinateur, seuls les programmes locaux qui détiennent le secret du relais peuvent créer des salons. Le relais Cloudflare qu’Afar configure possède sa propre clé d’accès, conservée sur votre ordinateur. Sur un serveur, un relais lancé avec `--team` exige lui aussi une [clé d’accès](deploy.md#réserver-le-relais-à-votre-équipe-avec-une-clé-daccès). Les téléphones n’en ont jamais besoin. La clé sert uniquement à autoriser un ordinateur à créer son salon.

## Le relais partagé

Le relais partagé d’Afar est expérimental et permet de faire un essai rapide. Comptez une minute pour l’association, sans rien configurer. Comme tout le monde partage la même offre gratuite, le relais peut ralentir, saturer ou s’interrompre temporairement. Chaque ordinateur dispose d’un quota quotidien. Une fois son quota épuisé, le texte cesse de défiler en direct sur les téléphones où l’app est ouverte. Les états des sessions, les demandes de décision et vos messages continuent de circuler. Pour un usage quotidien, passez à votre propre relais. Les téléphones le rejoignent automatiquement, sans autre scan.

## Choisir ou changer de relais

- La première fois que vous tapez `/afar`, vous choisissez le relais avant de recevoir le QR code.
- Par la suite, tapez `/afar relay` ou sélectionnez **Relay** dans le panneau `/afar`, puis choisissez une autre option. Afar demande confirmation avant tout changement.
- Pour utiliser un relais que vous exploitez déjà, tapez `/afar relay use <url>`. Afar vérifie qu’un relais Afar répond à cette adresse, puis demande sa clé d’accès si nécessaire. La clé reste sur cet ordinateur et n’est envoyée qu’à ce relais.
- `/afar relay reset` rétablit le choix par défaut.

Les téléphones déjà associés rejoignent automatiquement le nouveau relais, sans autre scan.

## Utiliser plusieurs relais à la fois

Un ordinateur peut être joignable par plusieurs relais, par exemple un relais au bureau sur le réseau interne et Tailscale Funnel depuis l’extérieur. Utilisez `/afar relay add` pour ajouter un chemin et `/afar relay remove` pour en retirer un. Si le chemin utilisé ne répond plus, le téléphone passe au prochain qui répond.

Le téléphone mesure aussi le temps de réponse sur chaque chemin à partir des échanges en cours. Il passe à un autre chemin si, sur au moins deux réponses récentes, celui-ci réduit le temps de réponse de moitié ou plus, avec un gain d’au moins 300 ms. Il peut revenir sur un chemin utilisé auparavant dès que son temps de réponse ne dépasse plus de 100 ms celui du chemin actuel. Il attend dix minutes avant de réessayer un chemin abandonné pour sa lenteur, puis plus longtemps à chaque nouvel essai. Cela évite les allers-retours. Le contenu à l’écran, les messages en file d’attente et les décisions en suspens sont conservés. Tant que la liaison directe transporte les échanges, le téléphone ne change pas de relais pour gagner en vitesse. Voir la [documentation technique sur les chemins de connexion](../dev/relay-paths.md).

## Quand l’ordinateur est occupé

Si l’ordinateur manque de ressources processeur ou de mémoire, ou si une session Claude Code reste occupée pendant une minute ou davantage, le téléphone devrait conserver sa connexion.

- L’utilitaire local d’Afar répond lui-même aux requêtes de présence du relais. Il maintient la connexion lorsque Claude Code ne répond plus. Les messages du téléphone attendent que Claude Code reprenne. Les tests de bout en bout, avec des blocages de 30 et 60 secondes, n’ont montré ni perte ni doublon.
- Si le relais tarde à répondre au téléphone, celui-ci ouvre une deuxième connexion en gardant la première. Il utilise celle qui répond d’abord. Il ne signale une coupure que si la seconde échoue elle aussi à joindre le relais.
- Sur cet ordinateur, le relais s’exécute avec une priorité supérieure à la normale sous Windows et comme service standard sous macOS. Il conserve ainsi du temps processeur pendant vos autres activités. Pour appliquer ce réglage à un relais installé avant ce changement, tapez une fois `/afar relay update` sur l’ordinateur ([mises à jour](updating.md)).

## Votre relais héberge aussi l’app

Votre propre relais sert aussi l’app mobile. Le QR code d’association ouvre donc Afar à votre adresse (nom en `*.ts.net`, adresse Cloudflare ou domaine). Vous ne dépendez plus de l’app hébergée par Afar. Les téléphones déjà associés continuent de fonctionner.

## La liaison directe

Si le réseau le permet, le téléphone et l’ordinateur établissent aussi une liaison WebRTC directe, toujours chiffrée de bout en bout. Les échanges empruntent cette liaison et repassent automatiquement par le relais si elle se coupe. L’écran d’accueil indique **Direct** tant qu’elle est active. Pour la désactiver, consultez le [guide de la liaison directe](direct-link.md).

## HTTP ou HTTPS

Au quotidien, utilisez HTTPS. Il est nécessaire pour les notifications, l’ajout à l’écran d’accueil, le scan depuis l’app et son déverrouillage par Face ID ou empreinte. Pour un essai sur un réseau privé, HTTP suffit si vous pouvez vous passer de ces fonctions ([réseau d’entreprise](private-network.md)).
