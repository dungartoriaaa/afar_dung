# La liaison directe

<sub>[English](../direct-link.md) · [Tiếng Việt](../vi/direct-link.md) · [简体中文](../zh-CN/direct-link.md) · [日本語](../ja/direct-link.md) · [한국어](../ko/direct-link.md) · [Español](../es/direct-link.md) · [Português (Brasil)](../pt-BR/direct-link.md) · [Deutsch](../de/direct-link.md) · **Français**</sub>

Quand le réseau le permet, le téléphone et l’ordinateur communiquent directement par un canal de données WebRTC. La liaison directe est activée par défaut. Elle est gratuite et ne demande ni compte, ni serveur, ni ouverture de port sur le routeur. Si elle cesse de fonctionner, Afar repasse automatiquement par le relais. Cette page s’adresse aux personnes qui utilisent Afar ainsi qu’aux agents qui travaillent sur le projet.

## Principe

- **Les mêmes messages, un trajet plus court.** Le canal transporte les mêmes enveloppes chiffrées de bout en bout que le relais. Le relais met les appareils en relation et conserve la boîte aux lettres pour les périodes où l’app du téléphone est fermée.
- **Aucun serveur supplémentaire.** Le téléphone propose la connexion dans le canal chiffré de l’association, avec les nouveaux types de messages `rtc.offer`, `rtc.answer`, `rtc.ice` et `rtc.bye`. Le relais ne change pas. Tous les relais conviennent : le relais partagé, un relais personnel ou celui qui s’exécute sur cet ordinateur (`afar-core relay serve`). Chaque appareil détermine ses adresses locales (candidats hôtes) et demande son adresse publique à un serveur STUN public et gratuit : `stun.cloudflare.com:3478`, ou celui de Google, `stun.l.google.com:19302`, en secours.
- **Les deux appareils prennent l’initiative.** Aucun n’a besoin d’une ouverture de port sur le routeur ni d’un VPN. Avec ICE, chaque appareil envoie des paquets de vérification à l’autre. Cela ouvre un chemin à travers la plupart des routeurs de domicile et de bureau.
- **Sur l’ordinateur**, la session qui détient le bail de connexion au relais lance `afar-core direct` à la première offre. Il s’agit d’un mode du même exécutable. Le mod ne dispose pas de sockets : il transmet les offres à l’utilitaire local et lit les enveloppes du téléphone sur sa sortie. Dès que la session qui lit cette sortie se termine, la sortie standard se ferme et l’utilitaire s’arrête. Il s’arrête aussi si aucune session ne communique avec lui pendant deux minutes. Une session dont le moteur est occupé pendant une minute conserve donc ses liaisons.

## Passage d’un chemin à l’autre

Les échanges commencent sur le relais. Afar emprunte la liaison directe dès qu’elle est ouverte et l’abandonne dès qu’elle cesse de fonctionner. Au changement de chemin, aucun message ne se perd et aucun n’arrive deux fois.

