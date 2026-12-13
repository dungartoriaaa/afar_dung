# Relais auto-hébergé

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · [简体中文](../zh-CN/self-hosted-relay.md) · [日本語](../ja/self-hosted-relay.md) · [한국어](../ko/self-hosted-relay.md) · [Español](../es/self-hosted-relay.md) · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · [Deutsch](../de/self-hosted-relay.md) · **Français**</sub>

La commande `afar-core relay serve` lance le relais d’Afar sur votre serveur Linux. Un seul petit exécutable suffit, sans environnement d’exécution à installer ni Docker. Il conserve les salons dans un dossier et héberge l’app mobile à sa propre adresse. Un seul relais peut servir à toute une équipe.

Deux possibilités s’offrent à vous :

- **Le lancer à la main**, comme indiqué ci-dessous. Aucun accès root n’est nécessaire. Cette méthode convient pour un essai ou pour un seul utilisateur.
- **L’installer comme service systemd** avec `scripts/afar-team-relay.sh`. Le service s’exécute avec des droits restreints et démarre avec le serveur ([relais d’équipe sur votre serveur](deploy.md#relais-déquipe-sur-votre-serveur)).

Le relais et Claude Code peuvent s’exécuter sur deux machines différentes. Dans les exemples, remplacez l’adresse privée `10.0.0.5` et le domaine `relay.example.com` par les vôtres.

## 1. Télécharger afar-core

Sur le serveur, téléchargez l’exécutable Linux de la dernière version `core-v*` publiée sur GitHub et vérifiez son empreinte SHA-256.

```sh
mkdir -p ~/afar && cd ~/afar
VERSION=0.1.0   # the latest core-v* release
ARCH=x86_64     # or aarch64
BASE=https://github.com/nk-batman21/afar/releases/download/core-v$VERSION
curl -fLO $BASE/afar-core-$ARCH-unknown-linux-musl
curl -fLO $BASE/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
mv afar-core-$ARCH-unknown-linux-musl relay-core && chmod 755 relay-core
```

## 2. Créer une clé d’accès

Le mode équipe exige que `RELAY_ACCESS_KEY` soit définie au démarrage. Générez la clé une seule fois et conservez-la pour les redémarrages et les mises à jour. Chaque ordinateur la fournit pour créer un salon. Les téléphones utilisent leurs propres jetons de salon.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. Lancer le relais

Choisissez la configuration qui vous convient.

### A. Sur un réseau privé, en HTTP

Les téléphones doivent être sur le même réseau. En HTTP, les notifications et l’ajout de l’app à l’écran d’accueil sont indisponibles ([fonctions disponibles en HTTP](private-network.md)).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. Sur un domaine, en HTTPS avec Caddy

Le domaine doit pointer vers le serveur et les ports 80 et 443 doivent être ouverts. Le relais n’accepte que les connexions locales. Caddy se charge de HTTPS.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

Ajoutez le bloc suivant dans `/etc/caddy/Caddyfile`, puis exécutez `sudo systemctl reload caddy`.

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

Le deuxième `--allow-origin` permet aux téléphones qui ont ouvert l’app hébergée par Afar d’utiliser eux aussi votre relais.

## 4. Vérifier le relais

Sur le serveur, exécutez les commandes suivantes :

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

La réponse doit contenir `"afar":1` et `"keyRequired":true`. Le journal doit indiquer que le relais est prêt et peut accepter au moins quelques centaines de connexions. Depuis l’ordinateur qui exécute Claude Code, relancez la même commande `curl` avec l’adresse du relais. Vous devez aussi obtenir une réponse.

## 5. Connecter l’ordinateur

Sur votre ordinateur, tapez dans Claude Code :

```text
/afar relay use http://10.0.0.5:8788
```

Utilisez `https://relay.example.com` si vous avez choisi HTTPS. Afar vérifie que le relais répond, puis vous demande la clé d’accès. Collez le contenu de `relay.key`. Seul cet ordinateur conserve la clé que vous venez de saisir.

## 6. Associer un appareil

Tapez `/afar` et scannez le QR code, ou tapez `/afar pair link` et ouvrez le lien dans un navigateur. La commande `/afar doctor` confirme que vous utilisez ce relais.

## Dépannage

| Symptôme | Solution |
| --- | --- |
| `No Afar relay answers at ...` sans demande de clé | L’ordinateur ne peut pas joindre le relais. Refaites l’étape 4 depuis cet ordinateur. |
| `Connection refused` | Le relais est arrêté (le port n’apparaît pas dans `ss -ltn`) ou il écoute sur une autre adresse (voir `relay.log`). Reprenez l’étape 3. |
| `Connection timed out` | Un pare-feu bloque le port. Exemple d’ouverture : `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| La page d’association reste sur **Chargement…** et `relay.log` indique `connections capped at 0` | La limite de fichiers ouverts est trop basse. Arrêtez le relais, exécutez `ulimit -n $(ulimit -Hn)`, puis reprenez l’étape 3. |
| Le relais est indisponible après un redémarrage | Un relais lancé à la main ne redémarre pas tout seul. Relancez-le ou utilisez le [script systemd](deploy.md#relais-déquipe-sur-votre-serveur). |

## Arrêter et supprimer le relais

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

Choisissez ensuite un autre relais sur vos ordinateurs avec `/afar relay`.

## Options de la commande

Le [guide de déploiement](deploy.md#relais-déquipe-sur-votre-serveur) détaille toutes les options de `relay serve`, notamment `--max-rooms`, `--max-connections`, `--rooms-per-hour` et `--trusted-proxy`, ainsi que les variables d’environnement correspondantes.
