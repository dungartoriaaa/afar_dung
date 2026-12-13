# Sur un réseau d’entreprise sans nom de domaine

<sub>[English](../private-network.md) · [Tiếng Việt](../vi/private-network.md) · [简体中文](../zh-CN/private-network.md) · [日本語](../ja/private-network.md) · [한국어](../ko/private-network.md) · [Español](../es/private-network.md) · [Português (Brasil)](../pt-BR/private-network.md) · [Deutsch](../de/private-network.md) · **Français**</sub>

Une équipe peut héberger un relais Afar sur un serveur interne et y accéder à l’adresse `http://<private-ip>:<port>`, sans domaine ni certificat. Les serveurs de travail qui exécutent Claude Code se connectent à ce relais. Depuis le réseau du bureau ou le VPN, les ordinateurs portables et les téléphones ouvrent l’app hébergée par le relais. Les échanges entre les ordinateurs et les téléphones restent chiffrés de bout en bout. Cette configuration convient à un essai ou à un réseau fermé. Pour un usage quotidien, passez à HTTPS comme indiqué plus bas.

## Procédure

1. **Lancez le relais et l’app sur le serveur interne.** La commande `afar-core relay serve --team` démarre le relais avec son app mobile intégrée et la rend accessible à son adresse. Le relais d’équipe exige une clé d’accès pour que seuls vos serveurs de travail puissent créer des salons. Générez la clé une seule fois, puis utilisez-la pour démarrer le relais. Le relais écoute sur `127.0.0.1` sur ce serveur.

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   Remplacez `10.0.0.5:8080` par l’adresse que les utilisateurs saisiront. Seul le compte qui exécute le relais doit avoir accès en lecture au dossier de données.

2. **Publiez le relais sur l’adresse privée en HTTP.** Vous pouvez utiliser tout proxy inverse qui transmet l’en-tête `Host` et prend en charge WebSocket. Avec Caddy, le préfixe `http://` désactive le passage automatique à HTTPS.

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   Depuis un portable connecté au réseau, vérifiez que `curl http://10.0.0.5:8080/v1/info` renvoie `"afar":1` et un champ `"app"`. Sans le champ `"app"`, le relais n’a pas d’app à servir et cette configuration HTTP ne peut pas fonctionner (voir le tableau plus bas).