- Chaque message porte le numéro de séquence attribué par l’expéditeur. Pour chaque bloc, le destinataire retient le numéro le plus élevé qu’il a reçu. Il écarte un message qui arrive après un message plus récent du même bloc. Il faut donc préserver l’ordre des messages, même quand ils empruntent des chemins différents.
- **Passage à la liaison directe.** Tant que la liaison est en cours d’établissement ou ouverte, l’expéditeur garde une copie des messages envoyés par le relais jusqu’à ce que le destinataire en confirme la réception sur la liaison directe. À l’ouverture de la liaison, il y envoie d’abord les messages en attente de confirmation, dans l’ordre, puis les nouveaux. Les copies du relais qui arrivent plus tard sont écartées comme doublons. La mémoire tampon contient au plus 512 messages et 256 Kio. Si les plus anciens n’y tiennent plus, l’expéditeur attend leur confirmation ou l’expiration du délai de 60 secondes avant de changer de chemin. Si la liaison directe est désactivée ou qu’aucune ouverture n’est prévue, il ne conserve rien.
- **Retour au relais.** L’expéditeur conserve aussi les messages envoyés sur la liaison directe jusqu’à leur confirmation. Si la liaison se ferme, reste silencieuse pendant 8 secondes, accepte des messages sans en confirmer aucun pendant 10 secondes ou rencontre un échec d’écriture, il renvoie par le relais les seuls messages non confirmés, dans l’ordre et avant les nouveaux. Une liaison qui a échoué ne sert plus. La suivante reçoit un nouvel identifiant.
- **L’expéditeur agit même sans nouveau message.** Tant que des messages attendent leur confirmation sur la liaison, l’ordinateur en vérifie l’état toutes les 2 secondes. Si elle se ferme ou se bloque, il transmet aussitôt ces messages au relais. Avant de la déclarer bloquée, il lit auprès de l’utilitaire les dernières confirmations du téléphone. Une pause entre deux messages n’interrompt donc pas la liaison. Si le téléphone retrouve sa connexion au relais, il continue d’attendre sur la liaison directe les confirmations des messages envoyés par cette voie.
- **Changement de réseau.** Le passage du Wi-Fi au réseau mobile ou un changement d’adresse déclenche un redémarrage ICE sur la même liaison. Le canal reste ouvert s’il existe un nouveau chemin. Chaque appareil interprète le redémarrage comme un signe d’activité de l’autre. Après 4 secondes sans nouvelles du téléphone, l’utilitaire signale que la liaison est inactive. L’ordinateur se remet à interroger fréquemment le relais pour recevoir à temps la nouvelle offre du téléphone. L’utilitaire ferme la liaison après 15 secondes de silence. Le téléphone abandonne après 8 secondes. **Quand la page n’est plus visible** (écran verrouillé, changement d’app ou passage en arrière-plan sous iOS), le téléphone envoie aussitôt un message de fermeture. Les notifications push permettent alors de recevoir les alertes comme auparavant. Quand vous revenez dans l’app, si le téléphone a eu des nouvelles de l’ordinateur au cours des 15 dernières minutes, il retente la liaison dès que sa connexion au relais est rétablie, sans attendre de réponse à son ping.
- **Établissement de la liaison.** Le téléphone envoie son offre dès qu’il obtient un candidat que l’utilitaire peut joindre, au plus tard 1,5 seconde après le début de la tentative. Il peut s’agir d’un candidat STUN ou TURN. Les candidats hôtes du téléphone sont des noms mDNS que l’utilitaire ignore. Les candidats suivants sont envoyés dans des messages `rtc.ice`. Ceux d’un redémarrage ICE figurent dans l’offre de redémarrage et ne sont jamais envoyés avant elle. L’utilitaire répond dès qu’il reçoit la réponse STUN IPv4, que toutes les familles d’adresses ont répondu ou que 1,2 seconde s’est écoulée. Sur un ordinateur utilisant les deux familles, une réponse IPv6 seule ne met pas fin à l’attente. Ainsi, il peut aussi proposer son adresse IPv4 publique.
- **Nouvelles tentatives.** Après un échec, le téléphone attend d’abord 10 secondes, puis 1, 5 et 30 minutes. Si l’ordinateur indique que la liaison directe est désactivée ou que l’utilitaire n’est pas installé, le téléphone réessaie au bout de 10 minutes. S’il reste à autoriser l’utilitaire (AFAR_CORE_BIN désigne un programme que personne n’a accepté dans `/afar`), le délai est d’une minute. La liaison s’ouvre donc environ une minute après la sélection de **Use it**. Le téléphone ne tente la liaison qu’avec un ordinateur qui a donné signe de vie dans la dernière minute.
- **La boîte aux lettres reste sur le relais.** Les messages destinés à un téléphone dont l’app est fermée, les décisions qui peuvent attendre une semaine et toutes les offres et réponses continuent de passer par le relais. Les décisions d’autorisation y passent toujours, même si la liaison directe est ouverte. Elles restent dans la boîte aux lettres et gardent leur place parmi les mises à jour de la session.
- **L’ordinateur interroge moins souvent le relais.** Tant que tous les téléphones dont l’app est ouverte disposent d’une liaison active, le mod conserve sa cadence lente : une requête toutes les 15 secondes pendant qu’une session travaille, au lieu de toutes les 3 secondes. Dès qu’une liaison devient silencieuse ou se ferme, il reprend la cadence rapide. À chaque ouverture de liaison, il interroge le relais immédiatement. Si l’utilitaire dispose d’un socket vers le relais (le cas habituel), ou si le relais s’exécute sur cet ordinateur, les requêtes périodiques sont inutiles. Une offre du téléphone arrive dès son envoi.
- **Messages volumineux.** Le canal les transmet par fragments de 16 Kio au plus. Le texte de l’enveloppe est découpé en 64 parties maximum de 15 000 caractères, puis réassemblé dans l’ordre à destination. Cette taille convient aux canaux de données de tous les navigateurs.

