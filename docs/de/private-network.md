# Afar im Firmennetz ohne eigene Domain

<sub>[English](../private-network.md) · [Tiếng Việt](../vi/private-network.md) · [简体中文](../zh-CN/private-network.md) · [日本語](../ja/private-network.md) · [한국어](../ko/private-network.md) · [Español](../es/private-network.md) · [Português (Brasil)](../pt-BR/private-network.md) · **Deutsch** · [Français](../fr/private-network.md)</sub>

Dein Team kann ein gemeinsames Afar-Relay auf einem internen Server betreiben. Es ist unter `http://<private-ip>:<port>` ohne Domain oder Zertifikat erreichbar. Die Arbeitsserver mit Claude Code verbinden sich mit dem Relay. Auf Laptops und Handys im Büronetz oder VPN öffnet ihr die App, die das Relay selbst bereitstellt. Der Austausch zwischen Computern und Handys bleibt Ende-zu-Ende-verschlüsselt. Diese Variante eignet sich für einen Pilotbetrieb oder ein geschlossenes Netz. Für den Alltag empfiehlt sich der unten beschriebene Wechsel auf HTTPS.

## Einrichtung

1. **Relay und App auf dem internen Server starten.** `afar-core relay serve --team` enthält die Handy-App und stellt sie unter der eigenen Adresse bereit. Ein Team-Relay braucht einen Zugangsschlüssel, damit nur deine Arbeitsserver Räume anlegen können. Erzeuge den Schlüssel einmal und starte das Relay damit. Das Relay lauscht auf `127.0.0.1` des Servers:

   ```sh
   openssl rand -base64 32 > relay.key && chmod 600 relay.key
   RELAY_ACCESS_KEY=$(cat relay.key) afar-core relay serve --team --bind 127.0.0.1 --port 8787 \
     --data /var/lib/afar-relay --allow-origin http://10.0.0.5:8080 --trusted-proxy 127.0.0.1
   ```

   Ersetze `10.0.0.5:8080` durch die Adresse, über die dein Team zugreift. Leserechte für den Datenordner sollte nur das Benutzerkonto des Relays haben.

2. **Das Relay unter der privaten Adresse über HTTP bereitstellen.** Jeder Reverse-Proxy, der den `Host`-Header und WebSockets weiterleitet, eignet sich. Bei Caddy schaltet eine Adresse mit `http://` das automatische HTTPS ab:

   ```sh
   caddy reverse-proxy --from http://10.0.0.5:8080 --to 127.0.0.1:8787
   ```

   Prüfe die Adresse von einem Laptop im Netzwerk aus. Die Antwort auf `curl http://10.0.0.5:8080/v1/info` muss `"afar":1` und ein Feld `"app"` enthalten. Ohne `"app"` kann das Relay keine App ausliefern. Der Zugriff über HTTP funktioniert dann nicht (siehe Tabelle).