3. **Communiquez la clé d’accès une fois à chaque serveur de travail**, avec l’adresse indiquée à l’étape suivante (voir la section sur la [clé d’accès du relais d’équipe](deploy.md#réserver-le-relais-à-votre-équipe-avec-une-clé-daccès)). Les téléphones n’ont pas besoin de cette clé.

4. **Configurez chaque serveur de travail pour qu’il utilise le relais.** Trois méthodes sont possibles :
   - Dans le bloc `env` de `~/.claude/settings.json`, ajoutez `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`.
   - Tapez `/afar relay`, choisissez **Other** et saisissez `http://10.0.0.5:8080`.
   - Demandez à Claude d’utiliser le relais à cette adresse. L’outil `relay_setup` demande confirmation avant toute modification.

   Les commandes `/afar status` et `/afar relay` indiquent alors **Plain http on a private network**.

5. **Associez chaque téléphone ou portable.** La commande `/afar` affiche un QR code et un lien vers `http://10.0.0.5:8080/#...`, l’adresse de l’app sur le relais. L’app hébergée en HTTPS par Afar ne peut pas être utilisée ici, car les navigateurs empêchent une page HTTPS de joindre un relais en HTTP. Sur un téléphone, scannez le QR code avec **l’appareil photo du téléphone**. Le bouton de scan dans Afar nécessite HTTPS. Sur un portable, ouvrez le lien ou rendez-vous sur `http://10.0.0.5:8080`, choisissez **Associer avec un lien** et collez-le. Saisissez ensuite sur l’ordinateur le code à six chiffres affiché par le téléphone.

6. **À la première ouverture**, l’app vous signale une fois qu’elle utilise HTTP. Un petit indicateur avec l’adresse reste visible dans **Paramètres**.

## Adresses autorisées

Afar accepte HTTP uniquement pour les hôtes ci-dessous et exige HTTPS pour tous les autres. Le mod (`relayBase`), le lien d’association (`packages/protocol/src/ticket.ts`), `relay.move` et l’app appliquent la règle définie dans `packages/protocol/src/private-http.ts`. La fonction `relay_address` de `scripts/afar-server.sh --relay` utilise la même liste et la même syntaxe. Toute modification doit se faire aux deux endroits.

| Type d’hôte | Valeurs autorisées |
|---|---|
| Boucle locale | `127.0.0.0/8`, `[::1]` et les noms `localhost` et `*.localhost` (voir ci-dessous) |
| Plages IPv4 privées | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` |
| IPv6 | Adresses locales uniques `fc00::/7` et adresses locales au lien `fe80::/10` |
| Noms | Une seule étiquette sans point (par exemple `relay`), ou un nom se terminant par `.local`, `.lan`, `.internal`, `.intranet`, `.corp`, `.home.arpa` ou `.localhost` |

Afar lit l’adresse telle que vous l’écrivez, avant toute réécriture par le navigateur.

- **Schéma.** Pour HTTP, le préfixe doit être exactement `http://`, en minuscules. Le préfixe `https://` est toujours accepté.
- **Adresses des relais.** En HTTP, elles ne peuvent contenir ni `?`, ni `#`, ni `@`. Un lien d’association place son ticket après `#` : dans son cas, seul l’hôte est vérifié.
- **Port.** Il est facultatif. S’il est présent, il s’écrit avec `:` suivi de chiffres.
- **Hôte.** La comparaison se fait en minuscules.
- **IPv4.** Écrivez quatre nombres décimaux entre `0` et `255`, séparés par des points, sans zéro initial. Afar refuse `010.0.0.1` (octal), `0x0a.1` et `0x0a000001` (hexadécimal), `10.1` (forme abrégée) et `167772161` (entier unique), car le navigateur leur donne une autre forme.
- **IPv6.** Utilisez des crochets, des chiffres hexadécimaux et des deux-points. Le premier groupe doit être écrit en entier, comme dans `[fd12:3456::1]`, `[fc00::1]` et `[fe80::1]`. La forme exacte `[::1]` est également acceptée. Afar refuse `[fc0::1]`, `[::ffff:10.0.0.1]` et toute forme contenant un point.
- **Noms.** Utilisez des lettres, des chiffres, des points et des traits d’union. Le nom ne doit ni commencer ni finir par un point ou un trait d’union. Les étiquettes vides (`a..corp`) et le point final (`relay.corp.`) sont interdits. Afar refuse toute étiquette unique composée exclusivement de chiffres ou de `0x` suivi de chiffres hexadécimaux, car le navigateur l’interprète comme une adresse IPv4. Il accepte en revanche le nom `0xrelay`.

Tout autre nom (`relay.example.com`, `relay.corp.test`) et toute adresse IP publique nécessitent HTTPS.

## Fonctions disponibles en HTTP

| Disponible en HTTP | Nécessite HTTPS |
|---|---|
| Association par scan avec l’appareil photo ou par collage du lien, puis saisie du code à six chiffres | Scan depuis l’app (les navigateurs ne donnent pas accès à l’appareil photo sur une page HTTP) |
| Sessions, mises à jour en direct, messages, décisions et images | Notifications (ni service worker ni notifications push en HTTP) |
| Réglages, langues et thèmes | Ajout d’Afar à l’écran d’accueil comme application |
| Verrouillage de l’app par code PIN (le protocole calcule lui-même l’empreinte du code, ce qui prend quelques secondes sur un téléphone) | Verrouillage avec une clé d’accès (Face ID ou empreinte) |
| Liaison directe entre le téléphone et l’ordinateur si le réseau le permet | Ouverture de l’app hors ligne (en HTTP, elle est chargée depuis le relais à chaque visite) |

## Sécurité de la page

Les messages échangés, y compris vos demandes et les réponses de Claude, les titres et les images restent chiffrés de bout en bout. Comme en HTTPS, le relais et les personnes présentes sur le réseau ne voient que des données chiffrées. En revanche, HTTP ne protège pas la page elle-même. Quiconque peut modifier le trafic réseau, par exemple via un routeur compromis, un faux point d’accès Wi-Fi ou sur le trajet du VPN, pourrait servir une version modifiée de l’app qui lit vos saisies. Réservez HTTP aux essais sur un réseau de confiance et utilisez HTTPS au quotidien.

Seule l’app servie par un relais HTTP peut le joindre. Un téléphone associé depuis l’app HTTPS hébergée par Afar doit donc être associé à nouveau depuis l’adresse du relais. Le navigateur bloque en effet les connexions d’une page HTTPS vers HTTP. Un téléphone associé depuis l’app HTTP pourra ensuite passer à un relais HTTPS.

## Passer à HTTPS

Dans les deux cas suivants, les utilisateurs ouvrent la nouvelle adresse HTTPS et y associent chaque téléphone une fois. Le téléphone conserve ses clés pour l’adresse depuis laquelle il a été associé.

- **Caddy avec sa propre autorité de certification** (`tls internal`) fonctionne sans domaine. Exemple de Caddyfile sur le serveur interne :

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Redémarrez le relais avec `--allow-origin https://10.0.0.5:8443`. Installez ensuite le certificat racine de Caddy (`pki/authorities/local/root.crt` dans son dossier de données) sur chaque téléphone et portable. Sur iPhone, ouvrez le certificat, installez le profil et activez la confiance totale dans **Réglages**, **Général**, **Informations**, **Réglages de confiance des certificats**. Sur Android, ouvrez **Paramètres**, **Sécurité**, **Installer un certificat**, puis **Certificat CA**. Sur un portable, ajoutez le certificat aux autorités racines de confiance du système.
- **Un domaine interne avec un certificat valide**, par exemple `afar.corp.example.com`. Le certificat peut provenir de l’autorité de votre entreprise ou d’une autorité publique après validation par DNS. Configurez Caddy ou votre proxy inverse habituel pour transmettre les requêtes à `127.0.0.1:8787`. Redémarrez le relais avec `--allow-origin` réglé sur l’origine HTTPS correspondante.

Configurez ensuite les serveurs de travail avec l’adresse HTTPS (`AFAR_RELAY_URL` ou `/afar relay` et **Other**). Associez de nouveau chaque téléphone depuis cette adresse pour bénéficier des notifications, de l’installation de l’app et du verrouillage par clé d’accès.
