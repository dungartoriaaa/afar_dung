# Utiliser Claude Code sur un serveur depuis un navigateur

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · [简体中文](../zh-CN/server.md) · [日本語](../ja/server.md) · [한국어](../ko/server.md) · [Español](../es/server.md) · [Português (Brasil)](../pt-BR/server.md) · [Deutsch](../de/server.md) · **Français**</sub>

Chaque personne dispose de son propre serveur Linux. Elle s’y connecte à son compte Claude avec la procédure de connexion de Claude Code. Afar permet ensuite d’utiliser Claude Code sur ce serveur depuis un navigateur ou un téléphone, dans une interface comparable à celle de Claude Desktop. Le terminal ne sert qu’à la configuration initiale. Les sessions continuent de tourner sur le serveur, même une fois l’ordinateur portable refermé.

Utilisez votre propre compte Claude sur votre serveur. Ne partagez pas vos identifiants. Afar n’a jamais accès aux codes de connexion, jetons ou mots de passe de Claude. Il ne les conserve pas, ne les transmet pas et ne modifie pas Claude Code.

Claude Desktop permet aussi de joindre un serveur au moyen de ses environnements SSH. Avec Afar, un navigateur suffit, même sur un Chromebook, un portable sur lequel vous ne pouvez rien installer ou un téléphone. Vos sessions se poursuivent lorsque votre ordinateur se met en veille.

## Démarrage rapide avec SSH et tmux

Si vous utilisez déjà Claude Code sur un serveur en SSH, il vous suffit d’y installer le plugin. Lancez Claude Code dans `tmux` pour que la session reste ouverte après la fermeture de la fenêtre SSH :

```sh
tmux new -s afar
claude
```

Installez-y Afar ([premiers pas](getting-started.md)), saisissez `/afar` et scannez le QR code affiché dans le terminal. Vous pouvez aussi saisir `/afar pair link` et ouvrir le lien dans un navigateur. Fermez la fenêtre SSH : la session se poursuit et vous gardez la main depuis votre téléphone. Pour y revenir dans le terminal, exécutez `tmux attach -t afar`.

Si la personne utilise le serveur exclusivement depuis un navigateur et doit retrouver Claude Code après une déconnexion ou un redémarrage, suivez la procédure ci-dessous.

## Administrer le serveur