3. **Hinterlege den Zugangsschlüssel einmal auf jedem Arbeitsserver**, zusammen mit der Adresse aus dem nächsten Schritt (siehe [Zugangsschlüssel für das Team-Relay](deploy.md#den-zugang-zum-team-relay-mit-einem-schlüssel-beschränken)). Die Handys brauchen den Schlüssel nicht.

4. **Das Relay auf jedem Arbeitsserver eintragen.** Dafür hast du drei Möglichkeiten:
   - Ergänze im Block `env` von `~/.claude/settings.json` die beiden Einträge `"AFAR_RELAY_URL": "http://10.0.0.5:8080", "AFAR_RELAY_KEY": "<key>"`.
   - Gib `/afar relay` ein, wähle **Other** und gib `http://10.0.0.5:8080` ein.
   - Bitte Claude, das Relay unter dieser Adresse zu verwenden. Das Tool `relay_setup` fragt nach, bevor es etwas ändert.

   `/afar status` und `/afar relay` zeigen anschließend **Plain http on a private network** an.

5. **Handys und Laptops koppeln.** `/afar` zeigt einen QR-Code und einen Link zu `http://10.0.0.5:8080/#...`. Beide öffnen die App direkt auf dem Relay. Afars gehostete HTTPS-App kann diese Aufgabe nicht übernehmen, weil Browser einer HTTPS-Seite den Zugriff auf ein HTTP-Relay verwehren. Scanne den QR-Code auf dem Handy mit der **Kamera-App**. Der Scanner in Afar benötigt HTTPS. Öffne auf dem Laptop den Link, oder öffne `http://10.0.0.5:8080`, wähle **Mit Link koppeln** und füge den Link ein. Gib anschließend den sechsstelligen Code vom Handy auf dem Computer ein.

6. **App erstmals öffnen.** Ein einmaliger Hinweis erklärt, dass die App über HTTP läuft. Unter **Einstellungen** bleibt die Adresse mit einem kleinen Hinweis sichtbar.

## Zulässige Adressen

Afar akzeptiert unverschlüsseltes HTTP nur für die unten aufgeführten Hosts. Alle anderen benötigen HTTPS. Der Mod (`relayBase`), der Kopplungslink (`packages/protocol/src/ticket.ts`), `relay.move` und die App verwenden dieselbe Regel in `packages/protocol/src/private-http.ts`. `scripts/afar-server.sh --relay` (`relay_address`) führt dieselbe Liste mit denselben Schreibweisen. Ändere beide Stellen gemeinsam.

| Typ | Erlaubt |
|---|---|
| Loopback | `127.0.0.0/8`, `[::1]` sowie die Namen `localhost` und `*.localhost` (siehe unten) |
| Private IPv4-Bereiche | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` |
| IPv6 | Eindeutig lokale Adressen (`fc00::/7`) und link-lokale Adressen (`fe80::/10`) |
| Namen | Ein einzelner Namensbestandteil ohne Punkt (etwa `relay`) oder ein Name mit der Endung `.local`, `.lan`, `.internal`, `.intranet`, `.corp`, `.home.arpa` oder `.localhost` |

Für die Prüfung zählt die eingegebene Schreibweise, noch bevor ein Browser sie umformen könnte:

- **Schema:** Genau `http://` in Kleinbuchstaben. `https://` ist immer zulässig.
- **Relay-Adressen:** Über HTTP darf die Adresse an keiner Stelle `?`, `#` oder `@` enthalten. Bei einem Kopplungslink folgt das Ticket auf `#`. Für diese Prüfung zählt nur sein Host.
- **Port:** Kein Port oder `:` gefolgt von Ziffern.
- **Host:** Afar vergleicht die Namen in Kleinschreibung.
- **IPv4:** Vier durch Punkte getrennte Dezimalzahlen von `0` bis `255` ohne führende Nullen. Afar lehnt `010.0.0.1` (oktal), `0x0a.1` und `0x0a000001` (hexadezimal), `10.1` (verkürzt) und `167772161` (eine einzige Zahl) ab, weil Browser diese Angaben als andere Adressen interpretieren.
- **IPv6:** In eckigen Klammern, nur mit Hexadezimalziffern und Doppelpunkten. Die erste Gruppe muss ausgeschrieben sein, etwa `[fd12:3456::1]`, `[fc00::1]` und `[fe80::1]`. Auch `[::1]` ist in genau dieser Schreibweise erlaubt. `[fc0::1]`, `[::ffff:10.0.0.1]` und alle Schreibweisen mit Punkten sind unzulässig.
- **Namen:** Buchstaben, Ziffern, Punkte und Bindestriche. Am Anfang und Ende darf weder ein Punkt noch ein Bindestrich stehen. Leere Bestandteile (`a..corp`) und ein abschließender Punkt (`relay.corp.`) sind unzulässig. Eine einzelne Folge von Ziffern oder von `0x` und Hexadezimalziffern liest ein Browser als IPv4-Adresse. Afar lehnt sie deshalb ab. `0xrelay` dagegen ist ein Name.

Jeder andere Name (`relay.example.com`, `relay.corp.test`) und jede öffentliche IP-Adresse benötigt HTTPS.

## Was über HTTP funktioniert

| Über HTTP nutzbar | Benötigt HTTPS |
|---|---|
| Koppeln per QR-Code mit der Kamera-App oder per eingefügtem Link und sechsstelligem Code | Scannen in Afar (der Browser gibt die Kamera für HTTP-Seiten nicht frei) |
| Sitzungen, Live-Updates, Prompts, Entscheidungen und Bilder | Benachrichtigungen (ohne Service Worker kein Push) |
| Einstellungen, Sprachen und Designs | Afar als App zum Home-Bildschirm hinzufügen |
| App-Sperre per PIN (die Hash-Berechnung durch den Protokollcode dauert auf dem Handy einige Sekunden) | App-Sperre per Passkey (Face ID, Fingerabdruck) |
| Direktverbindung zwischen Handy und Computer, soweit das Netzwerk sie zulässt | App offline öffnen: Bei HTTP lädt der Browser sie bei jedem Besuch vom Relay |

## Sicherheit

Nachrichten, Titel, Prompts, Ausgaben und Bilder bleiben Ende-zu-Ende-verschlüsselt. Das Relay und andere Teilnehmer im Netzwerk sehen wie bei HTTPS nur verschlüsselte Daten. Die Webseite selbst ist bei HTTP jedoch ungeschützt. Wer den Datenverkehr manipulieren kann, etwa über einen kompromittierten Router, einen gefälschten WLAN-Zugangspunkt oder im VPN, könnte eine veränderte App ausliefern, die deine Eingaben mitliest. Nutze HTTP für einen Pilotbetrieb in einem vertrauenswürdigen Netzwerk und HTTPS für den täglichen Gebrauch.

Ein HTTP-Relay ist nur über die App erreichbar, die es selbst ausliefert. Handys, die bisher mit Afars gehosteter HTTPS-App gekoppelt waren, können nicht automatisch wechseln: Der Browser blockiert den Zugriff von HTTPS auf HTTP. Kopple sie erneut über die Adresse des Relays. Ein Handy mit der HTTP-App kann später zu einem HTTPS-Relay wechseln.

## Auf HTTPS umstellen

Es gibt zwei Möglichkeiten. In beiden Fällen öffnet dein Team anschließend die HTTPS-Adresse und koppelt jedes Handy dort einmal neu. Ein Handy speichert seine Schlüssel unter der Adresse, über die es gekoppelt wurde.

- **Caddy mit eigener Zertifizierungsstelle** (`tls internal`) kommt ohne Domain aus. Caddyfile auf dem internen Server:

  ```
  https://10.0.0.5:8443 {
      tls internal
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Starte das Relay mit `--allow-origin https://10.0.0.5:8443` neu. Installiere Caddys Stammzertifikat (`pki/authorities/local/root.crt` im Datenordner von Caddy) auf jedem Handy und Laptop. Auf dem iPhone öffnest du es, installierst das Profil und aktivierst das volle Vertrauen unter **Einstellungen** > **Allgemein** > **Info** > **Zertifikatsvertrauenseinstellungen**. Auf Android findest du die Funktion unter **Settings** > **Security** > **Install a certificate** > **CA certificate**. Auf einem Laptop fügst du es den vertrauenswürdigen Stammzertifikaten des Systems hinzu.
- **Interne Domain mit gültigem Zertifikat**, etwa `afar.corp.example.com` mit einem Zertifikat der Firmen-CA oder einer öffentlichen CA per DNS-Validierung. Leite Anfragen mit Caddy oder deinem üblichen Reverse-Proxy an `127.0.0.1:8787` weiter. Starte das Relay neu und setze `--allow-origin` auf den HTTPS-Origin.

Trage anschließend die HTTPS-Adresse auf den Arbeitsservern ein (`AFAR_RELAY_URL` oder `/afar relay` und **Other**). Kopple jedes Handy über die neue Adresse. Danach stehen Benachrichtigungen, die Installation der App und die Passkey-Sperre zur Verfügung.
