# Déployer le relais et l’app mobile

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · [简体中文](../zh-CN/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [Português (Brasil)](../pt-BR/deploy.md) · [Deutsch](../de/deploy.md) · **Français**</sub>

Deux composants sont accessibles sur Internet, tous deux sur les offres gratuites de Cloudflare : le relais, un Worker avec des Durable Objects, et l’app mobile, des fichiers statiques servis par un second Worker sur sa propre origine. Aucun autre composant ne tourne ailleurs.

La première partie explique comment configurer votre propre relais, à la main ou avec un agent IA. La suite décrit les opérations de maintenance du relais partagé et de l’app mobile.

## Votre propre relais

Le relais partagé d’Afar est expérimental et permet de faire un essai rapide. Il peut être lent ou indisponible en période de forte affluence. L’association prend une minute et vous n’avez rien à installer. Le relais fonctionne sur l’offre gratuite de Cloudflare et répartit son quota journalier entre les ordinateurs. Lorsqu’un ordinateur a épuisé sa part, la diffusion en direct marque une pause sur les téléphones où l’app est ouverte. Les états des sessions, les décisions, les réponses et les messages du téléphone continuent de circuler. **Pour aller au-delà d’un essai, utilisez votre propre relais.** Il est également gratuit, seuls vos ordinateurs peuvent l’utiliser et sa configuration se fait en une étape.

Deux options recommandées demandent seulement cet ordinateur et un compte gratuit. **Sur cet ordinateur, sans serveur :** votre ordinateur sert de relais et Tailscale Funnel le publie. C’est la solution la plus durable. Elle ne consomme aucun quota Cloudflare et nécessite seulement un compte Tailscale gratuit et Tailscale sur l’ordinateur. Rien à installer sur le téléphone. Comme toujours, l’ordinateur doit rester éveillé. Les étapes par système, les limites de Funnel et les instructions à donner à un agent figurent dans [no-server.md](no-server.md). **Votre propre relais Cloudflare gratuit :** Afar le déploie sur votre compte en deux minutes environ (voir ci-dessous). Pour une équipe ou une machine toujours allumée, un serveur avec Docker convient aussi.

### La méthode recommandée : une étape depuis Afar

Si aucun téléphone n’est encore associé, au premier appel de `/afar`, Afar demande **How should your phone reach this computer?** avant de montrer le QR code. La première option est un relais sur cet ordinateur si Tailscale Funnel peut y fonctionner. Sinon, le relais de votre propre compte Cloudflare arrive en tête. Le relais partagé expérimental d’Afar apparaît en dernier. Chaque choix suit ensuite l’étape correspondante du tableau, et le QR code est créé sur le relais choisi. Après l’association, cliquez sur **Make it unlimited** à la ligne **Relay** du panneau `/afar` (après l’association et dans l’onglet **Setup**), tapez `/afar relay` ou demandez à Claude « Configure mon propre relais Afar ». Claude utilise l’outil `relay_setup` du mod. Afar indique le relais actif et le quota déjà consommé aujourd’hui, puis vous pose une question. Rien ne se lance sans votre accord :

| Choix | Résultat |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** (toujours en premier) | Si Tailscale est connecté, après votre accord Afar démarre `afar-core relay serve` sur cet ordinateur, programme son lancement à chaque ouverture de session, le publie avec `tailscale funnel --bg 8788` et transfère vos téléphones vers `https://<machine>.<tailnet>.ts.net`. Si Tailscale manque, il affiche la commande d’installation pour votre système. Si la session est fermée, il indique comment vous connecter. Si Funnel est désactivé, il fournit le lien pour l’activer ([no-server.md](no-server.md)). |
| **Run my own relay here, reachable through my Tailscale** (si Docker est présent et Tailscale en cours d’exécution) | Pour configurer le relais Docker avec une clé, suivez les [étapes sur le serveur](#votre-serveur-ou-un-ordinateur-toujours-allumé) avec le fichier d’environnement privé. Choisissez Tailscale Funnel pour obtenir l’adresse HTTPS. |
| **Run my own relay here** (Docker détecté, sans Tailscale) | Suivez les [étapes sur le serveur](#votre-serveur-ou-un-ordinateur-toujours-allumé) pour démarrer le conteneur avec son fichier de clé, puis saisissez son adresse HTTPS sous **Other**. |
| **My own Cloudflare relay (free, about 2 minutes)** | Après votre accord, Cloudflare s’ouvre dans votre navigateur pour vous permettre de vous connecter. Afar déploie le relais sur votre compte, définit sa clé d’accès, le vérifie et transfère les téléphones (détails ci-dessous). |
| **My own server or always-on computer** (si Docker est absent de cette machine) | Afar indique les étapes à suivre sur le serveur, puis demande son adresse (voir ci-dessous). |
| Vous avez déjà une adresse | Saisissez-la sous **Other**. |
| **Keep the shared relay** | Vous conservez le relais partagé. |

Afar vérifie ensuite avec `GET /v1/info` que l’adresse correspond à un relais Afar qui autorise l’app mobile. Les téléphones basculent à la prochaine ouverture d’Afar sans avoir à rescanner de code ([fonctionnement](../dev/architecture.md#self-hosting)). Un téléphone sur lequel Afar n’est pas ouvert sous 7 jours devra être associé à nouveau. `/afar relay use <https address>` et `/afar relay reset` (retour au relais partagé) font de même sans la question. Une fois que les téléphones utilisent le relais indiqué par `AFAR_RELAY_URL`, cette variable est prioritaire sur ces réglages (voir ci-dessous).

### L’app mobile sur votre domaine

Votre relais sert aussi l’app mobile. Le QR code l’ouvre donc à l’adresse du relais (`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, le domaine de votre serveur ou `https://<machine>.<tailnet>.ts.net`). Vous ne dépendez plus de l’app hébergée par Afar. La version est identique et déployée en même temps que le relais, sans réglage supplémentaire. Voir le [fonctionnement](../dev/architecture.md#the-app-on-a-relay-of-your-own).

1. Configurez le relais depuis Afar en une étape, avec `pnpm deploy:own-relay --access-key` ou avec l’image Docker et son fichier de clé.
2. Tapez `/afar` ou appuyez sur **New code**. Sous le QR code, le panneau indique **The app now loads from your own address: &lt;host&gt;**.
3. Scannez le QR code et associez le téléphone. Sur iPhone, ajoutez Afar à l’écran d’accueil depuis cette adresse.

Sur les téléphones déjà associés, l’app garde son adresse d’installation et suit les changements de relais comme auparavant. L’installer depuis la nouvelle adresse est facultatif : ouvrez cette adresse sur le téléphone, ajoutez l’app à l’écran d’accueil et associez-la avec un nouveau code. Tous les relais qu’Afar configurera par la suite accepteront aussi ces téléphones.

Dépannage :

- **Le QR code ouvre toujours l’app hébergée par Afar.** Vérifiez que `curl <relay>/v1/info` affiche `"app"`. En son absence, trois causes sont possibles. L’utilitaire était indisponible et Afar a déployé le relais Cloudflare sans l’app (un message vous en a informé, relancez la configuration). L’image Docker est ancienne (téléchargez-la à nouveau). Ou le relais est hébergé dans un sous-chemin derrière un proxy (l’app nécessite la racine de l’adresse). Si `AFAR_APP_ORIGIN` est définie, elle est prioritaire.
- **L’app affiche `origin-refused` sur un serveur derrière un proxy.** Le proxy doit transmettre l’en-tête `Host` d’origine ou définir `X-Forwarded-Host`. Caddy fait les deux. Avec nginx, ajoutez `proxy_set_header Host $host;`.
- **Le transfert vers un relais géré manuellement échoue avec « does not let the phone app in ».** Sur ce relais, donnez à `ALLOWED_APP_ORIGINS` la liste indiquée par Afar : l’app hébergée par Afar et chaque adresse depuis laquelle des téléphones ont été associés, séparées par des virgules. Réessayez.

### Votre compte Cloudflare, configuré par Afar

Afar copie le relais qu’il embarque dans le dossier de données du plugin. C’est le même Worker que le relais partagé. Il est livré dans le dossier `relay-bundle/` du plugin avec son `wrangler.toml`, les deux Durable Objects et leur migration, sans quota par ordinateur. Afar y lance Wrangler, l’outil de Cloudflare, avec `npx --yes --ignore-scripts wrangler@4.164.0`. La version correspond exactement à celle fixée dans `relay/package.json`. Le téléchargement n’exécute aucun script d’installation de paquet, car le déploiement n’en a pas besoin :

1. Afar lance `wrangler deploy` sous un nom propre, `afar-relay-` suivi de six lettres ou chiffres. L’utilitaire d’Afar écrit les fichiers statiques de l’app mobile aux côtés du Worker : c’est donc la version embarquée dans l’utilitaire qui est publiée. Si Wrangler n’est pas connecté, `wrangler login` ouvre Cloudflare dans le navigateur. Connectez-vous ou créez un compte gratuit, puis le déploiement reprend. Wrangler conserve ses propres identifiants. Afar ne les lit, ne les affiche et ne les stocke jamais.
2. Si vous avez plusieurs comptes Cloudflare, Afar vous demande lequel utiliser. Un compte qui n’a jamais déployé de Worker doit d’abord choisir son nom `workers.dev` gratuit. Afar fournit la page Cloudflare où le choisir, puis relance le déploiement.
3. Afar lit l’adresse affichée par Wrangler, `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, attend qu’elle réponde et vérifie la clé d’accès. Un nouveau nom `workers.dev` peut prendre quelques minutes avant de répondre. Lors de la première configuration, Afar génère une clé, l’enregistre dans le secret `RELAY_ACCESS_KEY` du Worker et attend que `/v1/info` indique `"keyRequired": true`. Il conserve ensuite la clé sur cet ordinateur et transfère les téléphones vers le relais. Lors d’une mise à jour, la clé reste la même si le relais en exige une et qu’Afar la possède déjà. Les salons existants gardent leurs propres jetons.
4. La session Wrangler peut administrer tout votre compte Cloudflare et reste sur cet ordinateur. Afar n’en aura de nouveau besoin que pour mettre à jour le relais. Il indique donc à la fin comment déconnecter Wrangler : `npx --yes --ignore-scripts wrangler@4.164.0 logout`.

Il faut Node 22 ou ultérieur. En son absence, Afar le signale et propose le bouton [**Deploy to Cloudflare**](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) (utilisable dès que le dépôt est public) et la méthode Docker. Relancer la configuration met à jour le même Worker vers la version du relais embarquée dans Afar.

Les quotas journaliers de l’offre gratuite de Cloudflare sont remis à zéro à 00:00 UTC. Workers autorise 100 000 requêtes ([limites de Workers](https://developers.cloudflare.com/workers/platform/limits/)). Pour les Durable Objects, vous disposez de 100 000 requêtes, 13 000 Go-s de durée, 5 millions de lignes lues, 100 000 lignes écrites et 5 Go de stockage ([tarifs des Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Une fois une limite atteinte, les requêtes échouent jusqu’à la remise à zéro, sans facturation. Vous disposez de toute la journée, soit environ trois fois la part d’un ordinateur sur le relais partagé. L’offre Workers Paid supprime les plafonds journaliers et augmente les quotas mensuels (voir les mêmes pages). Un serveur à vous échappe entièrement aux limites Cloudflare. Le relais suit sa consommation journalière avec `DAILY_REQUEST_BUDGET` et vous avertit à partir de 80 %.

### Votre serveur ou un ordinateur toujours allumé

La configuration se fait à deux endroits.

**Sur le serveur** (toute machine toujours allumée avec Docker) :

1. Créez une seule fois un fichier privé pour la clé dans un répertoire que vous contrôlez. Conservez-le pour les mises à jour.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   Démarrez le relais avec ce fichier. Il n’écoute que sur le port local 8787, conserve ses données dans un volume et redémarre avec le système :

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   L’image est publiée à chaque version du relais (voir ci-dessous). Avant la première publication, construisez-la depuis une copie du dépôt avec `docker build -f relay/Dockerfile -t afar-relay .`.

2. Donnez-lui une adresse https fixe avec l’une de ces méthodes :

   - **Caddy**, avec un domaine dont le DNS pointe vers le serveur. Ouvrez les ports 80 et 443, Caddy obtient lui-même le certificat : `caddy reverse-proxy --from relay.example.com --to localhost:8787`. Tout autre proxy inverse qui relaie les WebSockets convient aussi.
   - **Un tunnel Cloudflare nommé** sur votre domaine, qui doit être géré par Cloudflare. Dans le tableau de bord, créez un tunnel avec un nom d’hôte public pointant vers `http://localhost:8787`, puis lancez la commande `cloudflared tunnel run --token <token>` affichée ([créer un tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)).
   - **Tailscale Funnel**, avec un nom `*.ts.net` fixe, sans domaine à vous : `tailscale funnel --bg 8787`. HTTPS et l’attribut `funnel` doivent être activés pour votre tailnet ([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).

   Évitez les tunnels rapides (`cloudflared tunnel --url` avec une adresse `trycloudflare.com`). Leur adresse change à chaque démarrage et les téléphones perdraient le relais après un redémarrage ([tunnels rapides](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)).

3. Vérifiez que `/v1/info` indique `"keyRequired": true` à l’adresse HTTPS. Copiez l’adresse, par exemple `https://relay.example.com` ou `https://<machine>.<tailnet>.ts.net`.

**Sur l’ordinateur avec Afar**, ouvrez `/afar relay` et saisissez l’adresse sous **Other**. Quand Afar vous demande la clé, saisissez la valeur qui suit `RELAY_ACCESS_KEY=` dans le fichier `relay.env` du serveur. Les téléphones basculent automatiquement.

Sur votre serveur, les limites Cloudflare ne s’appliquent pas. L’image désactive le quota journalier du relais et la part de chaque ordinateur (`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`). Aucune requête n’attend donc de quota disponible. Pour une équipe sur un même serveur, [afar-core](#relais-déquipe-sur-votre-serveur) consomme moins de ressources.

### Sur un réseau d’entreprise sans domaine

Un relais sur un serveur interne à l’adresse `http://<private-ip>:<port>`, sans domaine ni certificat, convient pour un essai pilote. Les serveurs de travail utilisent ce relais, et les téléphones et portables du réseau ouvrent l’app qu’il sert. Les messages restent chiffrés de bout en bout, mais la page elle-même n’est pas protégée. Les notifications, l’installation, le scan par la caméra dans l’app, le verrouillage par clé d’accès et l’usage hors ligne nécessitent https. Voir la procédure, la liste complète des adresses privées acceptées en http et le passage à https dans [private-network.md](private-network.md).

### Réserver le relais à votre équipe avec une clé d’accès

Sur votre propre relais, la création d’un salon exige une clé. Les téléphones utilisent leurs tickets d’association et leurs jetons de salon. Les salons créés avant la mise en place d’une clé continuent de fonctionner.

- **Sur cet ordinateur avec Tailscale Funnel**, Afar crée un secret local. Seul un programme qui le présente directement sur le port de l’interface de bouclage peut créer un salon. Le relais refuse les demandes de création transmises par Funnel.
- **Sur votre compte Cloudflare**, Afar définit le secret du Worker lors de la configuration et en conserve la valeur. Si vous déployez vous-même depuis un clone, utilisez `pnpm deploy:own-relay --access-key` pour le premier déploiement. La commande affiche la clé une seule fois dans votre terminal. Pour un Worker déployé manuellement, définissez `RELAY_ACCESS_KEY` avec `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` dans le compte auquel il appartient.
- **Sur votre serveur**, Docker lit la clé dans le fichier d’environnement privé créé plus haut. `afar-core relay serve --team` exige `RELAY_ACCESS_KEY` au démarrage. Le script d’installation du relais d’équipe génère la clé pour vous.

Pour un serveur ou un Worker déployé manuellement, saisissez l’adresse sur chaque ordinateur dans `/afar relay`, sous **Other**. Le relais indique `"keyRequired": true` en réponse à `GET /v1/info` et Afar vous demande la clé sur l’ordinateur. Si vous utilisez `relay_setup`, saisissez la clé dans la boîte de dialogue d’Afar. Pour une configuration sans intervention, définissez `AFAR_RELAY_URL` et `AFAR_RELAY_KEY` dans l’environnement privé de l’ordinateur.

**`AFAR_RELAY_KEY`** est la clé du relais indiqué par `AFAR_RELAY_URL` et n’est envoyée qu’à celui-ci. Si vous configurez un serveur avec `--relay <url> --relay-key <key>`, la configuration transmet les deux valeurs à Claude Code dans ces variables. Afar conserve la clé saisie dans `/afar relay` dans son propre stockage à côté du jeton du salon, par adresse de relais. Il ne l’envoie que lorsque cet ordinateur crée un salon sur ce relais : première association, transfert ou récupération. Elle ne figure jamais dans un QR code ou un lien d’association, sur un téléphone, dans la transcription ou dans un journal.

Si le relais refuse la clé, la création du salon s’arrête. Afar supprime la clé conservée et indique comment la saisir à nouveau. Le relais compare les clés en temps constant et répond `401` avec `relay-key-required` si la clé manque, ou `relay-key-wrong` si elle est incorrecte. Une fois le plafond de créations par adresse et par heure dépassé, il répond `429 rate-limited` jusqu’à la fin de l’heure. Sur un relais protégé par une clé, le plafond par défaut est de 600 nouveaux salons par adresse et par heure, ce qui permet à une équipe de démarrer depuis une même adresse au bureau. `RELAY_ROOMS_PER_HOUR` fixe ce nombre, 0 désactive la limite. Le Worker compte aussi les essais avec une clé incorrecte. `afar-core relay serve` bloque également une adresse après 12 clés incorrectes en une heure. Pour changer de clé, configurez la nouvelle sur le relais et communiquez-la à chaque ordinateur. Les salons existants continuent de fonctionner avec leurs propres jetons.

### Relais d’équipe sur votre serveur

Pour une équipe sur un serveur interne, choisissez `afar-core relay serve --team`. Ce programme de 5 Mo ne demande ni Docker ni environnement d’exécution supplémentaire. Il conserve les salons dans un dossier et embarque l’app mobile qu’il sert à sa propre adresse. Pour un essai pilote, ouvrez `http://<private IP>:<port>` sur le réseau du bureau. Plus tard, placez le même relais derrière Caddy avec https sur un domaine. Les téléphones suivent automatiquement.

1. **Dimensionnez la machine.** Lors d’un essai sur un portable ([architecture](../dev/architecture.md#many-computers-on-one-relay)), 200 ordinateurs diffusant simultanément vers 3 téléphones chacun ont consommé 0,34 cœur de processeur et 21 Mo de mémoire (29 Mo en pointe). Pour 50 ordinateurs, les chiffres étaient de 0,09 cœur et 12 Mo. Chaque socket ouvert demande environ 15 Ko et un descripteur de fichier, et chaque salon actif un descripteur de plus. Pour 30 à 40 utilisateurs intensifs, une petite VM suffit : 1 vCPU, 512 Mo de mémoire et 2 Go de disque. La boîte aux lettres de chaque salon est plafonnée à 20 Mo. Quand les téléphones suivent les sessions, presque rien n’est stocké. Utilisez Linux avec systemd, sur x86-64 ou ARM64.
2. **Récupérez afar-core pour Linux.** Le script ci-dessous télécharge la version qu’il fixe et vérifie son SHA-256. Tant qu’une première version `core-v*` n’y est pas fixée, compilez-en une avec l’app intégrée, puis donnez son chemin au script. Exécutez `pnpm -C packages/protocol build && pnpm -C web build`, puis `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl` (ou choisissez `aarch64-unknown-linux-musl`), et copiez `target/<target>/release/afar-core` sur le serveur.
3. **Lancez le script** en tant que root depuis une copie du dépôt sur le serveur. Pour le pilote, utilisez l’adresse privée du serveur :

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   Sans `--bind`, le script utilise l’adresse privée de sortie du serveur. Avec `--bind 0.0.0.0`, le relais écoute sur toutes les adresses mais annonce toujours cette adresse privée. Le script installe le programme dans `/usr/local/bin`, crée un utilisateur système `afar-relay` sans connexion et écrit la clé une seule fois dans `/etc/afar-relay/relay.env` (créé sous `umask 077` en mode 0600, réservé à root). Il démarre ensuite `afar-relay.service` avec `--team`, les salons dans `/var/lib/afar-relay` (`StateDirectory`), `LimitNOFILE=65536`, sans capacités supplémentaires, avec un système de fichiers en lecture seule, son propre `/tmp` et un filtre d’appels système (note de 1,4, OK, avec `systemd-analyze security`). Il attend la réponse de `GET /v1/health`, puis affiche avec la clé les deux configurations prêtes à l’emploi : http en clair, ou Caddy avec https. Une nouvelle exécution conserve la clé et les salons. Elle ne modifie que ce qui diffère et ne redémarre le relais qu’en cas de changement.
4. **La clé** permet à un ordinateur de créer un salon. Les téléphones n’en ont jamais besoin. Pour la relire, lancez `sudo cat /etc/afar-relay/relay.env`. Pour la changer, supprimez cette ligne, relancez le script et communiquez la nouvelle clé à chaque ordinateur. Les salons existants continuent de fonctionner.
5. **Configurez chaque ordinateur une fois.** Dans le bloc `env` de `~/.claude/settings.json`, ajoutez `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`. Vous pouvez aussi utiliser `/afar relay`, choisir **Other**, saisir l’adresse puis la clé à la demande d’Afar. Pour un serveur, l’option `--relay http://10.0.0.5:8787 --relay-key <key>` convient aussi. Les téléphones sur le réseau du bureau ouvrent l’app à la même adresse. Pour les fonctions disponibles et les prérequis du http en clair sur une adresse privée, côté téléphone et côté mod, voir [private-network.md](private-network.md).
6. **Plus tard, passez à https sur un domaine.** Faites pointer `relay.example.com` vers le serveur, installez Caddy et exécutez `sudo ./scripts/afar-team-relay.sh --domain relay.example.com`. Le relais n’écoute plus que sur 127.0.0.1 et fait confiance à l’en-tête `X-Forwarded-For` de Caddy (`--trusted-proxy 127.0.0.1`). Les limites par adresse s’appliquent ainsi à chaque client individuellement. Ajoutez ceci dans `/etc/caddy/Caddyfile` :

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   Puis lancez `sudo systemctl reload caddy`. Transférez les ordinateurs avec `/afar relay use https://relay.example.com` (ou la nouvelle valeur de `AFAR_RELAY_URL`). Les téléphones suivent sans nouveau scan.
7. **Vérifiez le service.** `curl http://10.0.0.5:8787/v1/health` répond `ok` avec le nombre de salons et de connexions par rapport à leurs plafonds. `journalctl -u afar-relay` affiche les quelques lignes du journal. Un redémarrage avec `systemctl restart afar-relay` (mise à jour, redémarrage du serveur) enregistre le contenu de la mémoire, invite chaque socket à se reconnecter (code de fermeture 1012) et restaure tous les salons. Téléphones et ordinateurs se reconnectent en quelques secondes.

| Option | Variable d’environnement | Par défaut | Effet |
| --- | --- | --- | --- |
| `--team` | | Désactivé | Les ordinateurs distants doivent fournir la clé d’accès pour créer un salon. |
| `--bind <IP>` | | `127.0.0.1` | Avec `0.0.0.0` ou `::`, écoute sur toutes les adresses. |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, ou 2 000 en équipe | Répond `409 room-cap` en cas de dépassement. |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, ou 10 000 en équipe | Au démarrage, relève la limite de fichiers ouverts jusqu’au maximum autorisé (10 240 si macOS s’y oppose). Si les salons et les connexions ne tiennent toujours pas, réduit en priorité le nombre de salons pour conserver 256 connexions, avec un message. Sous 16 connexions, le relais s’arrête avec une erreur qui mentionne `ulimit -n` et `LimitNOFILE`. |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, ou 600 avec une clé | Par adresse source. 0 supprime la limite. |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | Aucune | Seul le `X-Forwarded-For` de ces pairs sert à identifier le client. |
| | `RELAY_ACCESS_KEY` | Aucune | Obligatoire au démarrage avec `--team`. |

**afar-core ou relais TypeScript.** Pour votre propre serveur, choisissez `afar-core relay serve --team`. Le délai entre l’émission du texte par Claude Code et sa réception sur un téléphone était de 145/267 ms (p50/p95) pour 50 ordinateurs avec 3 téléphones chacun, et de 148/271 ms pour 200 ordinateurs avec 3 téléphones chacun. La consommation allait de 0,1 à 0,34 cœur et de 12 à 29 Mo. Le relais TypeScript sous `workerd` (l’image Docker) utilise le même code que le relais partagé. Avec 50 ordinateurs et 3 téléphones par ordinateur, les mesures étaient de 221/1 082 ms, 0,64 cœur et 211 Mo. Il nécessite Docker ([architecture](../dev/architecture.md#many-computers-on-one-relay)). Choisissez le relais TypeScript pour Cloudflare (offre gratuite, sans serveur) ou si votre équipe exécute déjà ses services dans Docker.

### Configuration avec un agent IA

Vous pouvez confier toutes ces étapes à un agent en lui décrivant ce que vous voulez.

**Claude Code avec Afar installé.** Le mod fournit trois outils à Claude. `relay_status` indique le relais utilisé, la consommation du jour et la part de cet ordinateur. `relay_setup` lance la même configuration que le bouton du panneau. `relay_setup_here` configure le relais sur cet ordinateur sans serveur ([no-server.md](no-server.md#confier-la-configuration-à-un-agent-ia)). Chaque outil de configuration demande votre accord sur l’ordinateur avant tout changement. Collez l’une de ces instructions :

```text
Run Afar's relay on this computer with no server, using Tailscale Funnel, and move my phones to it.
```

```text
Set up my own Afar relay on my free Cloudflare account and move my phones to it.
```

```text
Is Afar's shared relay busy today? If it is, set up my own relay.
```

```text
I run an Afar relay on my server at https://relay.example.com. Move Afar and my phones to it.
```

**Depuis un clone sans les outils du mod.** Exécutez `pnpm install`, puis `pnpm deploy:own-relay --access-key` dans votre propre terminal. Wrangler peut ouvrir votre navigateur pour la connexion. La commande affiche une seule fois l’adresse du relais et sa clé. Saisissez-les dans la boîte de dialogue du relais dans Afar, ou définissez `AFAR_RELAY_URL` et `AFAR_RELAY_KEY` dans l’environnement privé de l’ordinateur et redémarrez Claude Code. Ne collez jamais la clé dans la conversation. Pour une mise à jour ultérieure, utilisez `pnpm deploy:own-relay --name=afar-relay-xxxxxx` avec le même nom de Worker pour conserver son secret.

Au prochain démarrage, Afar constate que `AFAR_RELAY_URL` indique un relais que les téléphones n’utilisent pas encore. Il affiche l’adresse sur l’ordinateur et demande s’il doit y transférer les téléphones. Le fichier `.claude/settings.json` suivi dans un projet peut également définir la variable. Aucun transfert n’a donc lieu sans cet accord. En attendant, ou si personne ne peut répondre (`claude -p`, un programme avec le SDK, l’hôte en arrière-plan), l’ordinateur reste sur le relais de ses téléphones et `/afar status` indique séparément le relais de la variable. Après votre accord, Afar vérifie avec `GET /v1/info` qu’il s’agit d’un relais Afar qui autorise l’app mobile, effectue le même transfert chiffré des téléphones associés, l’indique dans la transcription et mémorise le choix pour ne pas redemander. Un refus est conservé pour cette adresse. `/afar relay use <address>` permet de transférer les téléphones plus tard. Ce mécanisme n’intervient ni pour le relais partagé ni pour une adresse `http://` locale. Si le relais ne répond pas encore, Afar conserve le relais des téléphones, vous le signale et repose la question au prochain démarrage.

## Le relais partagé et l’app mobile (maintenance)

### 1. Se connecter à Cloudflare

```sh
pnpm --filter @afar/relay exec wrangler login
```

Une fenêtre de navigateur vous demande d’autoriser Wrangler à accéder au compte Cloudflare. Aucun moyen de paiement n’est nécessaire pour cette opération.

### 2. Déployer le relais

```sh
pnpm deploy:shared-relay
```

Cette commande équivaut à `pnpm deploy:relay` avec une part du quota journalier par ordinateur (`ROOM_DAILY_BUDGET=30000`, estimation dans [relay/README.md](../../relay/README.md#budget-and-storage)). Sur un relais à vous, cette limite est désactivée. Wrangler affiche l’adresse, par exemple `https://afar-relay.<account>.workers.dev`. Ouvrez-la dans un navigateur : une courte page confirme qu’il s’agit d’un relais Afar en état de marche.

### 3. Publier l’app mobile

Compilez et publiez l’app après chaque changement dans `web/`. La commande déploie `web/dist` sous forme de fichiers statiques avec `web/wrangler.toml`. Cloudflare sert désormais les nouveaux sites statiques depuis Workers au lieu de Pages. Évitez de lancer `wrangler pages project create` depuis `relay/` : le relais serait déployé une seconde fois sous le nom de l’app. Utilisez :

```sh
pnpm deploy:web
```

Wrangler affiche l’adresse de l’app, `https://afar-app.<account>.workers.dev`. Quel que soit le chemin ouvert dans le navigateur, il reçoit `index.html` (`not_found_handling`). Ainsi, `/settings` et les liens de session fonctionnent après rechargement. La compilation inclut `_headers` avec la politique de sécurité du contenu. Les téléphones peuvent donc utiliser l’adresse telle quelle.

**L’origine de l’app est permanente.** Chaque téléphone y conserve ses clés. Changer ensuite l’adresse de l’app oblige à associer de nouveau tous les téléphones. Si un domaine est prévu, rattachez-le au Worker `afar-app` avant la première association.

### 4. Autoriser l’app à joindre le relais

Le relais n’accepte les requêtes du navigateur que depuis les origines d’app autorisées. Redéployez-le avec l’adresse de l’app :

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

Pour conserver cette valeur, ajoutez-la à `[vars]` dans `relay/wrangler.toml` et enregistrez le changement dans un commit.

### 5. Configurer les adresses dans le plugin

Pour essayer les composants déployés avant d’intégrer leurs adresses au plugin, démarrez Claude Code avec les deux adresses :

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

Dans Windows PowerShell, définissez-les d’abord avec `$env:AFAR_RELAY_URL = "..."` et `$env:AFAR_APP_ORIGIN = "..."`. Ensuite, `/afar` affiche un QR code qui ouvre l’app déployée.

Une fois leur fonctionnement vérifié, ajoutez les deux adresses à `PUBLIC` dans `plugin/src/config.ts`. Le plugin installé les utilisera sans configuration.

## Publier l’image du relais

Le workflow **Release the relay image** ([release-relay.yml](../../.github/workflows/release-relay.yml)) publie depuis un tag l’image utilisée par `/afar relay` et par la procédure ci-dessus :

1. Définissez `version` dans `relay/package.json` (le relais indique la version dans `/v1/info`), créez un commit et poussez `main`.
2. Lancez `git tag relay-v0.1.0` puis `git push origin relay-v0.1.0`. Le workflow refuse un tag dont la version diffère de `relay/package.json`.
3. Il construit l’image sur un runner x86-64 et un runner ARM, vérifie que chacune répond sur `/v1/info` et publie `ghcr.io/nk-batman21/afar-relay:0.1.0` et `:latest` pour les deux architectures.
4. La première fois seulement : dans GitHub, ouvrez les paramètres du paquet et rendez-le public. Sinon, `docker run` ne pourra pas le télécharger sans connexion.

## Publier afar-core

L’utilitaire de Chrome est distribué dans une release GitHub que le mod télécharge et vérifie ([chrome-link.md](../dev/chrome-link.md#distribution)).

1. Donnez à `version` dans `core/Cargo.toml` la nouvelle version, créez un commit et poussez `main`.
2. Créez un tag sur ce commit et poussez-le. Le workflow refuse un tag dont la version diffère de `core/Cargo.toml` :

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. Dans l’onglet **Actions** du dépôt, attendez la fin de **Release afar-core**. Il publie la release `core-v0.2.0` avec six fichiers `afar-core-<target>` et le fichier `SHA256SUMS`.
4. Fixez cette version dans le mod et recompilez :

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. Incluez `plugin/src/browser/core-release.ts` et `plugin/hooks/register.js` dans le même commit. Dès lors, `/afar chrome connect` téléchargera cette version.
6. Fixez la même version dans `scripts/afar-team-relay.sh` : renseignez `PIN_VERSION`, `PIN_BASE_URL` (l’adresse de téléchargement de la release qui se termine par `/`) et les SHA-256 de `afar-core-x86_64-unknown-linux-musl` et `afar-core-aarch64-unknown-linux-musl` indiqués dans `SHA256SUMS`. Le script pourra désormais l’installer sans `--binary`.

Pour tester les compilations sans créer de release, lancez le workflow manuellement avec **Run workflow**. Il dépose les mêmes fichiers comme artefacts du workflow.

Une version de test s’installe de la même façon sur tous les systèmes, avec les utilitaires dans le plugin ([chrome-link.md](../dev/chrome-link.md#distribution)). Placez les fichiers `afar-core-<target>[.exe]` et `afar-net-<target>[.exe]` dans un dossier, puis depuis `plugin/` exécutez `node scripts/pin-bundle.mjs <that folder>` et `node scripts/build.mjs`. Copiez les mêmes fichiers dans `bin/` du plugin empaqueté. Pour le tester, lancez `claude plugin marketplace add <folder>/afar` et `claude plugin install afar@afar`. Ne commitez pas cette référence de test : `pin-core.mjs` la remplacera par celle de la release.

## Facultatif : TURN pour les téléphones sans liaison directe

Cette étape ne sera nécessaire qu’à la sortie de la liaison directe. Le README du relais liste les variables et les secrets TURN ([relay/README.md](../../relay/README.md#cloudflare-setup)). Cloudflare peut demander un moyen de paiement avant d’activer TURN. Le relais surveille sa consommation et cesse de délivrer des identifiants bien avant les 1 000 Go gratuits par mois.
