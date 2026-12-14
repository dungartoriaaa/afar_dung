# Sans serveur : le relais sur votre ordinateur

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · [简体中文](../zh-CN/no-server.md) · [日本語](../ja/no-server.md) · [한국어](../ko/no-server.md) · [Español](../es/no-server.md) · [Português (Brasil)](../pt-BR/no-server.md) · [Deutsch](../de/no-server.md) · **Français**</sub>

La solution la plus durable consiste à utiliser votre ordinateur comme relais. Vous n’avez besoin ni d’un serveur Afar, ni d’un compte Cloudflare, ni d’un serveur à vous. Il suffit d’un compte Tailscale gratuit et de Tailscale sur l’ordinateur. Rien à installer sur le téléphone. Prévoyez quelques minutes pour la configuration initiale. Le relais démarrera ensuite à chaque ouverture de session.

En arrière-plan, `afar-core relay serve` écoute sur `127.0.0.1:8788` et propose la même API que le relais partagé d’Afar ([core/README.md](../../core/README.md#home-relay)). [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) lui attribue une adresse publique fixe, `https://<machine>.<tailnet>.ts.net`, et un certificat valide. L’app mobile peut ainsi y accéder de n’importe où, comme à tout site https. Afar y transfère vos téléphones associés sans avoir à rescanner de code. Comme avec tout relais, les messages restent chiffrés de bout en bout. C’est aussi la solution la plus rapide sans le socket de l’utilitaire : Afar interroge son relais sur `127.0.0.1` et y envoie ses messages. Le relais garde la requête ouverte jusqu’à l’arrivée d’un message du téléphone. Aucun délai de scrutation ni aller-retour par Funnel.

Prérequis :

- Un [compte Tailscale gratuit](https://login.tailscale.com/start) et Tailscale sur cet ordinateur uniquement. Le téléphone n’a besoin ni de l’app Tailscale ni d’un VPN.
- Un ordinateur allumé qui reste éveillé, comme pour toutes les options : c’est lui qui exécute vos sessions.
- Claude Code avec Afar ([premiers pas](getting-started.md#1-installer-afar)).

Vous n’avez pas l’app Tailscale ? Afar peut publier le relais avec son nœud Tailscale intégré. Connectez-vous une fois dans votre navigateur, sans rien installer. Le choix **On this computer, no server** utilise ce nœud si l’app est absente. Voir [no-server-embedded.md](../dev/no-server-embedded.md).

## Configuration manuelle

### 1. Installer Tailscale en une commande

| Système | Commande | Connexion |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e` ([Tailscale sous Windows](https://tailscale.com/kb/1022/install-windows)) | Cliquez sur l’icône Tailscale dans la barre des tâches, choisissez **Log in** et connectez-vous dans le navigateur. |
| macOS | `brew install tailscale && sudo brew services start tailscale` ([installation avec Homebrew](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | Lancez `sudo tailscale up --operator=$USER` et connectez-vous dans le navigateur qui s’ouvre. |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh` ([Tailscale sous Linux](https://tailscale.com/kb/1031/install-linux)) | Lancez `sudo tailscale up --operator=$USER` et connectez-vous dans le navigateur qui s’ouvre. |

Sur Mac, le [tableau des variantes de Tailscale](https://tailscale.com/kb/1065/macos-variants) ne mentionne Funnel que pour la version libre de `tailscaled` installée par Homebrew. Ni l’app de l’App Store ni la version autonome n’y figurent pour Funnel. Tailscale précise que la variante Homebrew est moins testée. Si Funnel fonctionne déjà avec votre app Tailscale, Afar l’utilise telle quelle. L’option `--operator=$USER` permet à votre utilisateur de publier un port sans `sudo` ([référence de la CLI](https://tailscale.com/kb/1080/cli)).

### 2. Laisser Afar terminer la configuration

Dans Claude Code, tapez `/afar relay` et choisissez **On this computer, no server (Tailscale Funnel)**. Vous pouvez aussi appuyer sur **Make it unlimited** à la ligne **Relay** du panneau `/afar` (**Change** si vous utilisez déjà votre propre relais), ou demander à Claude de lancer le relais Afar sur cet ordinateur. Aucun téléphone associé ? À la première ouverture de `/afar`, Afar demande comment le téléphone doit joindre l’ordinateur avant d’afficher le QR code. Sélectionnez la même option. Elle est recommandée lorsqu’elle est disponible, et ce choix vaut confirmation. Si vous passez par `/afar relay`, confirmez une fois. Afar procède ainsi :

1. Il vérifie que Tailscale est connecté et lit l’adresse de l’ordinateur. Si Tailscale manque, est déconnecté ou arrêté, Afar indique la marche à suivre : l’installer, se connecter au compte ou rétablir la connexion depuis l’icône Tailscale. Il reprend tout seul une fois la connexion établie.
2. Il copie son utilitaire dans un dossier privé, y démarre le relais et programme son lancement à chaque ouverture de session. Sous Windows, une tâche planifiée indépendante de Claude Desktop continue de tourner même après la fermeture de Claude Code. Sous macOS, Afar utilise un LaunchAgent. Sous Linux, il crée un service utilisateur systemd avec persistance (*lingering*), qui démarre aussi à l’amorçage avant toute connexion.
3. Il exécute `tailscale funnel --bg 8788`. Ce réglage est conservé après redémarrage.
4. Il attend que l’adresse publique réponde et y transfère vos téléphones. Chacun bascule à la prochaine ouverture d’Afar.

### 3. Autoriser Funnel une fois

La première fois, Tailscale peut fournir un lien d’activation de Funnel pour votre tailnet. Afar vous le montre. Ouvrez-le et donnez votre accord. C’est la seule intervention dans la console d’administration de Tailscale, et elle active aussi les certificats HTTPS du tailnet. Afar vérifie toutes les quelques secondes si Funnel est actif, puis reprend automatiquement. Un nouveau certificat peut demander une minute.

Vous avez choisi cette option à la première ouverture de `/afar` ? Le QR code apparaît dès que le relais répond. Si vous avez configuré le relais avec `/afar relay` avant l’association, tapez `/afar` et scannez le QR code. Dans les deux cas, le téléphone s’associe directement sur votre relais.

## Confier la configuration à un agent IA

Collez ces instructions dans Claude Code ou dans tout agent disposant d’un shell, comme Codex ou Cursor. Elles précisent les étapes qui nécessitent votre intervention.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

Vous devrez vous connecter à Tailscale, autoriser Funnel une fois, confirmer la demande d’Afar et scanner le QR code si aucun téléphone n’est encore associé.

## Mises à jour

Le service exécute depuis le dossier du relais une copie de `afar-core` et, avec le nœud intégré, de `afar-net`. Un nouveau téléchargement ne perturbe donc pas le programme en cours. Après une mise à jour d’Afar, la première session Claude Code à démarrer compare chaque copie au programme utilisé par Afar : la version fixée ou celle indiquée par `AFAR_CORE_BIN` ou `AFAR_NET_BIN`. En cas de différence, elle remplace la copie, redémarre le service et conserve les salons dans `data`. La transcription affiche **Updated the relay on this computer to afar-core &lt;version&gt;.** La ligne **Relay update** de `/afar doctor` indique la dernière mise à jour. L’opération se déroule en arrière-plan sans bloquer le tour d’une session. Un rechargement à chaud d’Afar ne déclenche aucune mise à jour.

- **Une session à la fois.** Si plusieurs sessions démarrent ensemble, une seule se charge de la mise à jour. Elle réserve l’opération dans le stockage d’Afar et renouvelle cette réservation tant qu’elle attend. Si elle s’arrête en cours de route, une autre session prend le relais cinq minutes plus tard.
- **Un essai par programme.** Si une copie ne peut pas être remplacée, l’ancienne redémarre. Afar réessaiera lorsque le programme changera, à la prochaine mise à jour ou après une recompilation à l’emplacement indiqué par `AFAR_CORE_BIN`. Pour relancer la configuration sans attendre, utilisez `/afar relay`.
- **Au bon moment.** Le redémarrage n’interrompt rien sur l’ordinateur. Les téléphones où l’app est ouverte se reconnectent en quelques secondes. Afar attend qu’aucune session ne soit dans son tour principal (diffusion vers les téléphones) et qu’aucune décision ni question ne soit en attente. Les agents et commandes en arrière-plan ne retardent rien. Après 30 minutes, il suffit qu’aucune décision ni question ne soit en attente. Les téléphones où l’app est ouverte affichent « Afar met à jour le relais sur votre ordinateur ; retour dans quelques secondes ». Afar arrête alors le relais, copie le nouveau programme et le démarre. Sous Windows, il peut devoir réessayer quelques secondes, le temps que l’ancien programme libère son fichier. Si la session se termine avant, une autre s’en chargera.
- **Tout de suite depuis l’ordinateur.** La ligne **Relay update** de `/afar doctor` indique si une mise à jour attend. Tapez `/afar relay update` sur cet ordinateur pour la lancer immédiatement, toujours depuis une seule session. Un échec antérieur n’empêche pas ce nouvel essai. Ni le téléphone, ni un plugin, ni Claude ne peuvent exécuter cette commande. Lancez-la une fois après la mise à jour qui a relevé la priorité du relais (supérieure à la normale sous Windows, agent de lancement standard sous macOS) pour appliquer cette priorité au redémarrage ([mises à jour](updating.md#après-cette-mise-à-jour-redémarrer-le-relais-local)).
- **Vérification après redémarrage.** Afar interroge le relais sur son port local et à son adresse publique. S’il répond dans la minute environ, une ligne le confirme. Sinon, Afar indique que les téléphones tentent de se reconnecter, puis ajoute une ligne quand ils y parviennent. Après quatre minutes d’indisponibilité, il précise le problème et la solution, également dans `/afar doctor`.
- **Programmes non vérifiés par Afar.** Un programme indiqué par `AFAR_CORE_BIN` ou `AFAR_NET_BIN` peut s’exécuter sans confirmation uniquement depuis le chemin accepté à la configuration. Le recompiler au même emplacement ne demande pas de nouvel accord, car modifier ce fichier exige déjà l’accès au compte. L’empreinte SHA-256 de chaque copie est conservée à titre indicatif. Tout nouveau chemin demande une confirmation unique sur l’ordinateur. Le téléphone peut afficher la question, mais seul l’ordinateur peut y répondre. En cas de refus, ou dans l’hôte keep-on en arrière-plan où personne ne peut répondre, le relais conserve sa copie et `/afar doctor` explique pourquoi.
- **Uniquement le service d’Afar.** Il faut qu’Afar ait configuré ce relais sur cet ordinateur et que les fichiers du service soient toujours à leur emplacement d’origine. L’opération ne touche jamais à un relais Docker.

## Votre domaine : charger l’app depuis votre ordinateur

Quand le relais tourne sur cet ordinateur, l’app mobile se charge aussi depuis votre adresse. Le QR code ouvre `https://<machine>.<tailnet>.ts.net/`, servi par le même utilitaire que le relais. Vous ne dépendez plus de l’app hébergée par Afar. Il n’y a rien à activer.

1. Configurez le relais comme indiqué plus haut, s’il ne tourne pas déjà.
2. Tapez `/afar` et choisissez **New code** si un QR code est déjà affiché. Dessous, le panneau indique **The app now loads from your own address:** `<machine>.<tailnet>.ts.net`.
3. Scannez le code avec l’appareil photo du téléphone et associez-le comme d’habitude. Sur iPhone, pour recevoir les notifications, ajoutez Afar à l’écran d’accueil depuis cette adresse avec **Partager**, puis **Sur l’écran d’accueil**.

Les téléphones déjà associés depuis l’app hébergée par Afar ont changé de relais automatiquement et continuent de fonctionner. L’installation depuis votre adresse est facultative. Pour la faire, ouvrez l’adresse sur le téléphone, ajoutez l’app à l’écran d’accueil et associez-la avec un nouveau code. Supprimez ensuite l’ancienne entrée sous **Devices** dans `/afar`.

Dépannage :

- **Le QR code ouvre toujours `afar-app.afarhq.workers.dev`.** L’utilitaire qui exécute le relais date d’avant ce changement. Ouvrez une nouvelle session Claude Code : Afar met automatiquement à jour le relais local (voir « Mises à jour »). Vous pouvez aussi le reconfigurer avec `/afar relay`. Si `AFAR_APP_ORIGIN` est définie, cette variable est prioritaire.
- **La page s’ouvre mais indique que le relais est inaccessible.** Vérifiez que l’adresse répond de l’extérieur : `curl https://<machine>.<tailnet>.ts.net/v1/info` doit afficher `"app"`. Si Funnel est désactivé, `/afar relay` fournit son lien d’activation.
- **Page blanche ou avertissement de certificat juste après la configuration.** Un nouveau certificat Funnel peut demander une minute. Rechargez la page.
- **Vous changez ensuite de relais.** L’app installée depuis cette adresse continue de fonctionner tant que l’ordinateur la sert. Une fois le relais local désactivé, chaque téléphone utilise sa copie en cache, sans mises à jour, jusqu’à une nouvelle association depuis la nouvelle adresse.

## Limites

- **L’ordinateur doit rester allumé et éveillé.** Comme pour toute option, un ordinateur en veille ne peut ni exécuter les sessions ni répondre au téléphone. Les décisions restent en attente sur l’ordinateur jusqu’à son réveil.
- **Conditions de Funnel.** Tous les forfaits Tailscale comprennent Funnel, y compris le forfait Personal gratuit réservé à un usage non commercial ([tarifs](https://tailscale.com/pricing)). La bande passante est plafonnée et le plafond n’est pas configurable ([Funnel](https://tailscale.com/kb/1223/funnel)). Tailscale ne publie pas de chiffre. Le trafic d’Afar se limite à quelques Mo de texte chiffré par heure de suivi. Funnel fonctionne uniquement avec TLS, sur les ports 443, 8443 ou 10000.
- **Équipes.** L’offre gratuite de Tailscale est destinée à un usage personnel. Une équipe ou une entreprise doit choisir une offre payante ou utiliser un autre relais sur son propre compte Cloudflare ou sur un serveur ([deploy.md](deploy.md#votre-propre-relais)).
- **L’adresse est publique.** Avec le certificat de Funnel, `<machine>.<tailnet>.ts.net` figure dans les journaux publics de transparence des certificats ([HTTPS dans Tailscale](https://tailscale.com/kb/1153/enabling-https)). Le relais ne conserve que des données chiffrées et des empreintes de jetons. Seuls les programmes de cet ordinateur peuvent lire le secret du dossier de données et créer un salon. Une requête passant par Funnel ou une autre interface ne le peut pas. Même si quelqu’un découvre l’adresse, il ne peut rien y stocker.
- **Un relais par ordinateur.** Il dessert les téléphones de cet ordinateur. Chacun de vos autres ordinateurs exécute son propre relais.
- **Pas de TURN.** Le relais ne distribue aucun identifiant TURN. Tout transite par le relais, comme avec le relais partagé.

## Désactiver le relais

Tapez `/afar relay off` ou demandez à Claude de désactiver le relais Afar sur cet ordinateur (outil `net_setup` avec `way: "off"`, après confirmation). L’opération est refusée si vos téléphones utilisent encore le relais. Sinon, Afar arrête le relais et le nœud Tailscale intégré, supprime leur lancement à l’ouverture de session et retire uniquement la redirection Funnel qu’il a créée. Il demande ensuite s’il faut déconnecter le nœud intégré de Tailscale. Les salons restent dans `~/.claude/afar-relay/data` tant que vous ne supprimez pas ce dossier.

Passer à un autre relais (avec `/afar relay` puis **Go back to the shared relay**, avec `/afar relay reset` ou en choisissant un autre relais) désactive automatiquement l’ancien. Si aucun téléphone ne doit recevoir l’avis de transfert, l’arrêt est immédiat. Sinon, il a lieu dès que tous les téléphones ont ouvert Afar et basculé, au plus tard après 7 jours. Au-delà, tout téléphone resté fermé devra être associé à nouveau. `/afar relay off` n’attend pas.

Pour procéder manuellement après le transfert des téléphones, `dir` désigne le sous-dossier `afar-relay` du dossier de configuration de Claude Code, soit `~/.claude` sauf si la variable `CLAUDE_CONFIG_DIR` est définie.

**Windows (PowerShell).** Arrêter une tâche laisse tourner le programme qu’elle a lancé. Il faut donc arrêter aussi ces processus :

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** La commande `launchctl bootout` seule laisse en place le fichier du LaunchAgent. Le relais redémarrerait à la prochaine ouverture de session :

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux (unités utilisateur systemd) :**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

La configuration du relais a activé la persistance des services (`loginctl enable-linger`) si elle ne l’était pas déjà. Vos services restent ainsi actifs après déconnexion. Désactivez-la avec `loginctl disable-linger "$USER"`, sauf si vous l’utilisiez déjà ou si un autre service en a besoin, par exemple le service keep-on d’Afar (`afar-host.service`).

**Funnel avec l’app Tailscale.** `tailscale serve status` affiche la redirection d’Afar de `https://<machine>.<tailnet>.ts.net` vers `http://127.0.0.1:8788`. Supprimez uniquement celle-ci, qui correspond à la commande `tailscale funnel --bg 8788` exécutée par Afar :

```sh
tailscale funnel --https=443 off
```

Évitez `tailscale funnel reset` : cette commande efface aussi tous les autres réglages Serve et Funnel de cet ordinateur ([CLI](https://tailscale.com/kb/1311/tailscale-funnel)). Avec le nœud intégré, rien à supprimer : l’arrêt du nœud ferme son Funnel.

**Déconnecter le nœud intégré.** Cette étape est facultative. Si vous la suivez, la prochaine configuration demandera une nouvelle connexion. Après les étapes ci-dessus, lancez `afar-net logout --state <dir>/net` depuis le dossier du relais comme indiqué dans [no-server-embedded.md](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell). La commande refuse de s’exécuter si le nœud tourne encore.