La règle commune figure à un seul endroit, `DirectPath` dans `packages/protocol/src/direct.ts`. Les deux expéditeurs l’utilisent : la liaison du téléphone (`web/src/remote/direct.ts`) et la boîte d’envoi de chaque session sur l’ordinateur (`plugin/src/bridge/outbox.ts`).

## Confidentialité

- **Le relais ne voit que la signalisation chiffrée.** Comme tout autre message, les offres, réponses et candidats sont chiffrés avec la clé d’association. Le relais ne voit que leur taille et l’heure à laquelle ils transitent. Il ne peut pas les distinguer des autres messages.
- **Personne ne peut s’interposer.** L’empreinte DTLS qui protège le canal est transmise exclusivement dans le canal authentifié de bout en bout. Le relais ne peut donc pas s’interposer entre les deux appareils.
- **Deux couches de chiffrement.** Le canal de données est chiffré avec DTLS. Chaque enveloppe qu’il transporte reste chiffrée avec la clé d’association, comme sur le relais.
- **Ce qui change.** Grâce aux candidats, le téléphone et l’ordinateur découvrent les adresses IP locales et publiques l’un de l’autre. Auparavant, seul le relais les voyait. Quand un appareil demande son adresse publique au serveur STUN, celui-ci voit uniquement cette adresse. Si TURN est activé, le serveur TURN transporte le trafic chiffré.
- Désactiver la liaison directe sur l’un des appareils met fin à ces échanges.

## Pare-feu Windows

À la première tentative de connexion d’un téléphone, l’utilitaire ouvre un port UDP sur l’adresse réseau de l’ordinateur. Windows peut alors afficher le message **Windows Defender Firewall has blocked some features of this app** pour `afar-core`, avec les choix **Autoriser** et **Annuler**. Afar fonctionne dans les deux cas :

- **Autoriser** laisse entrer directement les premiers paquets du téléphone.
- **Annuler** (ou fermer la fenêtre) maintient le blocage du trafic entrant non sollicité. Sur la plupart des réseaux, les vérifications envoyées par l’utilitaire ouvrent un chemin de retour aux réponses du téléphone et la liaison s’établit quand même. Si elle échoue, tout le trafic continue de passer par le relais.

Windows mémorise la réponse pour ce fichier et ne repose pas la question. Afar ne demande jamais les droits d’administration et n’ajoute lui-même aucune règle de pare-feu. Un Mac dont le pare-feu applicatif est activé peut poser une question similaire. Les réponses ont les mêmes effets, mais ce point n’a pas été vérifié sur Mac.

## Désactiver la liaison directe

- **Sur le téléphone**, ouvrez **Paramètres** > **Connexion** et désactivez **Connexion directe**. Le téléphone ferme la liaison et ne tente plus de l’ouvrir.
- **Sur l’ordinateur**, saisissez `/afar direct off`. Les téléphones reçoivent une réponse négative et redemandent au bout de 10 minutes. L’utilitaire s’arrête en quelques secondes et envoie un message de fermeture sur ses liaisons. Les téléphones repassent immédiatement par le relais. Pour réactiver la liaison, saisissez `/afar direct on`.

## Identifier le chemin utilisé

