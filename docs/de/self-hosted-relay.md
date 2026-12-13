# Selbst gehostetes Relay

<sub>[English](../self-hosted-relay.md) · [Tiếng Việt](../vi/self-hosted-relay.md) · [简体中文](../zh-CN/self-hosted-relay.md) · [日本語](../ja/self-hosted-relay.md) · [한국어](../ko/self-hosted-relay.md) · [Español](../es/self-hosted-relay.md) · [Português (Brasil)](../pt-BR/self-hosted-relay.md) · **Deutsch** · [Français](../fr/self-hosted-relay.md)</sub>

Mit `afar-core relay serve` betreibst du Afars Relay auf deinem eigenen Linux-Server. Dafür genügt ein kleines Programm ohne zusätzliche Laufzeitumgebung oder Docker. Es speichert die Räume in einem Ordner und liefert die Handy-App unter seiner eigenen Adresse aus. Ein Relay reicht für ein ganzes Team.

Du kannst das Relay auf zwei Arten betreiben:

- **Von Hand**, wie unten beschrieben. Du brauchst keine Root-Rechte. Das eignet sich zum Ausprobieren oder für eine einzelne Person.
- **Als systemd-Dienst** mit `scripts/afar-team-relay.sh`. Das Skript installiert einen Dienst mit eingeschränkten Rechten, der beim Hochfahren startet ([Team-Relay auf dem eigenen Server](deploy.md#team-relay-auf-deinem-server)).

Claude Code und das Relay können auf verschiedenen Rechnern laufen. Ersetze in den Beispielen die private Serveradresse `10.0.0.5` und die Domain `relay.example.com` durch deine eigenen Werte.

## 1. afar-core herunterladen

Lade auf dem Server die Linux-Version aus dem neuesten GitHub-Release `core-v*` herunter und prüfe ihre SHA-256-Prüfsumme:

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

## 2. Zugangsschlüssel erzeugen

Der Team-Modus startet nur, wenn `RELAY_ACCESS_KEY` gesetzt ist. Erzeuge den Schlüssel einmal und bewahre ihn für Neustarts und Updates auf. Jeder Computer gibt ihn an, wenn er einen Raum anlegt. Handys verwenden ihre eigenen Raum-Tokens.

```sh
(umask 077; set -C; openssl rand -base64 32 > relay.key)
```

## 3. Relay starten

Wähle die Variante, die zu deinem Netzwerk passt.

### A. Über HTTP im privaten Netzwerk

Die Handys müssen im selben Netzwerk sein. Über HTTP stehen Benachrichtigungen und das Hinzufügen zum Home-Bildschirm nicht zur Verfügung ([Funktionsumfang über HTTP](private-network.md)).

```sh
ulimit -n $(ulimit -Hn)
IP=10.0.0.5 PORT=8788   # the server's private IP (hostname -I) and a free port
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind $IP --port $PORT --data ~/afar/relay-data \
  --allow-origin http://$IP:$PORT > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

### B. Über HTTPS mit eigener Domain und Caddy

Du brauchst eine Domain, die auf den Server verweist, und offene Ports 80 und 443. Das Relay lauscht nur lokal auf dem Server. Caddy übernimmt HTTPS.

```sh
ulimit -n $(ulimit -Hn)
RELAY_ACCESS_KEY=$(cat relay.key) nohup ./relay-core relay serve --team \
  --bind 127.0.0.1 --port 8788 --data ~/afar/relay-data \
  --allow-origin https://relay.example.com \
  --allow-origin https://afar-app.afarhq.workers.dev \
  --trusted-proxy 127.0.0.1 > relay.log 2>&1 < /dev/null &
echo $! > relay.pid
```

Füge Folgendes in `/etc/caddy/Caddyfile` ein und führe dann `sudo systemctl reload caddy` aus:

```
relay.example.com {
  reverse_proxy 127.0.0.1:8788
}
```

Das zweite `--allow-origin` erlaubt auch Handys, die Afars gehostete App geöffnet haben, dein Relay zu nutzen.

## 4. Erreichbarkeit prüfen

Führe auf dem Server diese Befehle aus:

```sh
tail -2 relay.log
curl -s http://$IP:$PORT/v1/info; echo     # or: curl -s https://relay.example.com/v1/info
```

Die Antwort sollte `"afar":1` und `"keyRequired":true` enthalten. Im Log sollte stehen, dass das Relay bereit ist und mindestens einige Hundert Verbindungen annehmen kann. Führe denselben `curl`-Aufruf zur Relay-Adresse anschließend auf dem Computer aus, auf dem Claude Code läuft. Auch von dort musst du eine Antwort bekommen.

## 5. Computer verbinden

Gib auf deinem Computer in Claude Code Folgendes ein:

```text
/afar relay use http://10.0.0.5:8788
```

Verwende bei Bedarf stattdessen `https://relay.example.com`. Afar prüft, ob das Relay antwortet, und fragt dann nach dem Zugangsschlüssel. Füge den Inhalt von `relay.key` ein. Der Schlüssel wird nur auf diesem Computer gespeichert.

## 6. Geräte koppeln

Gib `/afar` ein und scanne den QR-Code. Für einen Browser kannst du auch `/afar pair link` eingeben und den Link dort öffnen. Mit `/afar doctor` prüfst du, ob Afar das Relay nutzt.

## Fehlerbehebung

| Symptom | Lösung |
| --- | --- |
| `No Afar relay answers at ...` und keine Abfrage des Schlüssels | Der Computer erreicht das Relay nicht. Wiederhole Schritt 4 auf diesem Computer. |
| `Connection refused` | Das Relay läuft nicht (`ss -ltn` zeigt den Port nicht an) oder lauscht auf einer anderen Adresse (siehe `relay.log`). Wiederhole Schritt 3. |
| `Connection timed out` | Eine Firewall blockiert den Port. Beispiel für eine Freigabe: `sudo ufw allow from 10.0.0.0/24 to any port 8788 proto tcp`. |
| Die Kopplungsseite bleibt beim Laden hängen und in `relay.log` steht `connections capped at 0` | Das Limit für offene Dateien ist zu niedrig. Stoppe das Relay, führe `ulimit -n $(ulimit -Hn)` aus und wiederhole Schritt 3. |
| Nach einem Neustart ist das Relay nicht mehr erreichbar | Ein von Hand gestartetes Relay startet nicht automatisch neu. Starte es erneut oder verwende das [systemd-Skript](deploy.md#team-relay-auf-deinem-server). |

## Relay stoppen und entfernen

```sh
kill $(cat ~/afar/relay.pid)
rm -rf ~/afar
```

Stelle die Computer anschließend mit `/afar relay` auf ein anderes Relay um.

## Befehlsoptionen

Alle Optionen von `relay serve`, darunter `--max-rooms`, `--max-connections`, `--rooms-per-hour` und `--trusted-proxy`, stehen mit ihren Umgebungsvariablen in der [Anleitung für Team-Relays](deploy.md#team-relay-auf-deinem-server).