1. Créez un serveur sous Ubuntu 22.04, Ubuntu 24.04 ou Debian 12 et un compte utilisateur distinct de root pour la personne qui s’en servira. Avec 2 Go de mémoire, plusieurs sessions peuvent fonctionner en même temps.
2. Connectez-vous en SSH avec ce compte, ou exécutez `sudo -iu <their user>` depuis le vôtre. Lancez ensuite cette commande :

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   Cette adresse suit la branche `main`. Réservez-la aux essais. Dès qu’Afar publiera des versions, téléchargez le script depuis le tag de la version voulue et vérifiez sa somme de contrôle avant de l’exécuter. Vous utiliserez ainsi exactement le script publié. Les valeurs de `<tag>` et `<sha256>` figurent sur la page de la version :

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   Si votre équipe a son propre relais, ajoutez `--relay https://relay.example.com` ([plusieurs serveurs avec un seul relais](#plusieurs-serveurs-avec-un-seul-relais)).

   Vous pouvez relancer le script. Il vérifie chaque étape et ne répare que ce qui manque :
   1. Il installe `curl` et `tmux` avec apt s’ils manquent et demande au besoin votre mot de passe sudo.
   2. Il installe Claude Code avec l’installateur d’Anthropic (`https://claude.ai/install.sh`).
   3. Il installe le plugin Afar depuis sa place de marché (`nk-batman21/afar`). À la première connexion d’un navigateur, l’utilitaire local d’Afar est installé et sa version est vérifiée par rapport à celle que fixe le plugin.
   4. Il maintient Claude Code en arrière-plan pour Afar grâce au service utilisateur systemd `afar-host.service`, le même que crée `/afar keep-on`. Il active la persistance du service pour qu’il démarre dès le démarrage du serveur et reste actif après la déconnexion. Sans systemd, il le lance immédiatement et ajoute une ligne `@reboot` à la crontab du compte.
   5. Il vérifie que la personne est connectée à Claude Code. Au besoin, il lance `claude` pour qu’elle se connecte une fois avec son propre compte (voir plus bas).
   6. Il affiche un lien d’association à usage unique.
3. Envoyez le lien à la personne par message privé. Il fonctionne une seule fois et expire au bout de 10 minutes. S’il expire, exécutez `sh afar-server.sh pair-link` dans un terminal pour en obtenir un autre. Si la connexion SSH n’a pas de terminal (`ssh` sans `-t`), le script le signale et ne génère pas de lien. La commande `pair-link` refuse également de s’exécuter.

Pour installer plusieurs serveurs, lancez la même commande sur chacun, sous le compte de la personne concernée. Seule la connexion à Claude nécessite sa présence.

## Plusieurs serveurs avec un seul relais

Une équipe peut relier tous ses serveurs au même relais Afar sur son propre domaine ([héberger son relais](deploy.md#votre-propre-relais)), par exemple `https://relay.example.com`. Indiquez l’adresse au script :

```sh
sh afar-server.sh --relay https://relay.example.com
```

Vous pouvez aussi définir `AFAR_RELAY_URL` au lieu de passer l’option en ligne de commande. Un relais sur le réseau interne peut utiliser HTTP sans TLS, par exemple `--relay http://10.0.0.5:8787`. Les sessions et l’association restent chiffrées de bout en bout, mais la clé d’accès du relais circule en clair sur ce réseau. Réservez cette option aux réseaux de confiance.

Si le relais a une clé d’accès (`RELAY_ACCESS_KEY`, [configurer la clé d’accès](deploy.md#réserver-le-relais-à-votre-équipe-avec-une-clé-daccès)), fournissez-la aussi. Le Worker et `afar-core relay serve` ne vérifient la clé qu’à la création d’un salon (`POST /v1/rooms` avec `Authorization: Bearer <key>`). Dans ce cas, `/v1/info` indique `"keyRequired": true`. En l’absence de clé, la réponse est `relay-key-required`. Si la clé est incorrecte, la réponse est `relay-key-wrong`. Le relais limite le nombre de tentatives par heure pour une adresse qui envoie régulièrement des clés erronées. L’association, la connexion des téléphones et tous les appels suivants utilisent les jetons propres au salon. Les salons créés avant la mise en place de la clé continuent donc de fonctionner. La clé empêche les inconnus de commencer à utiliser le relais. Un ordinateur qui dispose déjà d’un salon garde son accès.

Enregistrez la clé dans un fichier que vous seul pouvez lire et passez `--relay-key-file <file>`, ou définissez d’abord `AFAR_RELAY_KEY=<key>` dans votre shell. L’option `--relay-key <key>` fonctionne aussi, mais d’autres utilisateurs du serveur peuvent lire la ligne de commande dans la liste des processus. Le script refuse les clés contenant un saut de ligne ou un autre caractère de contrôle. Il configure la clé uniquement dans l’environnement du service d’arrière-plan, au moyen d’un fichier d’unité que seul cet utilisateur peut lire. Sans systemd, il utilise `~/.claude/afar-host/host.env` avec les mêmes droits de lecture. La clé ne figure jamais dans la crontab. Le script ne l’affiche pas, ne la passe pas en ligne de commande et ne l’inclut pas dans les liens d’association. Les sessions que Claude Code ouvre en arrière-plan à la demande du navigateur démarrent sans cette clé dans leur environnement. L’outil Bash de Claude n’y a donc pas accès. Afar la conserve dans son propre espace de stockage, à côté du jeton du salon.

Le script vérifie que l’adresse utilise HTTPS. Il accepte également `http://` sans chiffrement lorsque la destination n’est joignable que sur un réseau privé : une adresse de bouclage, une IPv4 des plages 10/8, 172.16/12, 192.168/16, 100.64/10 ou 169.254/16, une IPv6 des plages fc00::/7 ou fe80::/10, un nom d’hôte sans point ou un nom se terminant par .local, .lan, .internal, .intranet, .corp, .home.arpa ou .localhost. Il vérifie aussi que `<relay>/v1/info` répond comme un relais Afar. En cas d’échec, il indique en une ligne le contrôle qui a échoué et s’arrête avant d’installer Claude Code ou de configurer le service.

Le serveur utilise ce relais dès le départ, sans demande de confirmation ni migration depuis le relais partagé. Si le relais héberge aussi l’app, le lien d’association ouvre l’app sur ce domaine. Une nouvelle exécution sans `--relay` conserve le relais et sa clé. La commande `/afar keep-on` réécrit le même service à partir de l’environnement de la session. Ne l’utilisez que dans une session ayant les mêmes valeurs de `AFAR_RELAY_URL` et `AFAR_RELAY_KEY`, ou relancez ce script ensuite.

Depuis votre ordinateur, vous pouvez traiter une liste de serveurs et de comptes utilisateurs :

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

La clé transite par l’entrée chiffrée de SSH jusqu’à un fichier que seul l’utilisateur concerné peut lire. Elle n’apparaît dans la ligne de commande d’aucune des deux machines.

Chaque exécution se termine par l’affichage du lien d’association du serveur, à envoyer à la personne concernée. Sans terminal (`ssh` sans `-t`), le script indique comment se connecter, sans lancer la connexion ni générer de lien. La personne peut se connecter plus tard avec `claude`, puis exécuter `sh afar-server.sh pair-link` dans un terminal pour obtenir un nouveau lien.

## Relais au bureau et Tailscale à l’extérieur

Un serveur peut être joignable par deux chemins à la fois. Au bureau, les appareils utilisent l’adresse privée du relais de l’entreprise. À l’extérieur, on accède au même serveur par Tailscale Funnel à l’adresse `https://<name>.<tailnet>.ts.net`, sans VPN. Vous pouvez le publier avec un ou plusieurs comptes Tailscale. Chaque compte constitue une identité avec sa propre adresse. Tous ces chemins donnent accès aux mêmes sessions. Si un appareil connaît plusieurs chemins et que l’un d’eux cesse de répondre, il emprunte le suivant en quelques secondes ([chemins vers le relais](../dev/relay-paths.md)).

1. Enregistrez la clé d’accès du relais de l’entreprise dans un fichier que vous seul pouvez lire. Dans un terminal (`ssh -t`), lancez le script en indiquant le relais et une option `--tailscale` par compte :

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. Le script affiche une page de connexion Tailscale par identité. Ouvrez vous-même chaque page et connectez-vous au compte correspondant. Un compte gratuit suffit. La première personne qui ouvre la page devient propriétaire du nœud. Ne transmettez donc ces pages à personne. Si Tailscale vous le demande, activez HTTPS et Funnel avec le bouton proposé. Afar poursuit la configuration et chaque adresse devient accessible depuis tous les appareils associés.
3. Vous pouvez consulter l’état de chaque identité et afficher à nouveau sa page de connexion :

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. Créez un lien d’association par appareil :

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   Un appareil associé par un chemin reçoit aussi les autres chemins. Un portable du bureau continue ainsi de fonctionner à la maison.
5. Pour ajouter un relais par la suite sans ouvrir de session, utilisez `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`. Pour supprimer un chemin ou consulter la liste, utilisez `path remove <address>` ou `path list`. Dans une session, exécutez `/afar relay add <address>` ou choisissez **Add a path** sur la ligne **Relay** du panneau.

Vous pouvez relancer le script sans modifier ce qui fonctionne déjà. Les noms peuvent contenir des lettres minuscules, des chiffres et des traits d’union. Ils sont publics : ils figurent dans l’adresse et les journaux publics de certificats. N’utilisez ni le nom d’une personne ni celui du serveur. Chaque identité a son propre service utilisateur systemd : `afar-net.service` pour la première et `afar-net-<name>.service` pour les suivantes. Toutes publient le même relais sur le port de bouclage du serveur. La commande `/afar doctor` affiche leurs adresses et la date d’expiration de leurs clés.

## Installer à partir du code source

Si le serveur ne peut pas accéder à GitHub ou si vous voulez utiliser votre propre compilation, préparez ces fichiers une fois, puis copiez-les sur vos serveurs :

- `afar-src.tar.gz` : créez l’archive des sources avec `git archive --format=tar.gz -o afar-src.tar.gz HEAD`. Elle contient déjà la version compilée de `plugin/hooks/register.js`.
- `afar-core` pour Linux, avec l’app du téléphone et l’extension : exécutez `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build`, puis `cargo build --release -p afar-core --target x86_64-unknown-linux-musl`, ou utilisez `cargo zigbuild` comme pour la version publiée.
- `afar-net` pour Linux : depuis `net/`, exécutez `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .`.

Sur chaque serveur, utilisez le compte de la personne qui s’en servira. Conservez les fichiers dans un dossier de ce compte où personne d’autre ne peut écrire. Lancez le script depuis les sources extraites :

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>` (ou `AFAR_SERVER_MARKETPLACE`) installe le plugin depuis un dossier qui contient `.claude-plugin/marketplace.json`. Claude Code lit le plugin directement dans ce dossier : laissez-le en place. Pour le mettre à jour, extrayez une archive plus récente par-dessus l’ancienne ou dans un nouveau dossier, puis relancez le script avec ce dossier. Vous pouvez également indiquer `owner/repo` si le serveur peut accéder au dépôt.
- `--core-bin <path>` et `--net-bin <path>` (ou `AFAR_CORE_BIN` et `AFAR_NET_BIN`) indiquent à Claude Code en arrière-plan les chemins absolus de l’utilitaire d’Afar et du nœud Tailscale. Le script refuse un programme que ce compte ne peut pas exécuter ou que d’autres pourraient modifier ou remplacer. Aucun des deux programmes ne dispose d’une référence fixe permettant de le vérifier. Sur un ordinateur avec écran, Afar attend donc que la personne sélectionne **Use it** dans le panneau Afar avant d’exécuter l’utilitaire désigné par `AFAR_CORE_BIN`. Un serveur n’a pas de panneau. Passer `--core-bin` dans la ligne de commande du script vaut confirmation. Par l’intermédiaire du dossier privé de Claude Code (`~/.claude/afar-host/links`, comme pour `pair-link`), le script demande au processus d’arrière-plan d’enregistrer cet accord. Le processus ne l’enregistre que pour le chemin indiqué par son propre service. Le script le redémarre ensuite une fois pour que l’utilitaire soit utilisé immédiatement. Un chemin qui provient uniquement de l’environnement est inscrit dans le service, mais cela n’autorise pas son exécution. Les identités créées avec `--tailscale` et le relais qu’elles publient sur le serveur utilisent les programmes ainsi désignés.
- Sans ces options, le script conserve les chemins déjà indiqués dans le service. La commande `/afar keep-on` réécrit le service à partir de l’environnement de la session et supprime ces chemins. Sur un serveur de ce type, relancez plutôt le script.

## Utiliser le serveur

1. **Connectez-vous une fois.** Si le script vous le demande, exécutez `claude` sur le serveur. La personne qui l’administre peut vous ouvrir la session SSH. Suivez les premiers écrans, connectez-vous avec votre propre compte Claude, puis saisissez `/exit`. La connexion se fait directement dans Claude Code, sans intervention d’Afar. Pour vous reconnecter par la suite, utilisez `claude auth login`.
2. **Ouvrez le lien** dans le navigateur que vous comptez utiliser (Chrome, Edge, Safari ou Firefox). Vérifiez le nom du serveur et la clé affichée par le script. Donnez un nom à votre navigateur, puis sélectionnez **Associer ce navigateur**.
3. **Démarrez une session.** Sélectionnez **Nouvelle session**, choisissez ou créez un dossier de projet, puis écrivez votre message. Lorsque Claude Code demande l’autorisation d’exécuter une commande ou de modifier un fichier, la question s’affiche dans le navigateur. Vous pouvez refermer votre portable à tout moment : les sessions continuent sur le serveur. Reprenez-les depuis n’importe quel navigateur ou téléphone associé.

Pour utiliser également votre téléphone, demandez un autre lien et ouvrez-le sur le téléphone. Chaque lien associe un seul navigateur ou téléphone.

## Retirer un navigateur

Dans l’app du navigateur, ouvrez les **Paramètres**. Sous **Appareils associés à *nom du serveur***, retirez le navigateur que vous n’utilisez plus. Un navigateur associé par lien porte la mention **Associé par lien**. La commande `/afar` sur le serveur donne la même information. La personne qui administre le serveur peut aussi y lancer `claude`, saisir `/afar` et ouvrir **Devices**.

## Comment le lien est protégé

- **Le lien est secret.** La première personne qui l’ouvre avant son expiration peut associer un navigateur et utiliser Claude Code sur le serveur. Envoyez-le uniquement en privé. Il n’est pas nécessaire de saisir un code sur le serveur.
- **Il ne sert qu’une fois.** Le relais accepte une seule prise de contact et le serveur met fin à l’association après le premier navigateur. À la deuxième ouverture, le lien est signalé comme déjà utilisé. Si la personne à qui il était destiné voit ce message, quelqu’un d’autre a eu le lien. Retirez le navigateur inconnu comme indiqué plus haut et demandez un nouveau lien.
- **Il expire rapidement.** Au bout de 10 minutes, il disparaît du relais et du serveur. Un relais antérieur à la prise en charge des liens accorde 5 minutes. Le lien annonce alors 4 minutes.
- **Le nombre de demandes est limité.** Un serveur peut avoir au plus deux liens ouverts en même temps. Le relais accepte jusqu’à trois tickets d’association de tout type par serveur. Il limite aussi les tentatives par adresse.
- **Ouvrir la page ne suffit pas pour associer un navigateur.** L’aperçu d’un lien dans une messagerie ou un outil de sécurité qui charge la page n’envoie pas de demande d’association. Le navigateur affiche d’abord le nom du serveur, la clé et le relais. L’association commence quand la personne appuie sur le bouton. Le secret reste dans la partie `#` du lien, que les navigateurs ne transmettent jamais à un serveur.
- **Seul le compte de la personne peut demander un lien, depuis un terminal.** La commande `pair-link` écrit la demande dans un dossier que seul cet utilisateur peut ouvrir (`~/.claude/afar-host/links`, mode 700). Claude Code vérifie ce point en arrière-plan avant de répondre. La commande exige un terminal en entrée et en sortie. Un processus exécuté avec ce compte mais sans terminal, par exemple l’outil Bash de Claude, ne peut donc pas simplement la lancer.
- **Toute association par lien est signalée.** Un processus exécuté sous ce compte pourrait tout de même demander un lien à Claude Code en arrière-plan, par exemple après une injection de prompt dans une session. Chaque association par lien ajoute donc une ligne dans `~/.claude/afar-host/paired-by-link.log` sur le serveur et laisse un avis dans la session qui a généré le lien (`/afar pair link`). Tous les navigateurs et téléphones déjà associés affichent « Un nouvel appareil a été associé par lien : *nom de l’appareil* » jusqu’à ce que vous fermiez le message. Si vous ne reconnaissez pas le nom, retirez l’appareil.
- Après l’association, tout est chiffré de bout en bout, comme pour un téléphone associé par QR code ([architecture](../dev/architecture.md#crypto-and-pairing)).

## Dépannage

| Ce que vous voyez | Marche à suivre |
| --- | --- |
| `Afar's background Claude Code did not answer` | Consultez `systemctl --user status afar-host` et `journalctl --user -u afar-host -n 50`. Relancez `sh afar-server.sh` pour réparer l’installation. |
| Le navigateur indique que le lien a expiré ou a déjà servi | Demandez-en un nouveau avec `sh afar-server.sh pair-link`. Si vous n’avez pas utilisé le précédent, retirez le navigateur inconnu. |
| Le navigateur indique que la clé ne correspond pas | Le lien a été modifié ou concerne un autre serveur. Annulez l’association et demandez un nouveau lien à la personne qui administre le serveur. |
| Le serveur apparaît hors ligne dans le navigateur | Le serveur est éteint ou Claude Code s’est arrêté en arrière-plan. Redémarrez le service avec `systemctl --user restart afar-host`. |
| Une nouvelle session ne démarre jamais | Le navigateur en indique la raison. Il faut peut-être vous connecter à Claude Code (exécutez `claude`, puis `/login`), répondre aux questions du premier lancement (exécutez `claude` et répondez) ou mettre à jour une version trop ancienne (`claude update`). |
| Après un redémarrage, rien ne répond tant que personne ne s’est connecté | Activez la persistance des services utilisateur avec `sudo loginctl enable-linger <user>`. |
| Les sessions se terminent au bout de 30 minutes d’inactivité | tmux manque et les sessions tournent sans terminal. Installez-le avec `sudo apt-get install tmux`. |
| `could not start afar-host.service` avec `sudo -iu` | Ce compte n’a pas encore de gestionnaire de services utilisateur. Exécutez `sudo loginctl enable-linger <user>`, puis relancez le script. |

Pour désactiver le service, exécutez `/afar keep-off` dans une session Claude Code sur le serveur. La commande arrête le processus Claude Code d’arrière-plan et supprime son service. Les sessions déjà ouvertes depuis le navigateur continuent de tourner. Le service n’arrête que son propre processus (`KillMode=process`) : son redémarrage n’interrompt donc pas le travail en cours, et vous pouvez saisir keep-off depuis l’une de ces sessions. Elles restent actives dans tmux. Utilisez `tmux ls` pour les voir sous des noms du type `afar-...` et `tmux kill-session -t afar-...` pour en terminer une. Les sessions sans fenêtre se ferment au bout de 30 minutes d’inactivité. Une fois le service arrêté, téléphones et navigateurs ne peuvent plus y accéder.

Sur un serveur macOS, utilisez `/afar keep-on` dans une session Claude Code à la place du script. Le LaunchAgent démarre à l’ouverture de session, pas au démarrage de la machine. D’autres distributions Linux conviennent si `curl` et `tmux` sont déjà installés. Le script installe les paquets uniquement avec apt. Sans systemd, cron lance le service et `/afar keep-off` laisse l’entrée correspondante en place. Supprimez-la avec `crontab -e`.
