# Relay und Handy-App bereitstellen

<sub>[English](../deploy.md) · [Tiếng Việt](../vi/deploy.md) · [简体中文](../zh-CN/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [Português (Brasil)](../pt-BR/deploy.md) · **Deutsch** · [Français](../fr/deploy.md)</sub>

Zwei Komponenten sind im Internet erreichbar, beide über die kostenlosen Tarife von Cloudflare: das Relay, ein Worker mit Durable Objects, und die Handy-App, deren statische Dateien ein zweiter Worker unter einer eigenen Origin ausliefert. Weitere Komponenten laufen nirgendwo.

Der erste Teil erklärt, wie du dein eigenes Relay von Hand oder mit einem KI-Agenten einrichtest. Der Rest beschreibt die Wartung des gemeinsamen Relays und der Handy-App.

## Dein eigenes Relay

Afars gemeinsames Relay ist experimentell und zum kurzen Ausprobieren gedacht. Bei hoher Auslastung kann es langsam oder zeitweise nicht erreichbar sein. Das Koppeln dauert eine Minute und du musst nichts installieren. Das Relay nutzt den kostenlosen Cloudflare-Tarif und teilt sein Tageskontingent unter den Computern auf. Hat ein Computer seinen Anteil aufgebraucht, pausieren Live-Updates auf Handys mit geöffneter App. Sitzungsstatus, Entscheidungen, Antworten und Nachrichten vom Handy werden weiterhin übertragen. **Wenn du Afar über einen kurzen Test hinaus nutzen möchtest, richte ein eigenes Relay ein.** Es ist ebenfalls kostenlos, lässt sich in einem Schritt einrichten und steht nur deinen Computern zur Verfügung.

Zwei empfohlene Varianten kommen mit diesem Computer und einem kostenlosen Konto aus. **Auf diesem Computer, ohne Server:** Dein Computer ist selbst das Relay, Tailscale Funnel macht es öffentlich erreichbar. Das ist die dauerhafteste Variante. Sie verbraucht kein Cloudflare-Kontingent und benötigt nur ein kostenloses Tailscale-Konto und Tailscale auf dem Computer. Auf dem Handy brauchst du nichts. Wie bei jeder Variante muss der Computer wach bleiben. Die Schritte für dein Betriebssystem, die Grenzen von Funnel und eine Anleitung für einen Agenten findest du in [no-server.md](no-server.md). **Eigenes kostenloses Cloudflare-Relay:** Afar stellt es in etwa zwei Minuten in deinem Konto bereit (siehe unten). Für Teams oder eine ständig laufende Maschine eignet sich auch ein Server mit Docker.

### Empfohlener Weg: ein Schritt in Afar

Ist noch kein Handy gekoppelt, erscheint beim ersten Aufruf von `/afar` vor dem QR-Code die Frage **How should your phone reach this computer?**. An erster Stelle steht das Relay auf diesem Computer, wenn sich Tailscale Funnel hier nutzen lässt. Andernfalls steht dort das Relay in deinem eigenen Cloudflare-Konto. Afars experimentelles gemeinsames Relay steht am Ende der Liste. Deine Auswahl löst den jeweiligen Schritt in der Tabelle aus und der QR-Code wird auf dem gewählten Relay erstellt. Ist das Handy schon gekoppelt, klicke im Bereich `/afar` in der Zeile **Relay** auf **Make it unlimited** (nach dem Koppeln sowie unter **Setup**), gib `/afar relay` ein oder bitte Claude: „Richte mein eigenes Afar-Relay ein.“ Claude ruft das Werkzeug `relay_setup` des Mods auf. Afar zeigt das aktuelle Relay und den bisherigen Tagesverbrauch an und fragt dann nach deiner Wahl. Vor deiner Bestätigung wird nichts ausgeführt:

| Auswahl | Ergebnis |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** (immer an erster Stelle) | Wenn du bei Tailscale angemeldet bist, startet Afar nach deiner Bestätigung hier `afar-core relay serve`, richtet den Start bei jeder Anmeldung ein, veröffentlicht das Relay mit `tailscale funnel --bg 8788` und stellt deine Handys auf `https://<machine>.<tailnet>.ts.net` um. Fehlt Tailscale, zeigt Afar den Installationsbefehl für dein System an. Bist du abgemeldet, erklärt es die Anmeldung. Ist Funnel deaktiviert, erhältst du den Link zum Einschalten ([no-server.md](no-server.md)). |
| **Run my own relay here, reachable through my Tailscale** (wenn Docker vorhanden ist und Tailscale läuft) | Folge der [Anleitung für Server](#dein-server-oder-ein-ständig-laufender-computer), um das Docker-Relay mit einer privaten Umgebungsdatei für den Schlüssel einzurichten. Wähle Tailscale Funnel für die HTTPS-Adresse. |
| **Run my own relay here** (Docker vorhanden, kein Tailscale) | Starte den Container nach der [Anleitung für Server](#dein-server-oder-ein-ständig-laufender-computer) mit seiner Schlüsseldatei und gib dann die HTTPS-Adresse unter **Other** ein. |
| **My own Cloudflare relay (free, about 2 minutes)** | Nach deiner Bestätigung öffnet sich Cloudflare im Browser zur Anmeldung. Afar stellt das Relay in deinem Konto bereit, setzt den Zugangsschlüssel, prüft das Relay und stellt deine Handys um (siehe unten). |
| **My own server or always-on computer** (wenn hier kein Docker gefunden wird) | Afar zeigt die Schritte für den Server an und fragt dann nach dessen Adresse (siehe unten). |
| Du hast bereits eine Adresse | Trage sie unter **Other** ein. |
| **Keep the shared relay** | Du bleibst beim gemeinsamen Relay. |

Afar prüft mit `GET /v1/info`, ob unter der Adresse ein Afar-Relay antwortet, das die Handy-App zulässt. Dann stellt es deine Handys um. Sie wechseln, wenn du Afar das nächste Mal öffnest, ohne erneuten Scan ([Funktionsweise](../dev/architecture.md#self-hosting)). Öffnest du die App auf einem Handy nicht innerhalb von 7 Tagen, musst du es erneut koppeln. `/afar relay use <https address>` und `/afar relay reset` (zurück zum gemeinsamen Relay) tun dasselbe ohne die Rückfrage. Sobald deine Handys das von `AFAR_RELAY_URL` angegebene Relay verwenden, hat die Variable Vorrang vor diesen Einstellungen (siehe unten).

### Die Handy-App auf deiner Domain

Dein eigenes Relay liefert auch die Handy-App aus. Der QR-Code öffnet sie unter der Adresse des Relays (`https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, der Domain deines Servers oder `https://<machine>.<tailnet>.ts.net`). Du bist daher unabhängig von der von Afar gehosteten App. Es ist derselbe Build, der zusammen mit dem Relay bereitgestellt wird, ohne zusätzliche Einstellung. Siehe [Funktionsweise](../dev/architecture.md#the-app-on-a-relay-of-your-own).

1. Richte das Relay direkt in Afar, mit `pnpm deploy:own-relay --access-key` oder mit dem Docker-Image und der zugehörigen Schlüsseldatei ein.
2. Gib `/afar` ein oder klicke auf **New code**. Unter dem QR-Code steht **The app now loads from your own address: &lt;host&gt;**.
3. Scanne den Code und kopple das Handy. Auf dem iPhone füge Afar von dieser Adresse zum Home-Bildschirm hinzu.

Bereits gekoppelte Handys behalten die Adresse, über die die App installiert wurde, und folgen dem Relay wie bisher. Du kannst Afar auch über die neue Adresse hinzufügen: Öffne sie auf dem Handy, füge die App zum Home-Bildschirm hinzu und kopple sie mit einem neuen Code. Alle später mit Afar eingerichteten Relays lassen diese Handys ebenfalls zu.

Fehlersuche:

- **Der QR-Code öffnet weiterhin die von Afar gehostete App.** Prüfe, ob `curl <relay>/v1/info` den Eintrag `"app"` zeigt. Fehlt er, kommen drei Ursachen infrage: Das Hilfsprogramm war nicht verfügbar und Afar hat das Cloudflare-Relay ohne App bereitgestellt (das wurde gemeldet, richte es erneut ein). Das Docker-Image ist veraltet (lade es erneut herunter). Oder das Relay liegt hinter einem Proxy unter einem Unterpfad (die App benötigt die Wurzel der Adresse). Falls `AFAR_APP_ORIGIN` gesetzt ist, hat diese Variable Vorrang.
- **Die App meldet auf einem Server hinter einem Proxy `origin-refused`.** Der Proxy muss den ursprünglichen `Host`-Header weiterreichen oder `X-Forwarded-Host` setzen. Caddy tut beides. Ergänze in nginx `proxy_set_header Host $host;`.
- **Der Wechsel auf ein von Hand betriebenes Relay scheitert mit „does not let the phone app in“.** Setze `ALLOWED_APP_ORIGINS` auf diesem Relay auf die von Afar genannte Liste: die gehostete App und alle Adressen, über die Handys gekoppelt wurden, durch Kommas getrennt. Versuche es erneut.

### Dein Cloudflare-Konto mit Afar einrichten

Afar schreibt das mitgelieferte Relay in den Datenordner des Plugins. Es ist derselbe Worker wie beim gemeinsamen Relay. Er liegt im Plugin-Ordner `relay-bundle/` mit seiner `wrangler.toml`, den zwei Durable Objects und ihrer Migration, ohne Kontingent pro Computer. Im Datenordner startet Afar das Cloudflare-Werkzeug Wrangler mit `npx --yes --ignore-scripts wrangler@4.164.0`. Das ist genau die in `relay/package.json` festgelegte Version. Beim Herunterladen werden keine Installationsskripte der Pakete ausgeführt, da die Bereitstellung sie nicht benötigt:

1. Afar führt `wrangler deploy` unter einem eigenen Namen aus: `afar-relay-` gefolgt von sechs Buchstaben oder Ziffern. Neben dem Worker werden die statischen Dateien der Handy-App veröffentlicht. Das Hilfsprogramm schreibt sie, daher ist es der im Hilfsprogramm enthaltene Build. Ist Wrangler nicht angemeldet, öffnet `wrangler login` Cloudflare im Browser. Melde dich an oder erstelle ein kostenloses Konto. Die Bereitstellung startet dann erneut. Wrangler verwaltet seine Anmeldung selbst. Afar liest, zeigt oder speichert die Zugangsdaten nie.
2. Bei mehreren Cloudflare-Konten fragt Afar, welches es verwenden soll. Wurde in diesem Konto noch kein Worker bereitgestellt, braucht es zunächst einen kostenlosen `workers.dev`-Namen. Afar nennt die Cloudflare-Seite für die Auswahl und startet die Bereitstellung erneut.
3. Afar liest die von Wrangler ausgegebene Adresse `https://afar-relay-xxxxxx.<your-subdomain>.workers.dev`, wartet auf eine Antwort und prüft den Zugangsschlüssel. Bei einem neuen `workers.dev`-Namen kann die erste Antwort einige Minuten dauern. Bei der ersten Einrichtung erzeugt Afar einen Schlüssel, setzt ihn im Worker als Secret `RELAY_ACCESS_KEY` und wartet, bis `/v1/info` den Wert `"keyRequired": true` meldet. Dann speichert Afar den Schlüssel auf diesem Computer und stellt deine Handys um. Bei einem Update bleibt der Schlüssel erhalten, wenn das Relay einen verlangt und Afar ihn bereits gespeichert hat. Bestehende Räume behalten ihre eigenen Tokens.
4. Mit der Wrangler-Anmeldung lässt sich das gesamte Cloudflare-Konto verwalten. Sie verbleibt auf diesem Computer. Afar braucht sie erst wieder für ein Relay-Update und nennt daher am Ende den Befehl zum Abmelden von Wrangler: `npx --yes --ignore-scripts wrangler@4.164.0 logout`.

Du brauchst Node 22 oder neuer. Fehlt es, weist Afar darauf hin und bietet die Schaltfläche [**Deploy to Cloudflare**](https://deploy.workers.cloudflare.com/?url=https://github.com/nk-batman21/afar/tree/main/relay) (sobald das Repository öffentlich ist) sowie die Docker-Variante an. Eine erneute Einrichtung aktualisiert denselben Worker auf die in Afar mitgelieferte Relay-Version.

Die Tageskontingente im kostenlosen Cloudflare-Tarif werden um 00:00 UTC zurückgesetzt. Workers erlaubt 100.000 Anfragen ([Workers-Limits](https://developers.cloudflare.com/workers/platform/limits/)). Für Durable Objects gelten 100.000 Anfragen, 13.000 GB-Sekunden Laufzeit, 5 Millionen gelesene Zeilen, 100.000 geschriebene Zeilen und 5 GB Speicher ([Preise für Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Ist eine Grenze erreicht, schlagen Anfragen bis zum nächsten Zurücksetzen fehl. Kosten entstehen dadurch nicht. Das gesamte Tageskontingent gehört dir. Es entspricht etwa dem Dreifachen des Anteils eines Computers am gemeinsamen Relay. Der Tarif Workers Paid hat keine Tagesgrenzen und bietet höhere Monatskontingente (siehe dieselben Seiten). Auf einem eigenen Server gelten keine Cloudflare-Limits. Das Relay erfasst seinen Tagesverbrauch anhand von `DAILY_REQUEST_BUDGET` und warnt ab 80 %.

### Dein Server oder ein ständig laufender Computer

Die Einrichtung erfolgt an zwei Stellen.

**Auf dem Server** (jede ständig laufende Maschine mit Docker):

1. Lege einmalig eine private Schlüsseldatei in einem Verzeichnis an, das du selbst verwaltest. Bewahre sie für Updates auf.

   ```sh
   (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\n' "$key" > relay.env)
   ```

   Starte das Relay mit dieser Datei. Es lauscht nur auf dem lokalen Port 8787, speichert seine Daten in einem Volume und startet nach einem Systemneustart wieder:

   ```sh
   docker run -d --name afar-relay --restart unless-stopped --env-file ./relay.env -p 127.0.0.1:8787:8080 -e ALLOWED_APP_ORIGINS=https://afar-app.afarhq.workers.dev -v afar-relay:/app/data ghcr.io/nk-batman21/afar-relay:latest
   ```

   Das Image erscheint mit jedem Relay-Release (siehe unten). Vor der ersten Veröffentlichung kannst du es mit `docker build -f relay/Dockerfile -t afar-relay .` aus einer Arbeitskopie bauen.

2. Richte mit einer der folgenden Methoden eine feste HTTPS-Adresse ein:

   - **Caddy** mit einer Domain, deren DNS auf den Server zeigt. Die Ports 80 und 443 müssen offen sein, Caddy beschafft das Zertifikat selbst: `caddy reverse-proxy --from relay.example.com --to localhost:8787`. Jeder andere Reverse-Proxy, der WebSockets durchleitet, funktioniert ebenfalls.
   - **Ein benannter Cloudflare Tunnel** auf deiner eigenen, von Cloudflare verwalteten Domain. Erstelle im Dashboard einen Tunnel mit einem öffentlichen Hostnamen, der auf `http://localhost:8787` zeigt. Führe den angezeigten Befehl `cloudflared tunnel run --token <token>` aus ([Tunnel erstellen](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-remote-tunnel/)).
   - **Tailscale Funnel** mit festem `*.ts.net`-Namen ohne eigene Domain: `tailscale funnel --bg 8787`. HTTPS und das Attribut `funnel` müssen in deinem Tailnet aktiviert sein ([Tailscale Funnel](https://tailscale.com/kb/1223/funnel)).

   Vermeide einen Quick Tunnel (`cloudflared tunnel --url` mit einer `trycloudflare.com`-Adresse). Die Adresse ändert sich bei jedem Start. Deine Handys würden das Relay nach einem Neustart verlieren ([Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)).

3. Prüfe, ob `/v1/info` unter der HTTPS-Adresse `"keyRequired": true` meldet. Kopiere die Adresse, etwa `https://relay.example.com` oder `https://<machine>.<tailnet>.ts.net`.

**Auf dem Computer mit Afar** öffnest du `/afar relay` und gibst die Adresse unter **Other** ein. Fragt Afar nach dem Schlüssel, gib den Wert hinter `RELAY_ACCESS_KEY=` aus der Datei `relay.env` auf dem Server ein. Deine Handys wechseln automatisch.

Auf deinem eigenen Server gelten die Cloudflare-Limits nicht. Das Image schaltet das Tageskontingent des Relays und den Anteil je Computer aus (`DAILY_REQUEST_BUDGET=0`, `ROOM_DAILY_BUDGET=0`). Anfragen müssen daher nicht auf freies Kontingent warten. Für Teams auf einem Server kommt [afar-core](#team-relay-auf-deinem-server) mit weniger Ressourcen aus.

### Im Firmennetz ohne Domain

Für einen Pilotbetrieb reicht ein Relay auf einem internen Server unter `http://<private-ip>:<port>` ohne Domain und Zertifikat. Die Arbeitsserver nutzen dieses Relay. Handys und Laptops im Netz öffnen die App, die es ausliefert. Die Nachrichten bleiben Ende-zu-Ende-verschlüsselt, die Seite selbst ist aber ungeschützt. Benachrichtigungen, Installation, Kamerascan in der App, Passkey-Sperre und Offline-Nutzung brauchen HTTPS. Die Anleitung, die vollständige Liste privater Adressen, die Afar mit unverschlüsseltem HTTP zulässt, und den Umstieg auf HTTPS findest du in [private-network.md](private-network.md).

### Den Zugang zum Team-Relay mit einem Schlüssel beschränken

Jedes eigene Relay verlangt einen Schlüssel, um einen Raum anzulegen. Handys nutzen ihre Kopplungstickets und Raum-Tokens. Räume, die schon vor der Einrichtung eines Schlüssels bestanden, funktionieren weiter.

- **Auf diesem Computer mit Tailscale Funnel** erzeugt Afar ein lokales Geheimnis. Nur ein Programm, das es direkt am Loopback-Port vorlegt, kann einen Raum anlegen. Über Funnel weitergeleitete Anfragen zur Raumerstellung lehnt das Relay ab.
- **In deinem Cloudflare-Konto** setzt Afar bei der Einrichtung das Secret des Workers und merkt sich den Schlüssel. Wenn du das Relay selbst aus einem Klon bereitstellst, nutze beim ersten Mal `pnpm deploy:own-relay --access-key`. Der Befehl zeigt den Schlüssel einmal im Terminal an. Bei einem manuell bereitgestellten Worker setzt du `RELAY_ACCESS_KEY` mit `wrangler secret put RELAY_ACCESS_KEY --name <worker-name>` in dem Konto, dem der Worker gehört.
- **Auf deinem Server** liest Docker den Schlüssel aus der oben angelegten privaten Umgebungsdatei. `afar-core relay serve --team` benötigt `RELAY_ACCESS_KEY` beim Start. Das Installationsskript für das Team-Relay erzeugt den Schlüssel für dich.

Bei einem Server oder einem manuell bereitgestellten Worker gibst du auf jedem Computer die Adresse in `/afar relay` unter **Other** ein. Das Relay meldet bei `GET /v1/info` den Wert `"keyRequired": true`, und Afar fragt auf dem Computer nach dem Schlüssel. Auch bei `relay_setup` gibst du ihn im Dialog von Afar ein. Für eine unbeaufsichtigte Einrichtung setzt du `AFAR_RELAY_URL` und `AFAR_RELAY_KEY` in der privaten Umgebung des Computers.

**`AFAR_RELAY_KEY`** ist der Zugangsschlüssel für das mit `AFAR_RELAY_URL` angegebene Relay. Er wird nur dorthin gesendet. Wenn du bei der Servereinrichtung `--relay <url> --relay-key <key>` übergibst, erhält Claude Code die Werte als diese beiden Variablen. Einen in `/afar relay` eingegebenen Schlüssel speichert Afar nach Relay-Adresse neben dem Raum-Token in seinem eigenen Speicher. Es sendet ihn nur, wenn dieser Computer auf dem Relay einen Raum anlegt: beim ersten Koppeln dort, bei einem Umzug oder einer Wiederherstellung. Er gelangt weder in einen QR-Code oder Kopplungslink noch aufs Handy, in den Gesprächsverlauf oder in ein Protokoll.

Lehnt das Relay den Schlüssel ab, bricht die Raumerstellung ab. Afar verwirft den gespeicherten Schlüssel und erklärt, wie du ihn erneut eingibst. Das Relay vergleicht Schlüssel in konstanter Zeit. Es antwortet mit `401` und `relay-key-required` bei fehlendem Schlüssel oder `relay-key-wrong` bei falschem Schlüssel. Überschreitet eine Adresse ihr Stundenlimit für neue Räume, antwortet das Relay bis zum Ende der Stunde mit `429 rate-limited`. Ein Relay mit Schlüssel erlaubt standardmäßig 600 neue Räume pro Adresse und Stunde, damit ein Team hinter einer gemeinsamen Büroadresse starten kann. `RELAY_ROOMS_PER_HOUR` legt die Zahl fest, 0 hebt das Limit auf. Der Worker zählt auch Versuche mit falschen Schlüsseln. `afar-core relay serve` sperrt eine Adresse außerdem nach 12 falschen Schlüsseln in einer Stunde. Zum Wechsel setze den neuen Schlüssel auf dem Relay und gib ihn auf jedem Computer ein. Bestehende Räume laufen mit ihren eigenen Tokens weiter.

### Team-Relay auf deinem Server

Für ein Team mit einem internen Server eignet sich `afar-core relay serve --team`. Das Programm ist 5 MB groß und braucht weder Docker noch eine zusätzliche Laufzeitumgebung. Es speichert die Räume in einem Ordner und liefert die mitgelieferte Handy-App unter seiner eigenen Adresse aus. Im Pilotbetrieb erreichst du es im Büronetz unter `http://<private IP>:<port>`. Später kannst du dasselbe Relay hinter Caddy per HTTPS unter einer Domain betreiben. Die Handys folgen automatisch.

1. **Ressourcen einplanen.** Bei einer Messung auf einem Laptop ([Architektur](../dev/architecture.md#many-computers-on-one-relay)) beanspruchten 200 gleichzeitig sendende Computer mit jeweils 3 Handys 0,34 CPU-Kerne und 21 MB Arbeitsspeicher (29 MB in der Spitze). Bei 50 Computern waren es 0,09 Kerne und 12 MB. Jeder offene Socket braucht etwa 15 KB und einen Dateideskriptor, jeder aktive Raum einen weiteren Deskriptor. Für 30 bis 40 intensive Nutzer genügt eine kleine VM mit 1 vCPU, 512 MB RAM und 2 GB Speicherplatz. Das Postfach jedes Raums ist auf 20 MB begrenzt. Solange die Handys zusehen, wird kaum etwas gespeichert. Verwende Linux mit systemd auf x86-64 oder ARM64.
2. **afar-core für Linux beschaffen.** Das folgende Skript lädt die darin festgelegte Version und prüft deren SHA-256. Solange dort noch kein erstes `core-v*`-Release festgelegt ist, baue das Programm mit der eingebetteten App selbst und übergib seinen Pfad. Führe `pnpm -C packages/protocol build && pnpm -C web build` und dann `cargo zigbuild --release -p afar-core --target x86_64-unknown-linux-musl` aus (alternativ mit `aarch64-unknown-linux-musl`). Kopiere `target/<target>/release/afar-core` auf den Server.
3. **Skript ausführen.** Starte es auf dem Server als root aus einer Arbeitskopie. Für den Pilotbetrieb verwende die private Serveradresse:

   ```sh
   sudo ./scripts/afar-team-relay.sh --binary ./afar-core --bind 10.0.0.5 --port 8787
   ```

   Ohne `--bind` nutzt das Skript die private Adresse für den ausgehenden Verkehr des Servers. Mit `--bind 0.0.0.0` lauscht das Relay auf allen Adressen, gibt aber weiterhin diese private Adresse an. Das Skript installiert das Programm in `/usr/local/bin`, legt den Systembenutzer `afar-relay` ohne Login an und schreibt den Schlüssel einmalig nach `/etc/afar-relay/relay.env` (erstellt mit `umask 077`, Modus 0600, nur für root). Dann startet es `afar-relay.service` mit `--team`, Räumen in `/var/lib/afar-relay` (`StateDirectory`), `LimitNOFILE=65536`, ohne Capabilities, mit schreibgeschütztem System, eigenem `/tmp` und einem Filter für Systemaufrufe (`systemd-analyze security` bewertet das mit 1,4, OK). Es wartet auf `GET /v1/health` und gibt dann beide einsatzbereiten Varianten samt Schlüssel aus: unverschlüsseltes HTTP oder Caddy mit HTTPS. Ein weiterer Aufruf ändert nur abweichende Einstellungen, behält den Schlüssel und die Räume und startet das Relay nur bei Änderungen neu.
4. **Mit dem Schlüssel** kann ein Computer einen Raum anlegen. Handys brauchen ihn nie. Mit `sudo cat /etc/afar-relay/relay.env` kannst du ihn wieder anzeigen. Zum Wechsel lösche die entsprechende Zeile, führe das Skript erneut aus und gib den neuen Schlüssel auf jedem Computer ein. Bestehende Räume funktionieren weiter.
5. **Jeden Computer einmal einrichten.** Ergänze im Block `env` von `~/.claude/settings.json` den Eintrag `"AFAR_RELAY_URL": "http://10.0.0.5:8787", "AFAR_RELAY_KEY": "<key>"`. Alternativ gib `/afar relay` ein, wähle **Other** und trage die Adresse und auf Nachfrage den Schlüssel ein. Für eine Servereinrichtung kannst du `--relay http://10.0.0.5:8787 --relay-key <key>` verwenden. Handys im Büronetz öffnen die App unter derselben Adresse. Welche Funktionen und Voraussetzungen bei unverschlüsseltem HTTP auf einer privaten Adresse für Handy und Mod gelten, steht in [private-network.md](private-network.md).
6. **Später auf HTTPS mit Domain umstellen.** Lass `relay.example.com` auf den Server zeigen, installiere Caddy und führe `sudo ./scripts/afar-team-relay.sh --domain relay.example.com` aus. Das Relay lauscht nur noch auf 127.0.0.1 und vertraut dem `X-Forwarded-For` von Caddy (`--trusted-proxy 127.0.0.1`). Dadurch zählt es für die Limits pro Adresse jeden Client einzeln. Ergänze in `/etc/caddy/Caddyfile`:

   ```
   relay.example.com {
     reverse_proxy 127.0.0.1:8787
   }
   ```

   Führe anschließend `sudo systemctl reload caddy` aus. Stelle die Computer mit `/afar relay use https://relay.example.com` (oder dem neuen Wert für `AFAR_RELAY_URL`) um. Ihre Handys folgen ohne erneuten Scan.
7. **Betrieb prüfen.** `curl http://10.0.0.5:8787/v1/health` antwortet mit `ok` und zeigt die Zahl der Räume und Verbindungen im Verhältnis zu ihren Limits. `journalctl -u afar-relay` zeigt die wenigen Protokollzeilen. Bei einem Neustart mit `systemctl restart afar-relay` (etwa nach einem Update oder Systemneustart) sichert das Relay den Inhalt des Arbeitsspeichers, fordert alle Sockets zur erneuten Verbindung auf (Schließcode 1012) und startet mit allen Räumen wieder. Handys und Computer verbinden sich innerhalb weniger Sekunden neu.

| Option | Umgebungsvariable | Standardwert | Wirkung |
| --- | --- | --- | --- |
| `--team` | | Aus | Andere Computer brauchen den Zugangsschlüssel, um Räume anzulegen. |
| `--bind <IP>` | | `127.0.0.1` | `0.0.0.0` oder `::` lauscht auf allen Adressen. |
| `--max-rooms <n>` | `RELAY_MAX_ROOMS` | 64, im Teambetrieb 2.000 | Darüber antwortet das Relay mit `409 room-cap`. |
| `--max-connections <n>` | `RELAY_MAX_CONNECTIONS` | 256, im Teambetrieb 10.000 | Beim Start wird die Grenze für offene Dateien auf das zulässige Maximum angehoben (10.240, wenn macOS das verweigert). Ist weiterhin nicht genug Platz für Räume und Verbindungen, werden zuerst die Räume reduziert, um 256 Verbindungen zu erhalten. Das Relay meldet dies. Bei weniger als 16 möglichen Verbindungen bricht es mit einem Hinweis auf `ulimit -n` und `LimitNOFILE` ab. |
| `--rooms-per-hour <n>` | `RELAY_ROOMS_PER_HOUR` | 12, mit Schlüssel 600 | Pro Quelladresse. 0 hebt die Grenze auf. |
| `--trusted-proxy <IP>[,<IP>]` | `RELAY_TRUSTED_PROXY` | Keine | Nur bei diesen Gegenstellen wird `X-Forwarded-For` als Clientadresse akzeptiert. |
| | `RELAY_ACCESS_KEY` | Keiner | Für den Start mit `--team` erforderlich. |

**afar-core oder TypeScript-Relay.** Wähle für deinen eigenen Server `afar-core relay serve --team`. Die gemessene Latenz von der Textausgabe durch Claude Code bis zum Empfang auf dem Handy betrug bei 50 Computern mit je 3 Handys 145/267 ms (p50/p95), bei 200 Computern mit je 3 Handys 148/271 ms. Der Verbrauch lag zwischen 0,1 und 0,34 CPU-Kernen und zwischen 12 und 29 MB. Das TypeScript-Relay unter `workerd` (das Docker-Image) verwendet denselben Code wie das gemeinsame Relay. Bei 50 Computern mit je 3 Handys wurden 221/1.082 ms, 0,64 CPU-Kerne und 211 MB gemessen. Dafür ist Docker nötig ([Architektur](../dev/architecture.md#many-computers-on-one-relay)). Wähle das TypeScript-Relay für Cloudflare (ohne Server, im kostenlosen Tarif) oder wenn dein Team seine Dienste bereits in Docker betreibt.

### Einrichtung mit einem KI-Agenten

Du kannst einen Agenten in eigenen Worten bitten, die beschriebenen Schritte zu übernehmen.

**Claude Code mit installiertem Afar.** Der Mod stellt Claude drei Werkzeuge bereit. `relay_status` zeigt das verwendete Relay, den Tagesverbrauch und den Anteil dieses Computers. `relay_setup` startet dieselbe Einrichtung wie die Schaltfläche im Bereich auf dem Computer. `relay_setup_here` richtet das Relay auf diesem Computer ohne Server ein ([no-server.md](no-server.md#einrichtung-mit-einem-ki-agenten)). Jedes Einrichtungswerkzeug fragt am Computer nach deiner Zustimmung, bevor es etwas ändert. Füge eine dieser Anweisungen ein:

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

**Aus einem Klon ohne die Werkzeuge des Mods.** Führe in deinem eigenen Terminal zuerst `pnpm install` und dann `pnpm deploy:own-relay --access-key` aus. Wrangler öffnet bei Bedarf den Browser zur Anmeldung. Der Befehl zeigt die Relay-Adresse und den Schlüssel einmal an. Gib beides im Relay-Dialog von Afar ein. Alternativ setzt du `AFAR_RELAY_URL` und `AFAR_RELAY_KEY` in der privaten Umgebung des Computers und startest Claude Code neu. Gib den Schlüssel nie im Chat ein. Für ein späteres Update verwendest du `pnpm deploy:own-relay --name=afar-relay-xxxxxx` mit demselben Worker-Namen. So bleibt das bestehende Secret erhalten.

Beim nächsten Start erkennt Afar, dass `AFAR_RELAY_URL` auf ein Relay zeigt, das seine Handys noch nicht nutzen. Es zeigt die Adresse auf dem Computer und fragt nach dem Wechsel. Auch die im Repository eines Projekts gespeicherte `.claude/settings.json` kann die Variable setzen. Deshalb wechselt nichts ohne Zustimmung. Bis dahin und überall dort, wo niemand antworten kann (`claude -p`, ein SDK-Programm oder der Hintergrundhost), bleibt der Computer auf dem Relay seiner Handys. `/afar status` nennt das Relay der Variablen separat. Nach einem Ja prüft Afar mit `GET /v1/info`, ob es sich um ein Afar-Relay handelt, das die Handy-App zulässt. Es stellt die gekoppelten Handys mit demselben verschlüsselten Verfahren um, vermerkt das mit einer Zeile im Verlauf und speichert die Entscheidung. Es fragt nicht erneut. Ein Nein wird für diese Adresse gespeichert. Über `/afar relay use <address>` kannst du später wechseln. Beim gemeinsamen Relay oder einer lokalen `http://`-Adresse greift der Mechanismus nicht. Antwortet das neue Relay noch nicht, behält Afar das bisherige Relay bei, meldet dies und fragt beim nächsten Start erneut.

## Gemeinsames Relay und Handy-App warten

### 1. Bei Cloudflare anmelden

```sh
pnpm --filter @afar/relay exec wrangler login
```

Ein Browserfenster fragt, ob Wrangler auf das Cloudflare-Konto zugreifen darf. Dafür muss im Konto kein Zahlungsmittel hinterlegt sein.

### 2. Relay bereitstellen

```sh
pnpm deploy:shared-relay
```

Das entspricht `pnpm deploy:relay` mit festem Tagesanteil pro Computer (`ROOM_DAILY_BUDGET=30000`, zur Schätzung siehe [relay/README.md](../../relay/README.md#budget-and-storage)). Bei deinem eigenen Relay bleibt diese Begrenzung aus. Wrangler gibt die Adresse aus, etwa `https://afar-relay.<account>.workers.dev`. Öffnest du sie im Browser, bestätigt eine kurze Seite, dass es sich um ein betriebsbereites Afar-Relay handelt.

### 3. Handy-App veröffentlichen

Baue und veröffentliche die App nach jeder Änderung an `web/` erneut. Der Befehl stellt `web/dist` mit `web/wrangler.toml` als statische Dateien bereit. Cloudflare liefert neue statische Websites inzwischen über Workers statt Pages aus. Verwende `wrangler pages project create` nicht aus `relay/`, sonst wird das Relay ein zweites Mal unter dem Namen der App bereitgestellt. Nutze:

```sh
pnpm deploy:web
```

Wrangler gibt die Adresse der App aus, `https://afar-app.<account>.workers.dev`. Beim Öffnen eines beliebigen Pfades erhält der Browser `index.html` (`not_found_handling`). Deshalb funktionieren `/settings` und Sitzungslinks auch nach dem Neuladen. Der Build enthält `_headers` mit der Content Security Policy. Die Adresse funktioniert damit ohne weitere Einrichtung auf Handys.

**Die Origin der App muss dauerhaft gleich bleiben.** Die Schlüssel jedes Handys sind an sie gebunden. Bei einem späteren Adresswechsel musst du alle Handys erneut koppeln. Ist eine eigene Domain geplant, weise sie dem Worker `afar-app` vor der ersten Kopplung zu.

### 4. Verbindung von der App zum Relay zulassen

Das Relay akzeptiert Browseranfragen nur von freigegebenen App-Origins. Stelle es mit der Adresse der App erneut bereit:

```sh
pnpm deploy:shared-relay --var ALLOWED_APP_ORIGINS:https://afar-app.<account>.workers.dev
```

Um den Wert dauerhaft zu speichern, trage ihn in `[vars]` in `relay/wrangler.toml` ein und committe die Änderung.

### 5. Adressen im Plugin hinterlegen

Um die bereitgestellten Komponenten vor ihrer Integration ins Plugin zu testen, starte Claude Code mit beiden Adressen:

```sh
AFAR_RELAY_URL=https://afar-relay.<account>.workers.dev AFAR_APP_ORIGIN=https://afar-app.<account>.workers.dev claude --plugin-dir plugin
```

Unter Windows PowerShell setze sie zuerst mit `$env:AFAR_RELAY_URL = "..."` und `$env:AFAR_APP_ORIGIN = "..."`. Dann zeigt `/afar` einen QR-Code, der die bereitgestellte App öffnet.

Sobald die Adressen funktionieren, trage beide in `PUBLIC` in `plugin/src/config.ts` ein. Das installierte Plugin verwendet sie dann ohne zusätzliche Einrichtung.

## Relay-Image veröffentlichen

Der Workflow **Release the relay image** ([release-relay.yml](../../.github/workflows/release-relay.yml)) veröffentlicht aus einem Tag das Image, das `/afar relay` und die oben beschriebenen Schritte verwenden:

1. Setze `version` in `relay/package.json` (das Relay gibt die Version in `/v1/info` aus), erstelle einen Commit und pushe `main`.
2. Führe `git tag relay-v0.1.0` und `git push origin relay-v0.1.0` aus. Der Workflow lehnt Tags ab, die nicht zur Version in `relay/package.json` passen.
3. Er baut das Image auf je einem x86-64- und ARM-Runner, prüft, ob beide auf `/v1/info` antworten, und veröffentlicht `ghcr.io/nk-batman21/afar-relay:0.1.0` und `:latest` für beide Architekturen.
4. Nur beim ersten Mal: Öffne auf GitHub die Paketeinstellungen und setze das Paket auf öffentlich. Andernfalls kann `docker run` es ohne Anmeldung nicht herunterladen.

## afar-core veröffentlichen

Das Hilfsprogramm für Chrome erscheint als GitHub-Release, das der Mod herunterlädt und prüft ([chrome-link.md](../dev/chrome-link.md#distribution)).

1. Trage die neue Version bei `version` in `core/Cargo.toml` ein, erstelle einen Commit und pushe `main`.
2. Erstelle einen Tag für diesen Commit und pushe den Tag. Der Workflow lehnt Tags ab, die nicht zur Version in `core/Cargo.toml` passen:

   ```sh
   git tag core-v0.2.0
   git push origin core-v0.2.0
   ```

3. Warte im Reiter **Actions** des Repositorys, bis **Release afar-core** fertig ist. Der Workflow veröffentlicht `core-v0.2.0` mit sechs `afar-core-<target>`-Dateien und `SHA256SUMS`.
4. Lege die Version im Mod fest und baue ihn neu:

   ```sh
   gh release download core-v0.2.0 --pattern SHA256SUMS --dir /tmp/afar-core-0.2.0
   cd plugin
   node scripts/pin-core.mjs 0.2.0 /tmp/afar-core-0.2.0/SHA256SUMS
   node scripts/build.mjs
   ```

5. Committe `plugin/src/browser/core-release.ts` und `plugin/hooks/register.js` gemeinsam. Ab dann lädt `/afar chrome connect` diese Version herunter.
6. Lege dieselbe Version in `scripts/afar-team-relay.sh` fest: `PIN_VERSION`, `PIN_BASE_URL` (die Downloadadresse der Version mit `/` am Ende) und die SHA-256-Prüfsummen von `afar-core-x86_64-unknown-linux-musl` und `afar-core-aarch64-unknown-linux-musl` aus `SHA256SUMS`. Danach installiert das Skript die Version ohne `--binary`.

Um die Builds ohne Release zu testen, starte den Workflow manuell mit **Run workflow**. Die gleichen Dateien werden als Workflow-Artefakte hochgeladen.

Ein Testbuild wird auf allen Betriebssystemen gleich installiert. Die Hilfsprogramme sind im Plugin enthalten ([chrome-link.md](../dev/chrome-link.md#distribution)). Lege die Dateien `afar-core-<target>[.exe]` und `afar-net-<target>[.exe]` in einem Ordner ab. Führe dann aus `plugin/` die Befehle `node scripts/pin-bundle.mjs <that folder>` und `node scripts/build.mjs` aus und kopiere dieselben Dateien in `bin/` des gepackten Plugins. Zum Testen führe `claude plugin marketplace add <folder>/afar` und `claude plugin install afar@afar` aus. Committe diese Test-Festlegung nicht: `pin-core.mjs` überschreibt sie mit der Release-Version.

## Optional: TURN für Handys ohne Direktverbindung

Dieser Schritt ist erst mit der Veröffentlichung der Direktverbindung nötig. Die TURN-Variablen und Secrets stehen in der README des Relays ([relay/README.md](../../relay/README.md#cloudflare-setup)). Cloudflare kann vor dem Aktivieren von TURN ein Zahlungsmittel verlangen. Das Relay überwacht die Nutzung und gibt schon deutlich unterhalb der kostenlosen 1.000 GB pro Monat keine Zugangsdaten mehr aus.