- **Sur le téléphone**, l’état de la connexion affiche « En ligne · Direct » ou « En ligne · Via le relais », dans la langue de l’app. Si l’utilitaire attend votre autorisation, l’app indique aussi où la donner : choisissez **Use it** dans `/afar` sur l’ordinateur.
- **Sur l’ordinateur**, `/afar status` affiche une ligne **Direct**, par exemple **Direct: on. iPhone direct, Pixel via relay now.** Elle indique aussi si la liaison est désactivée ou pourquoi elle est indisponible, par exemple si l’utilitaire n’est pas encore installé. Tout passe alors par le relais.

## TURN (facultatif)

Sur les réseaux qui ne permettent pas de liaison directe, TURN achemine les paquets chiffrés du canal via un serveur. Il est désactivé par défaut et n’ajoute aucun serveur propre à Afar. Si vous activez **Utiliser un serveur TURN** dans **Paramètres** > **Connexion**, sous **Connexion directe**, le téléphone demande des identifiants TURN de courte durée au relais. Celui-ci les génère avec sa propre clé Cloudflare TURN s’il en possède une. Le téléphone les attend au plus 5 secondes, puis tente une seule connexion. Le relais ne délivre d’identifiants que si l’ordinateur lui est connecté par WebSocket. Sinon, il répond `computer-offline`. Tant que l’utilitaire s’exécute, il garde ce WebSocket ouvert ([architecture](../dev/architecture.md#connection-modes)) et le téléphone peut obtenir ses identifiants. Si l’ordinateur se contente d’interroger périodiquement le relais (sans utilitaire local), le téléphone continue sans TURN. Il en va de même avec le relais sur cet ordinateur, qui ne dispose d’aucun service TURN et répond `turn-unavailable`. Le relais transporte le trafic comme auparavant.

## Mesures

Essai sur un ordinateur Windows : Chromium sans interface graphique a exécuté le code réel du téléphone (`web/src/remote/direct.ts`) face à une version de distribution de `afar-core direct`. Tous les sockets utilisaient 127.0.0.1. Un substitut du relais dans le processus a assuré la signalisation. Aucun déploiement n’a été nécessaire. Le test a vérifié que chaque message arrivait exactement une fois et dans l’ordre, dans les deux sens.

| | Trafic régulier (un message toutes les 200 ms dans chaque sens, pendant 30 s) | Essai en charge (un message toutes les 30 ms environ dans chaque sens, 11 messages de 150 ko dans chaque sens, fermeture de la liaison et arrêt forcé de l’utilitaire en cours de transmission) |
| --- | --- | --- |
| Messages dans chaque sens | 154, tous reçus une seule fois et dans l’ordre | 1 649, tous reçus une seule fois et dans l’ordre |
| Envoyés directement | 147 sur 154 (les 7 autres sont partis avant l’ouverture de la liaison) | 580 dans un sens et 579 dans l’autre, soit tous les messages envoyés pendant que la liaison était ouverte |
| Délai d’ouverture de la liaison | 1,9 s | 2,0 s |
| Aller-retour sur la liaison (boucle locale) | Médiane de 2,0 ms, 95ᵉ centile de 3,6 ms | Médiane de 1,6 ms, 95ᵉ centile de 2,4 ms |
| Messages via le relais | 18 au lieu de 370 (95 % de moins) | 2 478 au lieu de 3 800 (35 % de moins, avec une coupure volontaire d’environ 32 s sur 50) |
| Fermeture de la liaison par l’ordinateur | | Retour au relais en 31 ms, puis à la liaison directe après 10,7 s (délai de la première nouvelle tentative) |
| Arrêt forcé de l’utilitaire | | Retour au relais après 10,1 s (le téléphone a détecté la panne après avoir accordé les 8 s prévues au redémarrage ICE), puis à la liaison directe après 21 s |

Un essai complémentaire, réalisé pendant la revue, portait sur le trafic intermittent. Seul l’ordinateur envoyait des messages, un toutes les 12 secondes pendant 50 secondes, avec une décision d’autorisation un message sur deux. Les 5 messages sont arrivés une seule fois et dans l’ordre, dont 4 sur la liaison directe. Les deux décisions sont passées par le relais. La liaison est restée ouverte pendant chaque pause et n’a jamais été signalée comme inactive. En activant les noms mDNS de Chromium (les deux candidats proposés se terminaient par `.local`), l’essai à trafic régulier a donné les mêmes résultats. La liaison s’est ouverte après 1,9 s.

Qu’est-ce que cela représente pour le quota quotidien gratuit du relais ? Le relais ne stocke plus les messages envoyés en direct à un téléphone dont l’app est ouverte. Sans liaison directe, une heure de suivi en direct consomme environ 7 000 à 10 000 unités. Il s’agit presque uniquement de requêtes : l’ordinateur envoie des données chaque seconde pendant la diffusion d’une session et interroge le relais toutes les 3 secondes tant que l’app reste ouverte. Avec la liaison directe, le mod remet les messages destinés au téléphone à l’utilitaire sur l’ordinateur et n’interroge le relais que toutes les 15 secondes. On passe de 1 200 à 240 requêtes par heure, soit de 2 400 à 480 unités. S’y ajoutent une offre et une réponse à chaque ouverture de la liaison, ainsi que le trafic qui passe encore par le relais tant qu’il n’y a pas de liaison directe. Le total est estimé à environ 500 unités par heure de suivi. Cette estimation s’appuie sur le code et sur les proportions mesurées ci-dessus. La consommation n’a pas été mesurée sur un relais réel.

## Pour les agents et les développeurs

**Code**

| Élément | Emplacement |
| --- | --- |
| Règle commune, trames, confirmations et constantes | `packages/protocol/src/direct.ts` et les lecteurs de `rtc.*` dans `packages/protocol/src/messages.ts` |
| Liaison et paramètres du téléphone | `web/src/remote/direct.ts` et `web/src/remote/direct-prefs.ts`, intégrés dans `web/src/remote/live.ts`. Paramètres dans `web/src/screens/Settings.tsx` |
| Utilitaire local | `core/src/direct/` (`mod.rs` pour les sockets, STUN et la sortie, `api.rs` pour l’API locale, `peer.rs` pour la liaison de chaque téléphone avec str0m, `frames.rs` et `stun.rs`) |
| Mod | `plugin/src/bridge/direct.ts` (lancement de l’utilitaire, réponse aux offres et API), `plugin/src/bridge/outbox.ts` (chemin de chaque expéditeur), `plugin/src/mirror/transport.ts` (signalisation et trames) et `plugin/src/route.ts` (`/afar status` et `/afar direct`) |

**Format des échanges.** La signalisation utilise des messages chiffrés ordinaires : `rtc.offer {linkId, sdp}`, `rtc.answer {linkId, sdp}`, `rtc.ice {linkId, candidates}` (1 à 32 lignes de candidats) et `rtc.bye {linkId?, reason, detail?}`. Le motif vaut `off`, `unavailable`, `failed` ou `closed`. Si l’utilitaire attend une autorisation, `unavailable` est accompagné de `detail: unaccepted` (un téléphone qui ne reconnaît pas ce détail attend toujours 10 minutes). Ces messages utilisent leurs propres blocs de séquence et passent toujours par le relais. Le canal porte le libellé `afar` et garantit la livraison dans l’ordre. Chaque message du canal prend l’une des formes suivantes :

- Le JSON d’une enveloppe chiffrée.
- `{"t":"ack","marks":[[block,seq],...]}`, avec les 32 blocs les plus récents du destinataire.
- `{"t":"hb"}`, envoyé au moins une fois toutes les 2 secondes.
- `{"t":"bye"}`.
- Un fragment `{"t":"p","id","i","n","d"}`.

**Utilitaire local.** `afar-core direct --room <id> --parent-pid <pid> [--bind <ip>]... [--stun none|host:port]`. L’utilitaire ouvre un port UDP sur l’adresse de la route par défaut (IPv4 et IPv6), ou uniquement sur les adresses indiquées par `--bind`. Sa première ligne de sortie est `{"type":"ready","port","token","helperVersion","direct":1}`. Il écrit ensuite `{"type":"link","peer","linkId","state":"open"|"quiet"|"closed","reason"}` et `{"type":"frame","peer","envelope"}`, ainsi qu’une ligne vide toutes les 5 secondes que les lecteurs ignorent. Si cette écriture échoue, la session qui lisait la sortie est terminée et l’utilitaire s’arrête aussitôt. La liaison devient inactive après 4 secondes sans nouvelles du téléphone, qui envoie ses signes d’activité à 3 secondes d’intervalle au plus. Elle repasse à l’état ouvert dès que le téléphone donne de ses nouvelles, et se ferme après 15 secondes de silence. L’API de boucle locale (jeton Bearer, uniquement sur 127.0.0.1) propose les opérations suivantes :

- `POST /v1/rtc/offer`, `/v1/rtc/ice`, `/v1/rtc/close`. Le rejet d’une offre n’interrompt pas la liaison en cours. `ice` ignore les lignes de candidats inutilisables, comme les noms `.local` du téléphone. L’API ne renvoie 400 que si aucune ligne n’est exploitable.
- `POST /v1/rtc/send` renvoie les derniers repères de séquence du téléphone, ou 409 si la liaison n’est pas ouverte.
- `POST /v1/rtc/ack`.
- `GET /v1/rtc/peers`.
- `POST /v1/heartbeat` (toutes les 5 secondes, l’utilitaire s’arrête au bout de deux minutes sans signe d’activité, mais un échec isolé ne suffit pas à l’arrêter) et `/v1/shutdown`.

**Pourquoi str0m ?** L’utilitaire s’appuie sur [str0m](https://github.com/algesten/str0m) 0.26 (sans gestion directe des entrées-sorties, canaux de données sur SCTP et ICE avec redémarrage). Sur Windows (CNG) et macOS, il utilise la cryptographie du système. Sur Linux, il utilise le moteur cryptographique de str0m écrit entièrement en Rust. Avec cargo-zigbuild, les versions pour musl se compilent sur une autre plateforme sans chaîne de compilation C. Cette architecture sans entrées-sorties propres convient au fonctionnement de l’utilitaire sur un seul thread. Elle permet de conserver `#![forbid(unsafe_code)]` dans notre crate et de tester la liaison en mémoire face à un second pair str0m. webrtc-rs apporterait sa propre infrastructure asynchrone et des fonctions multimédias dont nous n’avons pas l’usage. str0m ajoute environ 2,1 Mo à l’exécutable Windows, qui occupe 4,6 Mo au total avec str0m et ses crates SCTP et DTLS compilés pour réduire leur taille. Le moteur cryptographique entièrement en Rust ajoute encore environ 1,5 Mo. L’exécutable Windows ainsi compilé occupe 6,1 Mo. On s’attend donc à rester proche de l’objectif de 6 Mo sur Linux, où la taille n’a pas été mesurée.

**Tests**

- `cargo test -p afar-core` : trames, STUN, liaison avec un téléphone simulé en mémoire (ouverture, signes d’activité et silence, fermeture, expiration du délai, redémarrage ICE) et test du processus en boucle locale (`core/tests/direct.rs`).
- `packages/protocol/test/direct.test.ts` : trames et règle de changement de chemin.
- `web/src/remote/direct.test.ts` : liaison du téléphone avec une RTCPeerConnection simulée.
- `plugin/tests/direct-link.test.ts` : offres, désactivation, trames, retour de la boîte d’envoi au relais, renvoi, nouvelle vérification et pause, décisions via le relais, réception d’une trame directe pendant un changement de relais et détection d’une liaison inactive.

L’essai avec Chromium décrit plus haut a été réalisé en dehors du dépôt. Un script Node a lancé l’utilitaire avec `--bind 127.0.0.1 --stun none`, regroupé le code du téléphone dans une page servie par interception des requêtes et piloté Chromium sans interface graphique avec `--allow-loopback-in-peer-connection`.
